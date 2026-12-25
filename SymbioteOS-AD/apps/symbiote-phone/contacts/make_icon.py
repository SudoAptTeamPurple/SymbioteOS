# Draws the Symbiote Contacts icon in brand kit colors. Run: python3 make_icon.py
import os
from PIL import Image, ImageDraw
VOID=(7,7,9); GREEN=(226,74,74); GB=(26,9,9); GOLD=(242,194,48); PINK=(240,138,36); PB=(26,16,6)
def icon(S):
    k=4; N=S*k; im=Image.new("RGBA",(N,N),(0,0,0,0)); d=ImageDraw.Draw(im)
    d.rounded_rectangle([0,0,N-1,N-1],radius=int(N*0.22),fill=VOID)
    def person(cx,cy,sc,fill,line):
        r=N*0.09*sc; d.ellipse([cx-r,cy-r*2.3,cx+r,cy-r*0.3],fill=fill,outline=line,width=int(N*0.03))
        w=N*0.17*sc; d.pieslice([cx-w,cy,cx+w,cy+w*2],180,360,fill=fill,outline=line,width=int(N*0.03))
    person(N*0.62,N*0.50,0.85,PB,PINK)
    person(N*0.42,N*0.56,1.05,GB,GREEN)
    r=N*0.045; d.ellipse([N*0.74-r,N*0.24-r,N*0.74+r,N*0.24+r],fill=GOLD)
    return im.resize((S,S),Image.LANCZOS)
here=os.path.dirname(os.path.abspath(__file__))
for name,s in [("mdpi",48),("hdpi",72),("xhdpi",96),("xxhdpi",144),("xxxhdpi",192)]:
    p=os.path.join(here,"res","mipmap-"+name); os.makedirs(p,exist_ok=True); icon(s).save(os.path.join(p,"ic_launcher.png"))
os.makedirs(os.path.join(here,"preview"),exist_ok=True); icon(512).save(os.path.join(here,"preview","icon-512.png"))
print("ok")
