import { execFile, spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { StringDecoder } from "node:string_decoder";

const childEnv = () => {
  const env = { ...process.env };
  for (const name of ["ELECTRON_RUN_AS_NODE", "NODE_OPTIONS", "CHROME_DESKTOP"]) delete env[name];
  return env;
};

function decoded(stream, onData) {
  const decoder = new StringDecoder("utf8"); // keeps characters split across chunks whole
  stream.on("data", (chunk) => { const text = decoder.write(chunk); if (text) onData(text); });
}

/** Runs programs for one window. `send(id, type, data)` reports their output. */
export function createPrograms(send) {
  const running = new Map();

  return {
    spawn(id, command, args, cwd) {
      if (typeof id !== "string" || running.has(id)) throw new Error("Bad program id.");
      const env = childEnv();
      // Without a terminal git cannot ask for a password, so let it say so instead of waiting.
      if (command === "git") env.GIT_TERMINAL_PROMPT = "0";
      const child = spawn(command, args, { cwd, env, stdio: "pipe" });
      running.set(id, { write: (d) => child.stdin.write(d), end: () => child.stdin.end(), kill: () => child.kill() });
      decoded(child.stdout, (d) => send(id, "stdout", d));
      decoded(child.stderr, (d) => send(id, "stderr", d));
      child.stdin.on("error", () => {}); // the program closed its input first
      child.on("error", (e) => { running.delete(id); send(id, "error", e.message); });
      child.on("exit", (code) => send(id, "exit", code ?? 1));
      child.on("close", (code) => { running.delete(id); send(id, "close", code ?? 1); });
    },

    // `script` (util-linux) gives the shell a pseudo-terminal, so no native module is needed.
    terminal(id, cwd, { cols, rows }) {
      if (typeof id !== "string" || running.has(id)) throw new Error("Bad terminal id.");
      const shell = /^\/[\w./-]+$/.test(process.env.SHELL || "") ? process.env.SHELL : "/bin/bash";
      const size = (n, fallback) => (Number.isInteger(n) && n > 1 && n <= 1000 ? n : fallback);
      const child = spawn("script", ["-qfec", `stty cols ${size(cols, 80)} rows ${size(rows, 24)}; exec ${shell}`, "/dev/null"], {
        cwd, env: { ...childEnv(), TERM: "xterm-256color", COLORTERM: "truecolor" }, stdio: "pipe",
      });
      let ended = false;
      const end = (code) => { if (ended) return; ended = true; running.delete(id); send(id, "exit", code); };
      decoded(child.stdout, (d) => send(id, "data", d));
      decoded(child.stderr, (d) => send(id, "data", d));
      child.stdin.on("error", () => {});
      child.on("error", (e) => { send(id, "error", e.code === "ENOENT" ? "The `script` command is missing. Install it with: sudo dnf install util-linux-script" : e.message); end(1); });
      child.on("close", (code) => end(code ?? 0));
      running.set(id, {
        write: (d) => child.stdin.write(d),
        end: () => child.stdin.end(),
        kill() {
          child.kill("SIGHUP");
          setTimeout(() => { if (!ended) child.kill("SIGKILL"); }, 1000).unref(); // `script` can miss the first signal while starting
        },
        async resize(columns, lines) {
          const children = await readFile(`/proc/${child.pid}/task/${child.pid}/children`, "utf8").catch(() => "");
          const pid = children.trim().split(/\s+/)[0];
          if (pid) await new Promise((done) => execFile("stty", ["-F", `/proc/${pid}/fd/0`, "cols", String(size(columns, 80)), "rows", String(size(lines, 24))], { timeout: 3000 }, done));
        },
      });
    },

    input(id, data) { if (typeof data === "string") running.get(id)?.write(data); },
    end(id) { running.get(id)?.end(); },
    kill(id) { running.get(id)?.kill(); },
    async resize(id, cols, rows) { await running.get(id)?.resize?.(cols, rows); },
    stopAll() { for (const p of running.values()) p.kill(); },
  };
}
