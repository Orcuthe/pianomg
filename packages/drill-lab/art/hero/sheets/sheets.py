exec(open('/tmp/sheet/grid.py').read())
import os
B=load('/tmp/hero/raw/base.png'); H,W=B.shape[:2]
be=eyes(B,(int(.42*W),int(.15*H),int(.58*W),int(.21*H)))
SHEETS={'hair1':('3442c204','hair',True),'hair2':('8a7a23da','hair',False),'beard1':('b41e57cd','diff',False),
        'beard2':('9db9f674','diff',False),'marks':('a6a82f1b','diff',False),
        'hats1':('8814f1a1','diff',False),'hats2':('95d75b92','diff',False),'helmets':('1705a2ac','diff',False),'hats3':('81f98e2e','diff',False)}
def fixed_eyes(cr):
    ds=np.array([np.linalg.norm(e[1]-e[0]) if e is not None else np.nan for c,e in cr])
    med=np.nanmedian(ds); good=[e for (c,e),d in zip(cr,ds) if e is not None and abs(d-med)<0.12*med]
    mean=np.mean(good,0)
    return [e if (e is not None and abs(np.linalg.norm(e[1]-e[0])-med)<0.12*med) else mean for c,e in cr]
def warp(c, e, to, size):
    """Scale and shift c so that its eyes e land on the eyes `to`, on a canvas of `size`."""
    sc=np.linalg.norm(to[1]-to[0])/np.linalg.norm(e[1]-e[0])
    m=(e[0]+e[1])/2; t=(to[0]+to[1])/2
    M=np.float32([[sc,0,t[1]-sc*m[1]],[0,sc,t[0]-sc*m[0]]])
    return cv2.warpAffine(c.astype(np.float32),M,size,flags=cv2.INTER_LANCZOS4,borderMode=cv2.BORDER_CONSTANT,borderValue=(0,0,0,0) if c.shape[2]==4 else (248,244,233))
def hair_mask(c, e):
    h,s,v=hsv(c)
    bg=np.median(np.concatenate([c[:15].reshape(-1,3),c[:, :15].reshape(-1,3)]),0)
    y=int(e[:,0].mean()); skin=np.median(c[y+25:y+45,int(e[0,1]):int(e[1,1])].reshape(-1,3),0)
    dbg=np.sqrt(((c-bg)**2).sum(2)); dsk=np.sqrt(((c-skin)**2).sum(2))
    grey=(s<0.12)&(v>0.6)  # the vest
    m=(dbg>35)&(dsk>42)&~grey
    m&=~((h<19)&(v<0.6))   # the face's reddish outlines and lips
    # keep eyes, brows out: drop dark low-saturation blobs near the eyes
    m=ndimage.binary_closing(m,iterations=2)&(dbg>20)&~grey
    m=ndimage.binary_opening(m,iterations=1)
    return m
def keep_big(m, smallest):
    lab,n=ndimage.label(m)
    if not n: return m
    sz=ndimage.sum(m,lab,range(1,n+1)); return np.isin(lab,[q+1 for q,z in enumerate(sz) if z>smallest])
