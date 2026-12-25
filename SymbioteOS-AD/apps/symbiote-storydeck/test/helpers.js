// Shared by the tests: a made-up home with the kind of names that break careless code.
import * as fs from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
export const STRAIGHT = "Mira's Harbor", CURLY = "Mira\u2019s Harbor";
export function home(t, name = STRAIGHT) {
  const h = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), "storydeck-"))), folder = join(h, "Vault.Of Mine", name);
  t.after(() => { fs.chmodSync(h, 0o700); try { fs.chmodSync(folder, 0o700); } catch { /* moved */ } fs.rmSync(h, { recursive: true, force: true }); });
  fs.mkdirSync(folder, { recursive: true });
  return { home: h, folder };
}
/** Every file below a folder, with what is in it. */
export const files = (dir) => Object.fromEntries(fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => { const p = join(e.parentPath, e.name); return [p.slice(dir.length + 1), fs.readFileSync(p, "utf8")]; }));
