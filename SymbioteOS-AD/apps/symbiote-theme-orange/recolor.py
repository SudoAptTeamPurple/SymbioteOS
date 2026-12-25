#!/usr/bin/env python3
"""Turns the built purple Symbiote theme into the orange one, file by file.
usage: recolor.py <unpacked purple package> <output folder>
Colors are the brand's Work/Personal set (4.Knowledge/Brand/tokens.css). It only reads the purple files."""
import math, pathlib, re, shutil, sys

NAME, ID, PKG = 'SymbioteOS Orange', 'Symbiote-Orange', 'symbiote-cuttlefish-orange'
# Light text on this orange is hard to read (2.5:1), so what sits on it is the brand's work-black (7.7:1).
ACCENT, ON_ACCENT = '#f08a24', '#1a1006'
PAIRS = {  # purple -> orange, for every color a person sees as a color
    '#9d5cff': ACCENT, '#cdaeff': '#f7c98a', '#3f1e73': '#6a3a0a', '#130a22': ON_ACCENT, '#7c3fe0': ACCENT,
    '#8b4cf0': '#f79c3f', '#6a30c8': '#e07b14', '#955af5': '#f9a955', '#7539d6': '#e98822',   # what is switched on
    '#6a35bd': '#c0660f', '#34195f': '#5c3108', '#2a1250': '#4a2607',                           # icon tiles, folder glyphs
    '#b07cff': '#ffb45c', '#8a49ef': '#f08a24', '#5a28ae': '#b35a0b', '#9a5ff7': '#f5983a', '#e4d2ff': '#ffe6c2', '#08070c': '#0a0806',
    '#b78aff': '#f6a04d', '#5a2fa6': '#8a4b0d',                                                 # keywords and selection in text
}
KEEP = {'#f3eff8', '#a9a3b5', '#070709', '#101014', '#2a2a33'}   # the shared brand base
GTK3 = {'#0f0b18', '#0d0915', '#211738', '#171026', '#1b1430', '#151023', '#1e182d', '#251c38', '#7c3fe0', '#cdaeff'}

def lin(c): return c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4
def gam(c): return 12.92 * c if c <= .0031308 else 1.055 * c ** (1 / 2.4) - .055
def oklch(rgb):
    r, g, b = map(lin, rgb)
    l, m, s = (v ** (1 / 3) for v in (.4122214708*r + .5363325363*g + .0514459929*b, .2119034982*r + .6806995451*g + .1073969566*b, .0883024619*r + .2817188376*g + .6299787005*b))
    L, a, b = .2104542553*l + .793617785*m - .0040720468*s, 1.9779984951*l - 2.428592205*m + .4505937099*s, .0259040371*l + .7827717662*m - .808675766*s
    return L, math.hypot(a, b), math.degrees(math.atan2(b, a)) % 360
def rgb(L, C, h):
    while True:
        a, b = C * math.cos(math.radians(h)), C * math.sin(math.radians(h))
        l, m, s = (v ** 3 for v in (L + .3963377774*a + .2158037573*b, L - .1055613458*a - .0638541728*b, L - .0894841775*a - 1.291485548*b))
        out = 4.0767416621*l - 3.3077115913*m + .2309699292*s, -1.2684380046*l + 2.6097574011*m - .3413193965*s, -.0041960863*l - .7034186147*m + 1.707614701*s
        if all(-1e-4 <= v <= 1.0001 for v in out) or C < .001: return [gam(min(1, max(0, v))) for v in out]
        C *= .97
def purple(c):
    L, C, h = oklch(c); return 270 <= h <= 325 and C > .012
def shift(c):  # dark violet grounds become warm browns of the same lightness
    L, C, h = oklch(c); return rgb(L, C * .5, 62)

def hex6(m):
    h = m[0].lower()
    if h in PAIRS: return PAIRS[h]
    if h in KEEP: return m[0]
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return '#' + ''.join(f'{round(v * 255):02x}' for v in shift(c)) if purple(c) else m[0]
def func(m):
    nums = re.findall(r'[\d.]+%?', m[2]); c = [float(n[:-1]) / 100 if n.endswith('%') else float(n) / 255 for n in nums[:3]]
    base = '#' + ''.join(f'{round(v * 255):02x}' for v in c)
    if base == '#f3eff8' or not (base in PAIRS or purple(c)): return m[0]
    new = [int(PAIRS[base][i:i + 2], 16) for i in (1, 3, 5)] if base in PAIRS else [round(v * 255) for v in shift(c)]
    if ',' in m[2]: return f"{m[1]}({', '.join([*map(str, new), *nums[3:]])})"
    return f"{m[1]}({' '.join(map(str, new))}{' / ' + nums[3] if nums[3:] else ''})"
