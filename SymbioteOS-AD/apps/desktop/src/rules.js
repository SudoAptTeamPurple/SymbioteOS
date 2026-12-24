// What each app may do on the computer. The pages are only screens: these checks run in the
// main process, so a mistake in a page (or in a note or an email it shows) cannot widen them.
import { realpathSync } from "node:fs";
import { basename, dirname, join, resolve, sep } from "node:path";

export const RHEL_AI = ["GOOSE_MODE=approve", "GOOSE_DISABLE_SESSION_NAMING=true", "goose", "run", "--no-session", "--quiet", "--no-profile", "--instructions", "-"];
export const LOG_FORMAT = "--format=%h%x09%ad%x09%s";

const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const inside = (path, root) => path === root || path.startsWith(root === sep ? sep : root + sep);

/** The real location of a path, also when its last parts do not exist yet. */
export function real(path) {
  let head = resolve(path);
  const tail = [];
  for (;;) {
    try {
      return join(realpathSync(head), ...tail);
    } catch (error) {
      if (error.code !== "ENOENT" || dirname(head) === head) throw error;
      tail.unshift(basename(head));
      head = dirname(head);
    }
  }
}

const denied = (what) => Object.assign(new Error(`EPERM: ${what}`), { code: "EPERM" });

/**
 * notes: only inside the vault folder the person chose, and never in hidden folders (.git, .ssh).
 * When the vault is the home folder itself, Archives and Downloads stay closed too.
 */
function notesPath(path, { vault, home }) {
  const target = real(path);
  const root = vault ? real(vault) : "";
  if (!root || !inside(target, root)) throw denied("Notes can only use the vault folder you opened.");
  const parts = target.slice(root.length).split(sep).filter(Boolean);
  if (parts.some((p) => p.startsWith("."))) throw denied("Hidden files are not part of the vault.");
  if (root === real(home) && ["Archives", "Downloads"].includes(parts[0])) throw denied(`${parts[0]} is private and stays closed.`);
  return target;
}

/** Return the path to use, or throw. */
export function checkPath(policy, path, context) {
  if (typeof path !== "string" || !path.startsWith("/") || path.includes("\0")) throw denied("A full path is needed.");
  if (policy === "code") return resolve(path); // a code editor with a terminal: the person's own access
  if (policy === "notes") return notesPath(path, context);
  throw denied("This app does not open files.");
}

export const mailFolder = (home) => join(home, "Downloads", "Mail attachments");

/** Files the app may point the file manager at. */
export function checkShow(policy, path, context) {
  if (policy !== "mail") return checkPath(policy, path, context);
  const target = real(path);
  if (!inside(target, real(mailFolder(context.home)))) throw denied("Only saved attachments can be shown.");
  return target;
}

const branchName = /^(?!-)(?!.*\.\.)[\w./-]{1,200}$/;

/** The git commands Notes uses to sync a vault. Nothing that runs other programs or rewrites history. */
export function isSyncCommand(args, context) {
  const fixed = [
    ["rev-parse", "--show-toplevel"],
    ["status", "--porcelain=v1", "-b", "-uall", "-z", "--", "."],
    ["remote", "get-url", "origin"],
    ["fetch", "--quiet"],
    ["pull", "--ff-only"],
    ["push"],
    ["log", "-n", "10", "--date=short", LOG_FORMAT],
  ];
  if (fixed.some((f) => same(f, args))) return true;
  if (args.length === 4 && same(args.slice(0, 3), ["push", "-u", "origin"])) return branchName.test(args[3]);
  const files = (list) => list.length > 0 && list.every((p) => {
    try { return Boolean(checkPath("notes", p, context)); } catch { return false; }
  });
  if (same(args.slice(0, 2), ["add", "--"])) return files(args.slice(2));
  if (same(args.slice(0, 2), ["commit", "-m"]) && args[3] === "--") return typeof args[2] === "string" && files(args.slice(4));
  return false;
}

/** Return the working folder to use, or throw when the app may not run this program. */
export function checkProgram(policy, command, args, cwd, context) {
  if (typeof command !== "string" || !command || !Array.isArray(args) || args.some((a) => typeof a !== "string")) throw denied("Not a valid command.");
  if (command === "env" && same(args, RHEL_AI)) return context.tmp; // not a project folder: goose reads hints from it
  if (command === "goose" && same(args, ["--version"])) return context.tmp;
  if (policy === "code") return cwd ? resolve(cwd) : context.home;
  if (policy === "notes" && command === "git" && context.vault && isSyncCommand(args, context)) return real(context.vault);
  if (policy === "mail") {
    if (command === "python3" && same(args, ["-I", context.mailHelper])) return context.home;
    if (command === "secret-tool" && args.length === 6 && args[0] === "store" && /^--label=[\w &()-]+$/.test(args[1]) &&
      same(args.slice(2, 5), ["service", "symbiote-mail", "account"]) && /^[^\s@-][^\s@]*@[^\s@]+$/.test(args[5])) return context.home;
  }
  throw denied("This app may not run that program.");
}
