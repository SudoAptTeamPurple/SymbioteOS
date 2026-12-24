# Draws the Symbiote Camera icon in brand kit colors. Run: python3 make_icon.py
import os
from PIL import Image, ImageDraw
VOID=(7,7,9); GREEN=(226,74,74); GB=(26,9,9); GOLD=(242,194,48); PINK=(240,138,36)
def icon(S):
    k=4; N=S*k; im=Image.new("RGBA",(N,N),(0,0,0,0)); d=ImageDraw.Draw(im)
    d.rounded_rectangle([0,0,N-1,N-1],radius=int(N*0.22),fill=VOID)
    w=int(N*0.035)
    d.rounded_rectangle([N*0.16,N*0.32,N*0.84,N*0.76],radius=int(N*0.08),fill=GB,outline=GREEN,width=w)
    d.rounded_rectangle([N*0.38,N*0.24,N*0.62,N*0.34],radius=int(N*0.03),fill=GREEN)
    c=N*0.5; cy=N*0.54; r=N*0.15
    d.ellipse([c-r,cy-r,c+r,cy+r],fill=VOID,outline=GOLD,width=w)
    r2=N*0.06; d.ellipse([c-r2,cy-r2,c+r2,cy+r2],fill=PINK)
    r3=N*0.025; d.ellipse([N*0.72-r3,N*0.42-r3,N*0.72+r3,N*0.42+r3],fill=GOLD)
    return im.resize((S,S),Image.LANCZOS)
here=os.path.dirname(os.path.abspath(__file__))
for name,s in [("mdpi",48),("hdpi",72),("xhdpi",96),("xxhdpi",144),("xxxhdpi",192)]:
    p=os.path.join(here,"res","mipmap-"+name); os.makedirs(p,exist_ok=True); icon(s).save(os.path.join(p,"ic_launcher.png"))
os.makedirs(os.path.join(here,"preview"),exist_ok=True); icon(512).save(os.path.join(here,"preview","icon-512.png"))
print("ok")
