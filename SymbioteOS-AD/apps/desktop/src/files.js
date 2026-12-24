import { access, appendFile, copyFile, mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";

const MAX = 64 * 1024 * 1024;

/** The file calls the pages use. `check` returns the allowed real path or throws. */
export function createFiles(check) {
  const encode = (data, encoding) => {
    if (typeof data === "string") return Buffer.from(data, encoding === "base64" ? "base64" : "utf8");
    if (data instanceof Uint8Array) return data;
    throw new Error("Only text or bytes can be saved.");
  };
  return {
    async readFile(path, encoding) {
      const target = check(path);
      if ((await stat(target)).size > MAX) throw new Error("EFBIG: this file is larger than 64 MB.");
      const data = await readFile(target);
      return encoding === "utf8" || encoding === "base64" ? data.toString(encoding) : new Uint8Array(data);
    },
    async writeFile(path, data, encoding) { await writeFile(check(path), encode(data, encoding)); },
    async appendFile(path, data, encoding) { await appendFile(check(path), encode(data, encoding)); },
    async readdir(path) {
      return (await readdir(check(path), { withFileTypes: true })).map((e) => ({
        name: e.name, isDirectory: e.isDirectory(), isFile: e.isFile(), isSymbolicLink: e.isSymbolicLink(),
      }));
    },
    async stat(path) {
      const s = await stat(check(path));
      return { size: s.size, mtimeMs: s.mtimeMs, ctimeMs: s.ctimeMs, birthtimeMs: s.birthtimeMs, isDirectory: s.isDirectory(), isFile: s.isFile() };
    },
    async exists(path) {
      const target = check(path);
      return access(target).then(() => true, () => false);
    },
    async mkdir(path, options) { await mkdir(check(path), { recursive: options?.recursive === true }); },
    async rename(from, to) { await rename(check(from), check(to)); },
    async rm(path, options) { await rm(check(path), { recursive: options?.recursive === true, force: options?.force === true }); },
    async copyFile(from, to) { await copyFile(check(from), check(to)); },
  };
}
