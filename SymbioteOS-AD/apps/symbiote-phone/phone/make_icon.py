# Draws the Symbiote Phone icon in brand kit colors. Run: python3 make_icon.py
import os
from PIL import Image, ImageDraw
VOID=(7,7,9); GREEN=(226,74,74); GB=(26,9,9); GOLD=(242,194,48)
def icon(S):
    k=4; N=S*k; im=Image.new("RGBA",(N,N),(0,0,0,0)); d=ImageDraw.Draw(im)
    d.rounded_rectangle([0,0,N-1,N-1],radius=int(N*0.22),fill=VOID)
    sc=N/24*0.62; ox=N*0.5-12*sc; oy=N*0.5-12*sc
    pts=[(6.5,3.5),(9.5,3.5),(11,8),(8.8,9.6),(10,12.3),(11.7,14),(14.4,15.2),(16,13),(20.5,14.5),(20.5,17.5),(19.7,19.8),(17,20.5),(10,19.5),(5.5,15),(3.5,7),(4.3,4.3)]
    d.polygon([(ox+x*sc,oy+y*sc) for x,y in pts],fill=GREEN)
    for i,r in enumerate([0.20,0.28]):
        b=[N*0.5-N*r+N*0.06,N*0.5-N*r-N*0.06,N*0.5+N*r+N*0.06,N*0.5+N*r-N*0.06]
        d.arc(b,-75,-15,fill=GOLD,width=int(N*0.035))
    return im.resize((S,S),Image.LANCZOS)
here=os.path.dirname(os.path.abspath(__file__))
for name,s in [("mdpi",48),("hdpi",72),("xhdpi",96),("xxhdpi",144),("xxxhdpi",192)]:
    p=os.path.join(here,"res","mipmap-"+name); os.makedirs(p,exist_ok=True); icon(s).save(os.path.join(p,"ic_launcher.png"))
os.makedirs(os.path.join(here,"preview"),exist_ok=True); icon(512).save(os.path.join(here,"preview","icon-512.png"))
print("ok")
