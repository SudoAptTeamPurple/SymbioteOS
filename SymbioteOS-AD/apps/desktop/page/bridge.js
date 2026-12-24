// Gives the pages the same `claude.use(...)` calls they use as Claude apps, backed by this package.
// Pages shown inside another page (Notes inside Code) use the outer page's copy instead.
{
  const shell = window.sosShell;
  if (shell) {
    const call = async (name, ...args) => {
      const r = await shell.call(name, ...args);
      if (!r.ok) throw Object.assign(new Error(r.error), { code: r.code });
      return r.value;
    };
    const programs = new Map(), listeners = new Set();
    let count = 0;
    shell.on((m) => {
      if (m.kind === "program") programs.get(m.id)?.(m.type, m.data);
      else for (const f of listeners) f(m);
    });
    const emitter = () => { const on = {}; return { on(type, f) { (on[type] ||= []).push(f); return this; }, emit(type, ...a) { for (const f of on[type] || []) f(...a); } }; };

    const fs = {};
    for (const name of ["readFile", "writeFile", "appendFile", "readdir", "stat", "exists", "mkdir", "rename", "rm", "copyFile"]) fs[name] = (...args) => call("fs", name, ...args);

    const spawn = (command, args = [], options = {}) => {
      const id = `p${++count}`, self = emitter(), out = emitter(), err = emitter();
      const done = (e) => { programs.delete(id); self.emit("error", new Error(e)); self.emit("close", -1); };
      programs.set(id, (type, data) => {
        if (type === "stdout") out.emit("data", data);
        else if (type === "stderr") err.emit("data", data);
        else if (type === "error") self.emit("error", new Error(data));
        else { if (type === "close") programs.delete(id); self.emit(type, data); }
      });
      const started = call("spawn", id, command, args, options.cwd);
      started.catch((e) => done(e.message));
      return {
        on(type, f) { self.on(type, f); return this; }, stdout: out, stderr: err,
        stdin: { write: (d) => call("input", id, d), end: (d) => (d == null ? call("end", id) : call("input", id, d).then(() => call("end", id))) },
        kill: () => call("kill", id),
      };
    };
    const pty = {
      spawn(_shell, _args, options = {}) {
        const id = `t${++count}`, self = emitter();
        programs.set(id, (type, data) => { if (type === "exit") { programs.delete(id); self.emit("exit", { exitCode: data }); } else self.emit(type, type === "error" ? new Error(data) : data); });
        call("terminal", id, options.cwd, { cols: options.cols, rows: options.rows }).catch((e) => self.emit("error", e));
        return {
          onData: (f) => self.on("data", f), onExit: (f) => self.on("exit", f), onError: (f) => self.on("error", f),
          write: (d) => call("input", id, d), resize: (c, r) => call("resize", id, c, r), kill: () => call("kill", id),
        };
      },
    };

    const info = call("info");
    const desktop = {
      fs, pty, childProcess: { spawn },
      os: { homedir: async () => (await info).home },
      shell: { trashItem: (p) => call("trash", p), showItemInFolder: (p) => call("show", p), openPath: (p) => call("show", p) },
      permissions: { state: async () => "granted", request: async (names) => Object.fromEntries(names.map((n) => [n, "granted"])), manage: async () => {} },
      install: { state: async () => "installed", request: async () => "installed", open: async () => {} },
      app: { dock: { setIcon: async () => {} } }, // the icon comes from the package
      Menu: {
        async popup(items) {
          const picked = await call("menu", items.map((i) => (i.type === "separator" ? { type: "separator" } : { label: String(i.label) })));
          if (picked >= 0) items[picked].click?.();
        },
      },
      // Only in this package: the shared vault folder, the mail helper's place, and opening Code from Notes.
      sos: {
        info: () => info, vault: () => call("vault", "get"), pickVault: () => call("vault", "pick"), useVault: (p) => call("vault", "use", p),
        openCode: (p) => call("open-code", p), onEvent: (f) => { listeners.add(f); return () => listeners.delete(f); },
      },
    };

    const watchers = new Map();
    const refresh = async (name) => {
      const docs = (await call("db", "list", name)).map((d) => ({ id: d.id, data: () => structuredClone(d.data) }));
      for (const f of watchers.get(name) || []) f({ docs, metadata: { fromCache: false } });
    };
    const db = {
      doc: (path) => ({
        set: async (value) => { await call("db", "set", path, value); await refresh(path.split("/")[0]); },
        delete: async () => { await call("db", "delete", path); await refresh(path.split("/")[0]); },
      }),
      collection: (name) => ({
        onSnapshot(next, fail) {
          if (!watchers.has(name)) watchers.set(name, new Set());
          watchers.get(name).add(next);
          refresh(name).catch((e) => fail?.(e));
          return () => watchers.get(name).delete(next);
        },
      }),
    };
    const downloads = { save: ({ filename, data }) => call("save", filename, data) };
    window.claude = { use: async (name) => ({ desktop, db, downloads })[name] || null };
  }
}
