from PIL import Image, ImageDraw
def draw(size, maskable=False):
    S=1024; im=Image.new('RGBA',(S,S),(0,0,0,0)); d=ImageDraw.Draw(im)
    if maskable: d.rectangle([0,0,S,S],fill=(47,93,52,255))
    else: d.rounded_rectangle([0,0,S-1,S-1],radius=220,fill=(47,93,52,255))
    k=0.78 if maskable else 1.0
    def T(x,y): return (S/2+(x-S/2)*k, S/2+(y-S/2)*k)
    # tierra
    d.ellipse([*T(170,700),*T(854,900)],fill=(122,82,48,255))
    # tallo
    d.line([T(512,760),T(512,430)],fill=(246,241,228,255),width=int(46*k))
    # hojas
    d.ellipse([*T(240,330),*T(520,520)],fill=(143,190,80,255))
    d.ellipse([*T(504,250),*T(800,470)],fill=(168,206,94,255))
    # luna
    d.ellipse([*T(690,110),*T(880,300)],fill=(246,241,228,255))
    d.ellipse([*T(740,90),*T(920,270)],fill=(47,93,52,255))
    return im.resize((size,size),Image.LANCZOS)
draw(192).save('icons/icon-192.png'); draw(512).save('icons/icon-512.png')
draw(512,True).save('icons/icon-maskable-512.png'); draw(180).convert('RGB').save('icons/apple-touch-icon.png')
