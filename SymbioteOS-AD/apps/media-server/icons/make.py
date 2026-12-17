# Draws the two orchid launcher icons (our own artwork, not the projects' logos).
import sys, math
from PIL import Image, ImageDraw, ImageFilter
S=1024
def base():
    im=Image.new("RGBA",(S,S)); px=im.load()
    a=(58,0,51); b=(31,19,48)
    for y in range(S):
        for x in range(S):
            t=(x+y)/(2*S); px[x,y]=tuple(int(a[i]*(1-t)+b[i]*t) for i in range(3))+(255,)
    glow=Image.new("RGBA",(S,S),(0,0,0,0)); g=ImageDraw.Draw(glow)
    g.ellipse((S*.45,-S*.2,S*1.2,S*.55),fill=(196,31,128,110)); g.ellipse((-S*.2,S*.55,S*.5,S*1.2),fill=(181,126,220,90))
    im=Image.alpha_composite(im,glow.filter(ImageFilter.GaussianBlur(120)))
    m=Image.new("L",(S,S),0); ImageDraw.Draw(m).rounded_rectangle((40,40,S-40,S-40),radius=220,fill=255)
    out=Image.new("RGBA",(S,S),(0,0,0,0)); out.paste(im,(0,0),m); return out
def media():
    im=base(); d=ImageDraw.Draw(im)
    d.rounded_rectangle((230,300,794,724),radius=70,outline=(243,230,241,255),width=34)
    d.polygon([(450,400),(450,624),(640,512)],fill=(196,31,128,255))
    for i,x in enumerate((300,400,500,600,700)): d.ellipse((x-14,250-14,x+14,250+14),fill=(181,126,220,255))
    return im
def photos():
    im=base(); d=ImageDraw.Draw(im); c=S/2
    cols=[(196,31,128),(181,126,220),(133,0,79),(230,120,190),(150,90,210),(196,31,128)]
    for k in range(6):
        a=math.radians(k*60-90); x=c+150*math.cos(a); y=c+150*math.sin(a)
        petal=Image.new("RGBA",(S,S),(0,0,0,0)); ImageDraw.Draw(petal).ellipse((x-150,y-150,x+150,y+150),fill=cols[k]+(190,))
        im=Image.alpha_composite(im,petal)
    d=ImageDraw.Draw(im); d.ellipse((c-90,c-90,c+90,c+90),fill=(31,19,48,255)); d.ellipse((c-40,c-40,c+40,c+40),fill=(243,230,241,255))
    return im
out=sys.argv[1]
media().resize((256,256),Image.LANCZOS).save(out+"/jellyfin.png")
photos().resize((256,256),Image.LANCZOS).save(out+"/immich.png")
