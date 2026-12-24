// Puts the interface together in out/web and the desktop app in out/app.
import { build } from "esbuild";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const home = join(dirname(fileURLToPath(import.meta.url)), ".."), at = (...p) => join(home, ...p), mods = (...p) => at("node_modules", ...p), web = at("out/web");
await rm(at("out/web"), { recursive: true, force: true });
await rm(at("out/app"), { recursive: true, force: true });
await mkdir(join(web, "fonts"), { recursive: true });
const made = await build({ entryPoints: [at("ui/office.js")], outdir: web, bundle: true, splitting: true, format: "esm", target: "chrome100", minify: true, legalComments: "none", metafile: true, logLevel: "warning", external: ["node:*"] });
for (const f of ["index.html", "app.css"]) await cp(at("ui", f), join(web, f));
for (const f of ["syne", "inter", "jetbrains-mono"]) await cp(mods("@fontsource-variable", f, "files", `${f}-latin-wght-normal.woff2`), join(web, "fonts", `${f}.woff2`));
const pdf = mods("pdfjs-dist");
await mkdir(join(web, "pdf"));
await cp(join(pdf, "legacy/build/pdf.worker.min.mjs"), join(web, "pdf/pdf.worker.mjs"));
await cp(join(pdf, "legacy/web/pdf_viewer.css"), join(web, "pdf/pdf_viewer.css"));
await cp(join(pdf, "legacy/web/images"), join(web, "pdf/images"), { recursive: true });
for (const d of ["cmaps", "standard_fonts", "wasm", "iccs"]) await cp(join(pdf, d), join(web, "pdf", d), { recursive: true });

// The licence of everything that ships.
const used = new Set(["pdfjs-dist", "@fontsource-variable/syne", "@fontsource-variable/inter", "@fontsource-variable/jetbrains-mono"]);
for (const f of Object.keys(made.metafile.inputs)) { const m = /node_modules\/((?:@[^/]+\/)?[^/]+)/.exec(f); if (m) used.add(m[1]); }
let text = "Symbiote Office uses these libraries and fonts.\n";
for (const name of [...used].sort()) {
  const about = JSON.parse(await readFile(mods(name, "package.json"), "utf8"));
  let licence = "";
  for (const f of ["LICENSE", "LICENSE.md", "LICENSE.txt", "LICENCE"]) if (!licence) licence = await readFile(mods(name, f), "utf8").catch(() => "");
  if (!licence) throw new Error(`${name} has no licence file`);
  text += `\n\n==== ${name} ${about.version} (${about.license}) ====\n\n${licence.trim()}\n`;
}
await writeFile(join(web, "LICENSES.txt"), text);

const { name, version, description, main } = JSON.parse(await readFile(at("package.json"), "utf8"));
await mkdir(at("out/app"));
await writeFile(at("out/app/package.json"), JSON.stringify({ name, version, description, main, type: "module" }));
for (const f of ["main.js", "files.js", "preload.cjs"]) await cp(at("desktop", f), at("out/app", f)).catch((e) => { if (e.code !== "ENOENT") throw e; });
await cp(web, at("out/app/web"), { recursive: true });
