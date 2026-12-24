// What the engine needs to know about this computer: folders, drives and where the bins are.
import * as fs from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { inside, real } from "./engine.js";

const xdg = (name, ...plain) => (process.env[name]?.startsWith("/") ? process.env[name] : join(homedir(), ...plain));
export const dataFolder = () => join(xdg("XDG_DATA_HOME", ".local", "share"), "symbiote-files");
const HOME_FOLDERS = [["DESKTOP", "Desktop"], ["DOCUMENTS", "Documents"], ["DOWNLOAD", "Downloads"], ["MUSIC", "Music"], ["PICTURES", "Pictures"], ["VIDEOS", "Videos"]];

/** The names people see in their home folder, also when the system language or the folders were changed. */
export function homeFolders(home) {
  let text = "";
  try { text = fs.readFileSync(join(xdg("XDG_CONFIG_HOME", ".config"), "user-dirs.dirs"), "utf8"); } catch { /* the usual names, then */ }
  return HOME_FOLDERS.map(([key, name]) => {
    const set = new RegExp(`^XDG_${key}_DIR="(.*)"$`, "m").exec(text)?.[1];
    const path = set ? set.replace(/^\$HOME/, home).replace(/\/+$/, "") : join(home, name);
    return { key: name.toLowerCase(), name: basename(path), path };
  }).filter((f) => f.path !== home && fs.existsSync(f.path));
}

/** Drives that a person plugged in or mounted, from the kernel's own list. */
export function drives(mounts = "/proc/self/mounts") {
  const out = [];
  let rows = [];
  try { rows = fs.readFileSync(mounts, "utf8").split("\n"); } catch { /* none */ }
  for (const row of rows) {
    const path = (row.split(" ")[1] || "").replace(/\\([0-7]{3})/g, (_, o) => String.fromCharCode(parseInt(o, 8)));
    if (/^\/(run\/media\/[^/]+|media(\/[^/]+)?|mnt)\/[^/]+$/.test(path) || path === "/mnt") out.push({ name: basename(path), path });
  }
  return out;
}

export function space(path) { try { const s = fs.statfsSync(path); return { free: s.bavail * s.bsize, all: s.blocks * s.bsize }; } catch { return null; } }

export function desktopPlace(kinds, folders, { home = homedir(), folder = dataFolder(), listDrives = drives } = {}) {
  const homeBin = { dir: join(xdg("XDG_DATA_HOME", ".local", "share"), "Trash"), top: "" };
  const uid = process.getuid();
  const device = (p) => { for (;;) { try { return fs.lstatSync(p).dev; } catch { if (dirname(p) === p) return -1; p = dirname(p); } } };
  const own = (dir) => { try { const s = fs.lstatSync(dir); return s.isDirectory() && s.uid === uid; } catch { return false; } };
  return {
    folder, kinds, folders, homeBin, phone: false,
    keep: () => ["/", home, "/home", "/etc", "/usr", "/var", "/opt", "/boot", "/root", "/srv", "/run", ...listDrives().map((d) => d.path)],
    bins: () => [homeBin, ...listDrives().map((d) => ({ dir: join(d.path, `.Trash-${uid}`), top: d.path }))].filter((b) => b === homeBin || own(b.dir)),
    /** The freedesktop.org rule: a drive has its own bin, so binning a large file never copies it across. */
    binAt(path) {
      const at = real(dirname(path));
      const drive = listDrives().find((d) => inside(at, real(d.path)));
      if (!drive || device(at) === device(homeBin.dir) || device(at) !== device(drive.path)) return homeBin;
      const dir = join(drive.path, `.Trash-${uid}`);
      if (fs.existsSync(dir) && !own(dir)) return homeBin;
      return { dir, top: drive.path };
    },
  };
}
