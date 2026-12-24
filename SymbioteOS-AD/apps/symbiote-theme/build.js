// Makes dist/ from the GNOME Shell and adw-gtk3 sources plus our own files. Needs git and Node 20, then: npm i && node build.js
const { execFileSync } = require('child_process');
const fs = require('fs'), path = require('path');
const sass = require('sass'), postcss = require('postcss');
const P = require('./palette.js');
const art = require('./art/art.js');
const here = __dirname, up = path.join(here, 'upstream'), dist = path.join(here, 'dist');

const SOURCES = {
  'gnome-shell': ['https://github.com/GNOME/gnome-shell.git', '49.5', '7c3185a8d5be2cd5904d52c30f499151194b4009'],
  'adw-gtk3': ['https://github.com/lassekongo83/adw-gtk3.git', 'main', '47922ed96562c002696ad2d2d80383f2ad30dc93'],
};
const git = (dir, ...a) => execFileSync('git', ['-C', dir, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
for (const [name, [url, , commit]] of Object.entries(SOURCES)) {
  const dir = path.join(up, name);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
    git(dir, 'init', '-q'); git(dir, 'remote', 'add', 'origin', url);
    git(dir, 'fetch', '-q', '--depth', '1', 'origin', commit); git(dir, 'checkout', '-q', 'FETCH_HEAD');
  }
  if (git(dir, 'rev-parse', 'HEAD') !== commit) throw new Error(`${name} is not at the commit this was made for`);
}
fs.rmSync(dist, { recursive: true, force: true });
const write = (f, s) => { f = path.join(dist, f); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s); };
const copy = (a, b) => fs.cpSync(a, path.join(dist, b), { recursive: true });
const replace = (s, pairs) => pairs.reduce((s, [a, b]) => { if (!s.includes(a)) throw new Error('not found in the source: ' + a); return s.split(a).join(b); }, s);

// ---- GNOME Shell: compile the stock stylesheet and ours, keep only the properties that differ, and import the installed one.
// So a GNOME Shell update from Red Hat still brings its own rules, and only the colors come from here.
const themeDir = path.join(up, 'gnome-shell/data/theme');
const quiet = { logger: sass.Logger.silent };
const compile = dir => sass.compile(path.join(dir, 'gnome-shell-dark.scss'), quiet).css;
const ours = path.join(up, 'shell-symbiote');
fs.rmSync(ours, { recursive: true, force: true });
fs.cpSync(themeDir, ours, { recursive: true });
for (const f of fs.readdirSync(ours, { recursive: true })) if (f.endsWith('.scss')) {
  const p = path.join(ours, f); let s = fs.readFileSync(p, 'utf8');
  if (f.endsWith('_colors.scss') && !/high|default/.test(f)) s = replace(s, [['#36363a', '#1f1a2b'], ['$panel_bg_color: if($variant == \'light\', $_base_color_light, $dark_5)', `$panel_bg_color: ${P.surface}`]]);
  if (f.endsWith('_default-colors.scss')) s = replace(s, [
    ['$_base_color_dark: #222226', `$_base_color_dark: ${P.black}`], ['$_base_color_light: #fafafb', `$_base_color_light: ${P.ink}`],
    ['if($variant== \'light\', -st-accent-color, st-mix(-st-accent-color, $light_1, 60%))', P.soft],
    ['$destructive_bg_color: if($variant == \'light\', $red_3, $red_4)', `$destructive_bg_color: ${P.redBg}`],
    ['$error_bg_color: if($variant == \'light\', $red_3, $red_4)', `$error_bg_color: ${P.redBg}`]]);
  if (f.endsWith('_palette.scss')) s = replace(s, [['$light_1: #ffffff', `$light_1: ${P.ink}`]]);
  fs.writeFileSync(p, s.replaceAll('-st-accent-fg-color', '#ffffff').replaceAll('-st-accent-color', P.accent));
}
const flat = css => { const out = []; postcss.parse(css).walkRules(r => out.push([r.selector.replace(/\s+/g, ' '), r.nodes.filter(n => n.type === 'decl')])); return out; };
const a = flat(compile(themeDir)), b = flat(compile(ours));
if (a.length !== b.length) throw new Error('the two stylesheets have different rules');
// GNOME Shell ranks every rule here above every imported one, however specific. So one recolored property needs all the rules
// that set it, in their order; sizes and spacing still come from the installed stylesheet.
const text = d => `${d.prop}: ${d.value}${d.important ? ' !important' : ''}`;
const family = p => /^(background|border|box-shadow)/.test(p) && !/radius|spacing|size/.test(p) ? p.match(/^(background|border|box-shadow)/)[1] : p;
const changed = new Set(); let recolored = 0;
b.forEach(([sel, decls], i) => {
  if (sel !== a[i][0]) throw new Error('rule order differs at ' + sel);
  const stock = a[i][1].map(text), diff = decls.filter(d => !stock.includes(text(d)));
  diff.forEach(d => changed.add(family(d.prop))); recolored += diff.length > 0;
});
const css = b.map(([sel, decls]) => [sel, decls.filter(d => changed.has(family(d.prop))).map(text)]).filter(([, d]) => d.length)
  .map(([sel, d]) => `${sel} { ${d.join('; ')}; }\n`).join('');