def recolor(s): return re.sub(r'\b(rgba?)\(([^()]*)\)', func, re.sub(r'#[0-9a-fA-F]{6}\b', hex6, s))
def swap(s, *pairs):
    for a, b in pairs:
        if a not in s: raise SystemExit('not found in the purple theme: ' + a)
        s = s.replace(a, b)
    return s

src, out = pathlib.Path(sys.argv[1]) / 'usr/share', pathlib.Path(sys.argv[2])
shutil.rmtree(out, ignore_errors=True)
def write(name, s): f = out / name; f.parent.mkdir(parents=True, exist_ok=True); f.write_text(s)
def text(name): return (src / name).read_text()

# GNOME Shell: white is used there only for what sits on the accent color
write(f'themes/{ID}/gnome-shell/gnome-shell.css', swap(recolor(text('themes/Symbiote/gnome-shell/gnome-shell.css')), ('#ffffff', ON_ACCENT)))
# GTK 3: only our own colors; GNOME's named palette (purple_1 and so on) stays what it says
for f in ('gtk.css', 'gtk-dark.css'):
    s = re.sub(r'#[0-9a-fA-F]{6}\b', lambda m: hex6(m) if m[0].lower() in GTK3 else m[0], text('themes/Symbiote/gtk-3.0/' + f))
    write(f'themes/{ID}/gtk-3.0/{f}', swap(s, ('@define-color accent_fg_color #ffffff', '@define-color accent_fg_color ' + ON_ACCENT)))
shutil.copytree(src / 'themes/Symbiote/gtk-3.0/assets', out / f'themes/{ID}/gtk-3.0/assets')
write(f'themes/{ID}/index.theme', re.sub(r'Symbiote(?!OS)', ID, swap(text('themes/Symbiote/index.theme'), ('The SymbioteOS look', 'The SymbioteOS look in orange'))))
# GTK 4. Inside a vault, Symbiote Rhizome must still show which one: purple stays purple there, and Work/Personal gets a stronger orange.
s = text('symbiote-theme/gtk-4.0.css').replace('symbiote-cuttlefish ', 'symbiote-theme ').replace('Symbiote Files', 'Symbiote Rhizome'); vault = re.search(r'window\.vault-os \{[^}]*\}', s)[0]
s = swap(recolor(s.replace(vault, '@VAULT@')), ('--accent-fg-color: #ffffff', '--accent-fg-color: ' + ON_ACCENT), ('symbiote-theme', PKG), ('a purple line', 'an orange line'),
         ('the Symbiote OS vault', 'the Symbiote OS or Work/Personal vault'),
         ('@VAULT@', vault + '\nwindow.vault-work { --headerbar-bg-color: #6a3a0a; --headerbar-backdrop-color: #4a2907; --view-bg-color: #1a1006; }'))
write(f'{PKG}/gtk-4.0.css', s)
# Terminal: the eight standard colors keep their meaning, purple included
s = text('symbiote-theme/symbiote.palette')
s = re.sub(r'^(?!Color(5|13)=)(.*)$', lambda m: recolor(m[0]), s, flags=re.M)
write(f'{PKG}/symbiote-orange.palette', swap(s, ('Name=SymbioteOS', 'Name=' + NAME)))
write('gtksourceview-5/styles/symbiote-orange.xml', swap(recolor(text('gtksourceview-5/styles/symbiote.xml')), ('id="symbiote" name="SymbioteOS"', f'id="symbiote-orange" name="{NAME}"')))
# Icons, but not the three-color mark in the top bar
for f in sorted((src / 'icons/Symbiote').rglob('*')):
    if f.is_file():
        s = f.read_text(); rel = f.relative_to(src / 'icons/Symbiote')
        if f.name == 'index.theme': s = swap(s, ('Name=Symbiote', 'Name=' + ID), ('SymbioteOS app', 'Orange SymbioteOS app'))
        elif f.name == 'fedora-logo-icon.svg': s = swap(s, ('#130A22', ON_ACCENT))
        else: s = recolor(s)
        write(f'icons/{ID}/{rel}', s)
shutil.copytree(src / 'fonts/symbiote-theme', out / 'fonts'); shutil.copytree(next((src / 'licenses').iterdir()), out / 'licenses')

# Nothing purple may be left, apart from the places named above
for f in out.rglob('*'):
    if f.suffix not in ('.css', '.svg', '.xml', '.palette') or 'gtk-3.0' in str(f) or f.name == 'fedora-logo-icon.svg': continue
    s = re.sub(r'window\.vault-os \{[^}]*\}|^Color(4|5|12|13)=.*$', '', f.read_text(), flags=re.M)
    left = {h for h in re.findall(r'#[0-9a-fA-F]{6}\b', s) if h.lower() not in KEEP and purple([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)])}
    if left: raise SystemExit(f'{f}: still purple: {left}')
print('recolored into', out)
