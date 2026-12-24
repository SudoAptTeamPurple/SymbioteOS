import { chmod, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

const pathShape = /^[a-z_]{1,40}\/[\w@.-]{1,120}$/i;

/** A small JSON file: { "collection/id": value }. Written to a new file first, so a crash cannot cut it short. */
export function createStore(file) {
  let data = null;
  let queue = Promise.resolve();

  async function load() {
    if (data) return data;
    try {
      data = JSON.parse(await readFile(file, "utf8"));
    } catch (error) {
      if (error.code === "ENOENT") data = {};
      else if (error instanceof SyntaxError) {
        // Keep the unreadable file for repair and say so, rather than writing over it.
        await rename(file, `${file}.unreadable-${Date.now()}`);
        data = {};
      } else throw error;
    }
    return data;
  }
  const save = async () => {
    await mkdir(dirname(file), { recursive: true, mode: 0o700 });
    await writeFile(`${file}.tmp`, JSON.stringify(data, null, 1), { mode: 0o600 });
    await chmod(`${file}.tmp`, 0o600);
    await rename(`${file}.tmp`, file);
  };
  const change = (path, edit) => {
    if (!pathShape.test(path)) return Promise.reject(new Error("Bad item name."));
    const next = queue.then(async () => { edit(await load()); await save(); });
    queue = next.catch(() => {});
    return next;
  };
  return {
    async list(collection) {
      await queue;
      const prefix = `${collection}/`;
      return Object.entries(await load()).filter(([k]) => k.startsWith(prefix)).map(([k, v]) => ({ id: k.slice(prefix.length), data: v }));
    },
    set: (path, value) => change(path, (d) => { d[path] = value; }),
    delete: (path) => change(path, (d) => { delete d[path]; }),
  };
}
