# Draws the Symbiote Recorder icon in brand kit colors. Run: python3 make_icon.py
import os
from PIL import Image, ImageDraw
VOID=(7,7,9); PINK=(240,138,36); PB=(26,16,6); GOLD=(242,194,48)
def icon(S):
    k=4; N=S*k; im=Image.new("RGBA",(N,N),(0,0,0,0)); d=ImageDraw.Draw(im)
    d.rounded_rectangle([0,0,N-1,N-1],radius=int(N*0.22),fill=VOID)
    hs=[0.10,0.22,0.36,0.50,0.30,0.42,0.18,0.08]
    w=N*0.055
    for i,h in enumerate(hs):
        x=N*0.5+(i-(len(hs)-1)/2)*N*0.085
        c=GOLD if h>=0.5 else PINK
        d.rounded_rectangle([x-w/2,N*0.5-N*h/2,x+w/2,N*0.5+N*h/2],radius=int(w/2),fill=c)
    return im.resize((S,S),Image.LANCZOS)
here=os.path.dirname(os.path.abspath(__file__))
for name,s in [("mdpi",48),("hdpi",72),("xhdpi",96),("xxhdpi",144),("xxxhdpi",192)]:
    p=os.path.join(here,"res","mipmap-"+name); os.makedirs(p,exist_ok=True); icon(s).save(os.path.join(p,"ic_launcher.png"))
os.makedirs(os.path.join(here,"preview"),exist_ok=True); icon(512).save(os.path.join(here,"preview","icon-512.png"))
print("ok")