def run(name):
    f,kind,s1=SHEETS[name]; a=load(f'/mnt/user-data/uploads/{f}-image.jpg'); cr=crops(a,s1); es=fixed_eyes(cr)
    os.makedirs('out',exist_ok=True)
    # Reference: the cells lined up on the first cell's eyes, then the median (the bare head).
    ref_e=es[0]; ch,cw=cr[0][0].shape[:2]
    if kind=='diff':
        stack=np.stack([warp(c,e,ref_e,(cw,ch)) for (c,_),e in zip(cr,es)]); ref=np.median(stack,0)
        # Refine each cell onto the bare head (eyes can be off by a few pixels), twice.
        for _ in range(2):
            rg=cv2.cvtColor(ref.astype(np.uint8),cv2.COLOR_RGB2GRAY).astype(np.float32)
            for k in range(len(stack)):
                cg=cv2.cvtColor(stack[k].astype(np.uint8),cv2.COLOR_RGB2GRAY).astype(np.float32)
                M=np.eye(2,3,dtype=np.float32)
                try:
                    _,M=cv2.findTransformECC(rg,cg,M,cv2.MOTION_AFFINE,(cv2.TERM_CRITERIA_EPS|cv2.TERM_CRITERIA_COUNT,100,1e-5),None,5)
                    stack[k]=cv2.warpAffine(stack[k],M,(cw,ch),flags=cv2.INTER_LINEAR+cv2.WARP_INVERSE_MAP,borderMode=cv2.BORDER_REPLICATE)
                except cv2.error: pass
            ref=np.median(stack,0)
            if name!='marks' and os.path.exists('bare.npy'):
                # A beard covers the chin in most cells, so the median there is beard: use the
                # bare head from the marks sheet instead, fitted onto this sheet's heads.
                bare=np.load('bare.npy'); bare=warp(bare,np.load('bare-eyes.npy'),ref_e,(cw,ch))
                M=np.eye(2,3,dtype=np.float32)
                bg_=cv2.cvtColor(bare.astype(np.uint8),cv2.COLOR_RGB2GRAY).astype(np.float32)
                try:
                    _,M=cv2.findTransformECC(rg,bg_,M,cv2.MOTION_AFFINE,(cv2.TERM_CRITERIA_EPS|cv2.TERM_CRITERIA_COUNT,200,1e-6),None,5)
                    bare=cv2.warpAffine(bare,M,(cw,ch),flags=cv2.INTER_LINEAR+cv2.WARP_INVERSE_MAP,borderMode=cv2.BORDER_REPLICATE)
                except cv2.error: pass
                ref=bare
        if name=='marks': np.save('bare.npy',ref); np.save('bare-eyes.npy',ref_e)
    res=[]
    for k,((c,_),e) in enumerate(zip(cr,es)):
        if kind=='hair':
            m=hair_mask(c,e); m=keep_big(m,1200); rgb=c; ee=e
        else:
            rgb=stack[k]; ee=ref_e
            # Distance to the nearest matching colour of the bare head within 3 pixels, so a
            # line a pixel or two out of place is not taken for something new.
            d=np.full(rgb.shape[:2],1e9,np.float32)
            for dy in range(-3,4):
                for dx in range(-3,4):
                    d=np.minimum(d,np.sqrt(((rgb-np.roll(ref,(dy,dx),(0,1)))**2).sum(2)))
            d[:16]=0; d[-26:]=0; d[:,:16]=d[:,-16:]=0
            _,cs,cv=hsv(rgb)
            refbg=np.sqrt(((ref-np.array([248,244,233]))**2).sum(2))<20
            d[refbg&(cs<0.08)&(cv>0.65)&(cv<0.9)]=0   # vest where the bare head's crop ran out
            m=(d>30); m=ndimage.binary_opening(m,iterations=1); m=ndimage.binary_closing(m,iterations={'beard1':10,'beard2':6}.get(name,3))
            m=ndimage.binary_fill_holes(m)&(np.sqrt(((rgb-np.array([248,244,233]))**2).sum(2))>18) | (ndimage.binary_fill_holes(m)&(d>12))
            m=keep_big(m,120)
        full=ndimage.binary_fill_holes(ndimage.binary_closing(m,iterations=6))
        back=cv2.inpaint(rgb.astype(np.uint8),((full&~m)*255).astype(np.uint8),9,cv2.INPAINT_TELEA)
        front=np.dstack([rgb,m*255.]).astype(np.float32); behind=np.dstack([back,full*255.]).astype(np.float32)
        F=warp(front,ee,be,(W,H)); Bk=warp(behind,ee,be,(W,H))
        Image.fromarray(F.clip(0,255).astype(np.uint8)).filter(ImageFilter.SMOOTH).save(f'out/{name}-{k+1}.png')
        if kind=='hair': Image.fromarray(Bk.clip(0,255).astype(np.uint8)).save(f'out/{name}-{k+1}-behind.png')
    return len(cr)
if __name__=='__main__':
    for n in sys.argv[1:]: print(n, run(n))
