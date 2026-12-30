from PIL import Image, ImageOps, ImageFilter
import numpy as np, colorsys
from scipy import ndimage
A=np.asarray(ImageOps.exif_transpose(Image.open('/mnt/user-data/uploads/3442c204-image.jpg')).convert('RGB'),float)
B=np.asarray(Image.open('/tmp/hero/raw/base.png').convert('RGB'),float)
XS=[(45,427),(449,832),(854,1236),(1259,1641),(1663,2046),(2068,2451)]; YS=[(45,422),(444,821),(843,1220),(1242,1619)]
def hsv(a):
    r,g,b=[a[...,i]/255 for i in range(3)]; mx=np.max(a,2)/255; mn=np.min(a,2)/255; d=mx-mn+1e-9
    h=np.where(mx==r,((g-b)/d)%6,np.where(mx==g,(b-r)/d+2,(r-g)/d+4))*60
    return h, np.where(mx>0,d/mx,0), mx
def eyes(a, box):
    l,t,r,b=box; h,s,v=hsv(a); m=np.zeros(v.shape,bool); m[t:b,l:r]=True
    m&=(s<0.35)&(v<0.42)
    lab,n=ndimage.label(m); sz=ndimage.sum(m,lab,range(1,n+1)); order=np.argsort(sz)[::-1]+1
    cs=[ndimage.center_of_mass(lab==i) for i in order[:8]]
    a0=cs[0]; a1=next(p for p in cs[1:] if abs(p[1]-a0[1])>0.12*(box[2]-box[0])*2)
    c=[a0,a1]; c.sort(key=lambda p:p[1]); return np.array(c)
H,W=B.shape[:2]
be=eyes(B,(int(.42*W),int(.15*H),int(.58*W),int(.21*H)))
def cell(i,j):
    (x0,x1),(y0,y1)=XS[j],YS[i]; c=A[y0:y1,x0:x1]; ch,cw=c.shape[:2]
    ce=eyes(c,(int(.3*cw),int(.38*ch),int(.7*cw),int(.62*ch)))
    h,s,v=hsv(c)
    bg=np.median(np.concatenate([c[:15].reshape(-1,3),c[:, :15].reshape(-1,3)]),0)
    skin=np.median(c[int(ce[:,0].mean())+25:int(ce[:,0].mean())+45, int(ce[0,1]):int(ce[1,1])].reshape(-1,3),0)
    dbg=np.sqrt(((c-bg)**2).sum(2)); dsk=np.sqrt(((c-skin)**2).sum(2))
    hair=(dbg>35)&(dsk>42)&(h>=19)&(h<=55)&(s>0.18)
    hair=ndimage.binary_closing(hair,iterations=2)&(dbg>20)
    hair=ndimage.binary_opening(hair,iterations=1)
    holes=ndimage.binary_fill_holes(hair)&~hair; lab,n=ndimage.label(holes)
    if n: sz=ndimage.sum(holes,lab,range(1,n+1)); hair|=np.isin(lab,[q+1 for q,z in enumerate(sz) if z<600])
    lab,n=ndimage.label(hair); sz=ndimage.sum(hair,lab,range(1,n+1)); hair=np.isin(lab,[q+1 for q,z in enumerate(sz) if z>1500])
    return c,hair,ce
def place(i,j):
    c,hair,ce=cell(i,j)
    sc=np.linalg.norm(be[1]-be[0])/np.linalg.norm(ce[1]-ce[0])
    rgba=np.dstack([c,hair*255.]).astype(np.uint8)
    im=Image.fromarray(rgba).filter(ImageFilter.SMOOTH)
    im=im.resize((round(c.shape[1]*sc),round(c.shape[0]*sc)),Image.LANCZOS)
    mid=(ce[0]+ce[1])/2*sc; bm=(be[0]+be[1])/2
    off=(int(round(bm[1]-mid[1])),int(round(bm[0]-mid[0])))
    return im,off,sc,ce
import cv2
def place2(i,j):
    """Front hair, plus a back layer: the hair's outline filled in, drawn behind the body."""
    c,hair,ce=cell(i,j)
    full=ndimage.binary_fill_holes(ndimage.binary_closing(hair,iterations=6))
    back=full & ~hair
    fill=cv2.inpaint(c.astype(np.uint8),(back*255).astype(np.uint8),9,cv2.INPAINT_TELEA)
    sc=np.linalg.norm(be[1]-be[0])/np.linalg.norm(ce[1]-ce[0])
    mid=(ce[0]+ce[1])/2*sc; bm=(be[0]+be[1])/2
    off=(int(round(bm[1]-mid[1])),int(round(bm[0]-mid[0])))
    def mk(rgb,m):
        im=Image.fromarray(np.dstack([rgb.astype(np.uint8),(m*255).astype(np.uint8)])).filter(ImageFilter.SMOOTH)
        return im.resize((round(c.shape[1]*sc),round(c.shape[0]*sc)),Image.LANCZOS)
    return mk(c,hair), mk(fill,full), off
def compose(i,j,base=B):
    front,back,off=place2(i,j)
    bg=Image.new('RGBA',(base.shape[1],base.shape[0]),(232,232,232,255))
    bg.paste(back,off,back)
    import json; LL=json.load(open('/tmp/hero/out/hero.json'))['layers']['base']
    for k in ('paint','skin','iris'):
        L=LL[k]; body=Image.open('/tmp/hero/out/'+L['file']).convert('RGBA')
        body=body.resize((round(body.width/0.4),round(body.height/0.4)))
        bg.alpha_composite(body,(round(L['x']/0.4),round(L['y']/0.4)))
    bg.paste(front,off,front)
    return bg
