from PIL import Image, ImageOps, ImageFilter
import numpy as np, cv2, json, sys
from scipy import ndimage
def load(p): return np.asarray(ImageOps.exif_transpose(Image.open(p)).convert('RGB'),float)
def hsv(a):
    r,g,b=[a[...,i]/255 for i in range(3)]; mx=np.max(a,2)/255; mn=np.min(a,2)/255; d=mx-mn+1e-9
    h=np.where(mx==r,((g-b)/d)%6,np.where(mx==g,(b-r)/d+2,(r-g)/d+4))*60
    return h, np.where(mx>0,d/mx,0), mx
def runs(idx):
    out=[]
    if len(idx)==0: return out
    s=p=idx[0]
    for i in idx[1:]:
        if i!=p+1: out.append((s,p)); s=i
        p=i
    out.append((s,p)); return out
def cells(a):
    """Cells between the grid's ruled lines."""
    g=a.mean(2); bg=np.median(g)
    line=(g<bg-12)&(g>bg-70)
    def cuts(frac, n):
        r=runs(np.where(frac>0.55)[0]); edges=[0]+[x for rr in r for x in rr]+[n-1]
        segs=[(edges[i]+1,edges[i+1]-1) for i in range(0,len(edges)-1)]
        return [(x0+6,x1-6) for x0,x1 in segs if x1-x0>150]
    xs=cuts(line.mean(0),a.shape[1]); ys=cuts(line.mean(1),a.shape[0])
    return [(x,y) for y in ys for x in xs]
def eyes(a, box):
    l,t,r,b=box; h,s,v=hsv(a); m=np.zeros(v.shape,bool); m[t:b,l:r]=True
    m&=(s<0.35)&(v<0.42)
    lab,n=ndimage.label(m); sz=ndimage.sum(m,lab,range(1,n+1)); order=np.argsort(sz)[::-1]+1
    cs=[ndimage.center_of_mass(lab==i) for i in order[:8]]
    a0=cs[0]; a1=next(p for p in cs[1:] if abs(p[1]-a0[1])>0.24*(r-l))
    c=[a0,a1]; c.sort(key=lambda p:p[1]); return np.array(c)
def cells(a, sheet1=False):
    if sheet1:
        XS=[(45,427),(449,832),(854,1236),(1259,1641),(1663,2046),(2068,2451)]; YS=[(45,422),(444,821),(843,1220),(1242,1619)]
    else:
        H,W=a.shape[:2]; w=W/6; h=H/4
        XS=[(int(i*w)+8,int((i+1)*w)-8) for i in range(6)]; YS=[(int(j*h)+8,int((j+1)*h)-8) for j in range(4)]
    return [(x,y) for y in YS for x in XS]
def crops(a, sheet1=False):
    out=[]
    for (x0,x1),(y0,y1) in cells(a,sheet1):
        c=a[y0:y1,x0:x1]; ch,cw=c.shape[:2]
        try: e=eyes(c,(int(.25*cw),int(.3*ch),int(.75*cw),int(.62*ch)))
        except StopIteration: e=None
        out.append((c,e))
    return out
