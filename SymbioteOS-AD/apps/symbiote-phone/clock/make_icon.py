# Draws the Symbiote Cicada icon (brand kit colors) at several sizes. Run: python3 make_icon.py
import math, os
from PIL import Image, ImageDraw
VOID=(7,7,9); RAISED=(26,26,33); GREEN=(226,74,74); GREEN_BLACK=(26,9,9); GOLD=(242,194,48); PINK=(240,138,36)
def icon(S):
    k=4; N=S*k; im=Image.new("RGBA",(N,N),(0,0,0,0)); d=ImageDraw.Draw(im)
    d.rounded_rectangle([0,0,N-1,N-1],radius=int(N*0.22),fill=VOID)
    c=N/2; R=N*0.34
    d.ellipse([c-R,c-R,c+R,c+R],fill=GREEN_BLACK)
    w=int(N*0.065)
    d.ellipse([c-R,c-R,c+R,c+R],outline=GREEN,width=w)
    for i in range(12):
        a=math.pi*2*i/12; r1=R*0.70; r2=R*0.82
        d.line([c+math.cos(a)*r1,c+math.sin(a)*r1,c+math.cos(a)*r2,c+math.sin(a)*r2],fill=(226,74,74,150),width=int(N*0.018))
    def hand(angle,length,width,col):
        a=math.radians(angle-90); x=c+math.cos(a)*length; y=c+math.sin(a)*length
        d.line([c,c,x,y],fill=col,width=width); d.ellipse([x-width/2,y-width/2,x+width/2,y+width/2],fill=col)
    hand(305,R*0.50,int(N*0.06),GOLD)   # hour hand pointing ~10
    hand(60,R*0.66,int(N*0.045),GOLD)   # minute hand ~10 past
    r=N*0.055; d.ellipse([c-r,c-r,c+r,c+r],fill=VOID,outline=GOLD,width=int(N*0.022))
    r=N*0.02; d.ellipse([c-r,c-r,c+r,c+r],fill=GOLD)
    # tendril bead on the ring (gold membrane mark) and a orange Work/Personal bead
    a=math.radians(-40); bx=c+math.cos(a)*R; by=c+math.sin(a)*R; r=N*0.045
    d.ellipse([bx-r,by-r,bx+r,by+r],fill=GOLD,outline=VOID,width=int(N*0.012))
    a=math.radians(140); bx=c+math.cos(a)*R; by=c+math.sin(a)*R; r=N*0.032
    d.ellipse([bx-r,by-r,bx+r,by+r],fill=PINK,outline=VOID,width=int(N*0.01))
    return im.resize((S,S),Image.LANCZOS)
here=os.path.dirname(os.path.abspath(__file__))
for name,s in [("mdpi",48),("hdpi",72),("xhdpi",96),("xxhdpi",144),("xxxhdpi",192)]:
    p=os.path.join(here,"res","mipmap-"+name); os.makedirs(p,exist_ok=True); icon(s).save(os.path.join(p,"ic_launcher.png"))
os.makedirs(os.path.join(here,"preview"),exist_ok=True); icon(512).save(os.path.join(here,"preview","icon-512.png"))
print("ok")
