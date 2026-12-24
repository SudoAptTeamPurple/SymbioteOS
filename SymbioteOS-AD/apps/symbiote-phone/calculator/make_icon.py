# Draws the Symbiote Calculator icon in brand kit colors. Run: python3 make_icon.py
import os
from PIL import Image, ImageDraw
VOID=(7,7,9); RAISED=(26,26,33); GREEN=(226,74,74); GB=(26,9,9); GOLD=(242,194,48); PINK=(240,138,36)
def icon(S):
    k=4; N=S*k; im=Image.new("RGBA",(N,N),(0,0,0,0)); d=ImageDraw.Draw(im)
    d.rounded_rectangle([0,0,N-1,N-1],radius=int(N*0.22),fill=VOID)
    g=N*0.06; s=(N-2*N*0.17-g)/2; x0=N*0.17
    cells=[(0,0,GB,GREEN,'+'),(1,0,RAISED,PINK,'-'),(0,1,RAISED,GOLD,'x'),(1,1,GREEN,VOID,'=')]
    w=int(N*0.038)
    for cx,cy,bg,fg,sym in cells:
        x=x0+cx*(s+g); y=x0+cy*(s+g); d.rounded_rectangle([x,y,x+s,y+s],radius=int(s*0.28),fill=bg)
        mx=x+s/2; my=y+s/2; a=s*0.22
        if sym in '+-=': d.line([mx-a,my-(a*0.55 if sym=='=' else 0),mx+a,my-(a*0.55 if sym=='=' else 0)],fill=fg,width=w)
        if sym=='+': d.line([mx,my-a,mx,my+a],fill=fg,width=w)
        if sym=='=': d.line([mx-a,my+a*0.55,mx+a,my+a*0.55],fill=fg,width=w)
        if sym=='x': d.line([mx-a*0.8,my-a*0.8,mx+a*0.8,my+a*0.8],fill=fg,width=w); d.line([mx-a*0.8,my+a*0.8,mx+a*0.8,my-a*0.8],fill=fg,width=w)
    return im.resize((S,S),Image.LANCZOS)
here=os.path.dirname(os.path.abspath(__file__))
for name,s in [("mdpi",48),("hdpi",72),("xhdpi",96),("xxhdpi",144),("xxxhdpi",192)]:
    p=os.path.join(here,"res","mipmap-"+name); os.makedirs(p,exist_ok=True); icon(s).save(os.path.join(p,"ic_launcher.png"))
os.makedirs(os.path.join(here,"preview"),exist_ok=True); icon(512).save(os.path.join(here,"preview","icon-512.png"))
print("ok")
