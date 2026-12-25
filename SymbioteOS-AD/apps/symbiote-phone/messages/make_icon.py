# Draws the Symbiote Messages icon in brand kit colors. Run: python3 make_icon.py
import os
from PIL import Image, ImageDraw
VOID=(7,7,9); PINK=(240,138,36); PB=(26,16,6); GOLD=(242,194,48); GREEN=(226,74,74)
def icon(S):
    k=4; N=S*k; im=Image.new("RGBA",(N,N),(0,0,0,0)); d=ImageDraw.Draw(im)
    d.rounded_rectangle([0,0,N-1,N-1],radius=int(N*0.22),fill=VOID)
    d.rounded_rectangle([N*0.2,N*0.24,N*0.8,N*0.66],radius=int(N*0.12),fill=PB,outline=PINK,width=int(N*0.035))
    d.polygon([(N*0.32,N*0.64),(N*0.27,N*0.79),(N*0.46,N*0.65)],fill=PINK)
    for i,c in enumerate([GREEN,GOLD,PINK]):
        x=N*(0.38+i*0.12); r=N*0.035; d.ellipse([x-r,N*0.45-r,x+r,N*0.45+r],fill=c)
    return im.resize((S,S),Image.LANCZOS)
here=os.path.dirname(os.path.abspath(__file__))
for name,s in [("mdpi",48),("hdpi",72),("xhdpi",96),("xxhdpi",144),("xxxhdpi",192)]:
    p=os.path.join(here,"res","mipmap-"+name); os.makedirs(p,exist_ok=True); icon(s).save(os.path.join(p,"ic_launcher.png"))
os.makedirs(os.path.join(here,"preview"),exist_ok=True); icon(512).save(os.path.join(here,"preview","icon-512.png"))
print("ok")
