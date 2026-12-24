# Draws the Symbiote Keyboard icon in brand kit colors. Run: python3 make_icon.py
import os
from PIL import Image, ImageDraw
VOID=(7,7,9); RAISED=(26,26,33); GREEN=(226,74,74); GB=(26,9,9); GOLD=(242,194,48); PINK=(240,138,36)
def icon(S):
    k=4; N=S*k; im=Image.new("RGBA",(N,N),(0,0,0,0)); d=ImageDraw.Draw(im)
    d.rounded_rectangle([0,0,N-1,N-1],radius=int(N*0.22),fill=VOID)
    d.rounded_rectangle([N*0.14,N*0.3,N*0.86,N*0.72],radius=int(N*0.07),fill=GB,outline=GREEN,width=int(N*0.03))
    kw=N*0.075; g=N*0.03
    for r,(n,x0) in enumerate([(6,0.215),(5,0.255),(0,0)]):
        for i in range(n):
            x=N*x0+i*(kw+g); y=N*0.37+r*(kw+g)
            d.rounded_rectangle([x,y,x+kw,y+kw*0.85],radius=int(N*0.015),fill=GREEN if (i+r)%3 else GOLD)
    d.rounded_rectangle([N*0.3,N*0.59,N*0.7,N*0.64],radius=int(N*0.02),fill=PINK)
    return im.resize((S,S),Image.LANCZOS)
here=os.path.dirname(os.path.abspath(__file__))
for name,s in [("mdpi",48),("hdpi",72),("xhdpi",96),("xxhdpi",144),("xxxhdpi",192)]:
    p=os.path.join(here,"res","mipmap-"+name); os.makedirs(p,exist_ok=True); icon(s).save(os.path.join(p,"ic_launcher.png"))
os.makedirs(os.path.join(here,"preview"),exist_ok=True); icon(512).save(os.path.join(here,"preview","icon-512.png"))
print("ok")
