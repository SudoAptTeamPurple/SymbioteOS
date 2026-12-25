#!/usr/bin/env python3
"""Draws the icon and the wordmark in every size, from mark.svg and the name in app.env.

Needs: pip install fonttools brotli cairosvg pillow. Pass the Syne font file, which get-source.sh
downloads: python3 art/draw.py build-tree/fonts/Syne.ttf"""
import io, os, re, sys
import cairosvg
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
NAME = re.search(r'^NAME="(.*)"', open(f"{HERE}/../app.env").read(), re.M)[1]
MARK = open(f"{HERE}/mark.svg").read()
INNER = re.search(r"<svg[^>]*>(.*)</svg>", MARK, re.S)[1]
WHITE = '''<g fill="none" stroke="#fff"><path stroke-width="18" stroke-linecap="round" d="M256 268 256 232M256 268 224 288M256 268 288 288"/>
<g stroke-width="22"><circle cx="256" cy="152" r="78"/><circle cx="152" cy="338" r="78"/><circle cx="360" cy="338" r="78"/></g></g>
<g fill="#fff"><circle cx="256" cy="152" r="34"/><circle cx="152" cy="338" r="34"/><circle cx="360" cy="338" r="34"/></g>'''
OUT = f"{HERE}/../overlay"


def svg(body, size=512, view="0 0 512 512"):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{view}" width="{size}" height="{size}">{body}</svg>'


def put(path, body, w, h=None):
    path = f"{OUT}/{path}"
    os.makedirs(os.path.dirname(path), exist_ok=True)
    if path.endswith(".svg"):
        open(path, "w").write(body)
    else:
        png = cairosvg.svg2png(bytestring=body.encode(), output_width=w, output_height=h or w)
        Image.open(io.BytesIO(png)).save(path, optimize=True)


def inset(body, scale):  # the mark, smaller, in the middle of its square
    gap = 256 * (1 - scale)
    return f'<g transform="translate({gap} {gap + 8 * scale}) scale({scale})">{body}</g>'


def word(color):  # the name in Syne 800, as outlines, so no font has to be there
    x, paths = 0, []
    for char in NAME:
        glyph = cmap[ord(char)]
        pen = SVGPathPen(glyphs)
        glyphs[glyph].draw(pen)
        paths.append(f'<path transform="translate({x} 0) scale(1 -1)" d="{pen.getCommands()}"/>')
        x += glyphs[glyph].width
    return f'<g fill="{color}">{"".join(paths)}</g>', x


font = instantiateVariableFont(TTFont(sys.argv[1]), {"wght": 800})
glyphs, cmap, em = font.getGlyphSet(), font.getBestCmap(), font["head"].unitsPerEm
INK, DEEP = "#F3EFF8", "#6E1A1A"
VOID = '<rect width="512" height="512" fill="#070709"/>'
TILE = '<rect width="512" height="512" rx="112" fill="#070709"/>'
icon, white = svg(INNER), svg(WHITE)
tile, full = svg(TILE + inset(INNER, .82)), svg(VOID + inset(INNER, .6))


def lockup(color, ratio):  # mark and name side by side, in a box of the given shape
    body, width = word(color)
    size = 380 / em
    total = 512 + 40 + width * size + 16
    high = total / ratio
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 {256 - high / 2} {total} {high}">{INNER}'
            f'<g transform="translate(552 {256 + 0.35 * em * size}) scale({size})">{body}</g></svg>')


def wordmark(color):
    body, width = word(color)
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="-20 {-0.8 * em} {width + 40} {em * 1.1}">{body}</svg>', (width + 40) / (em * 1.1))


mobile, res = "mobile/assets", "mobile/android/app/src/main/res"
for theme, color in (("dark", INK), ("light", DEEP)):
    lock = lockup(color, 5.6)
    put(f"{mobile}/immich-logo-inline-{theme}.svg", lock, 0)
    put(f"{mobile}/immich-logo-inline-{theme}.png", lock, 1400, 250)
    text, ratio = wordmark(color)
    put(f"{mobile}/immich-text-{theme}.png", text, 1400, round(1400 / ratio))
    for name in ("inline", "stacked", "futo"):
        put(f"logos/immich-logo-{name}-{theme}.svg", lock, 0)
put(f"{mobile}/immich-logo.svg", icon, 0)
put(f"{mobile}/immich-logo.png", icon, 1024)
put(f"{mobile}/immich-logo-w-bg.png", tile, 1024)
put(f"{mobile}/immich-logo-w-bg-android.png", tile, 1024)
put(f"{mobile}/immich-logo-android-adaptive-icon.png", svg(inset(INNER, .5)), 324)
put(f"{mobile}/immich-splash.png", icon, 320)
put(f"{mobile}/immich-splash-android12.png", svg(inset(INNER, .5)), 1152)
for name, scale in (("mdpi", 1), ("hdpi", 1.5), ("xhdpi", 2), ("xxhdpi", 3), ("xxxhdpi", 4)):
    put(f"{res}/mipmap-{name}/ic_launcher.png", tile, int(48 * scale))
    put(f"{res}/mipmap-{name}/ic_foreground.png", svg(inset(INNER, .5)), int(108 * scale))
    put(f"{res}/mipmap-{name}/ic_mono.png", svg(inset(WHITE, .5)), int(108 * scale))
    put(f"{res}/drawable-{name}/notification_icon.png", white, int(24 * scale))
    put(f"{res}/drawable-{name}/splash.png", icon, int(80 * scale))
    for night in ("", "-night"):
        put(f"{res}/drawable{night}-{name}/android12splash.png", svg(inset(INNER, .5)), int(288 * scale))
put("logos/immich-logo.svg", icon, 0)
put("web/static/icon.svg", tile, 0)
put("web/static/apple-icon-180.png", full, 180)
put("web/static/manifest-icon-192.maskable.png", full, 192)
put("web/static/manifest-icon-512.maskable.png", full, 512)
put("web/static/favicon.png", tile, 48)
Image.open(f"{OUT}/web/static/favicon.png").save(f"{OUT}/web/static/favicon.ico", sizes=[(48, 48), (32, 32), (16, 16)])
os.remove(f"{OUT}/web/static/favicon.png")
for path, body, size in (("icon.png", tile, 256), ("icon.svg", tile, 0), ("logo.svg", lockup(INK, 5.6), 0)):
    put(f"../desktop/art/{path}", body, size)