write('themes/Symbiote/gnome-shell/gnome-shell.css', `/* SymbioteOS look for GNOME Shell. Made by build.js from GNOME Shell ${SOURCES['gnome-shell'][1]}. */
@import url("resource:///org/gnome/shell/theme/gnome-shell-dark.css");
${css}\n${fs.readFileSync(path.join(here, 'shell/extra.css'), 'utf8')}`);
console.log(`shell: ${recolored} of ${b.length} rules recolored; properties taken over: ${[...changed].join(', ')}`);

// ---- GTK 3: adw-gtk3 (dark) with our colors as its defaults.
const adw = path.join(up, 'adw-symbiote');
fs.rmSync(adw, { recursive: true, force: true });
fs.cpSync(path.join(up, 'adw-gtk3/src'), adw, { recursive: true });
const defs = path.join(adw, 'sass/_defaults.scss');
const colors = { accent_bg_color: P.accent, accent_fg_color: '#ffffff', accent_color: P.soft, destructive_bg_color: P.redBg, error_bg_color: P.redBg,
  window_bg_color: '#0f0b18', window_fg_color: P.ink, view_bg_color: '#0d0915', view_fg_color: P.ink, headerbar_bg_color: '#211738', headerbar_fg_color: P.ink,
  headerbar_backdrop_color: '#171026', sidebar_bg_color: '#1b1430', sidebar_fg_color: P.ink, sidebar_backdrop_color: '#151023', card_bg_color: '#1e182d', card_fg_color: P.ink,
  dialog_bg_color: '#1e182d', dialog_fg_color: P.ink, popover_bg_color: '#251c38', popover_fg_color: P.ink, thumbnail_bg_color: '#1e182d', thumbnail_fg_color: P.ink };
let d = fs.readFileSync(defs, 'utf8');
for (const [k, v] of Object.entries(colors)) {
  const re = new RegExp(`@define-color ${k} [^\\n]*;`, 'g');
  if (!re.test(d)) throw new Error('no color ' + k);
  d = d.replace(re, `@define-color ${k} ${v.toLowerCase()};`);
}
fs.writeFileSync(defs, d);
const gtk3 = sass.compile(path.join(adw, 'sass/gtk-dark.scss'), quiet).css;
write('themes/Symbiote/gtk-3.0/gtk.css', gtk3);
write('themes/Symbiote/gtk-3.0/gtk-dark.css', gtk3);
copy(path.join(adw, 'assets'), 'themes/Symbiote/gtk-3.0/assets');
write('themes/Symbiote/index.theme', `[Desktop Entry]\nType=X-GNOME-Metatheme\nName=Symbiote\nComment=The SymbioteOS look\nEncoding=UTF-8\n\n[X-GNOME-Metatheme]\nGtkTheme=Symbiote\nIconTheme=Symbiote\nCursorTheme=Adwaita\n`);

// ---- Icons, wallpapers, the rest
for (const [name, svg] of Object.entries(art.icons())) write(`icons/Symbiote/scalable/${name}.svg`, svg);
// The name of the system's logo in the top bar on RHEL
write('icons/Symbiote/scalable/apps/fedora-logo-icon.svg', fs.readFileSync(path.join(here, 'art/mark-small.svg')));
write('icons/Symbiote/index.theme', `[Icon Theme]\nName=Symbiote\nComment=SymbioteOS app and folder icons\nInherits=Adwaita,hicolor\nDirectories=scalable/apps,scalable/places\n
[scalable/apps]\nContext=Applications\nSize=128\nMinSize=8\nMaxSize=512\nType=Scalable\n
[scalable/places]\nContext=Places\nSize=128\nMinSize=8\nMaxSize=512\nType=Scalable\n`);
write('art/tendrils.svg', art.wallpaper());
copy(path.join(here, 'gtk/gtk-4.0.css'), 'symbiote-theme/gtk-4.0.css');
copy(path.join(here, 'gtk/symbiote.palette'), 'symbiote-theme/symbiote.palette');
copy(path.join(up, 'adw-gtk3/LICENSE'), 'licenses/adw-gtk3.LGPL-2.1.txt');
copy(path.join(up, 'gnome-shell/COPYING'), 'licenses/gnome-shell.GPL-2.0.txt');
console.log('dist/ is ready');
