exec(open('/tmp/sheet/sheets.py').read().split("if __name__")[0])
BARE=np.load('bare.npy').astype(np.float32); BE=np.load('bare-eyes.npy'); bh,bw=BARE.shape[:2]
BG=np.array([248,244,233.])
# Face mask on the bare head: from just above the eyes to the chin, between the cheeks.
FM=np.zeros((bh,bw),np.uint8); cy=BE[:,0].mean(); cx=BE[:,1].mean(); de=BE[1,1]-BE[0,1]
FM[int(cy-0.35*de):int(cy+1.25*de), int(cx-0.95*de):int(cx+0.95*de)]=255
FM2=np.zeros((bh,bw),np.uint8); FM2[int(cy-0.18*de):int(cy+1.25*de), int(cx-0.8*de):int(cx+0.8*de)]=255
def sim(src,dst):
    """Similarity (scale+shift) taking eye pair src onto dst, as a 2x3 matrix on (x,y)."""
    sc=np.linalg.norm(dst[1]-dst[0])/np.linalg.norm(src[1]-src[0]); m=(src[0]+src[1])/2; t=(dst[0]+dst[1])/2
    return np.float32([[sc,0,t[1]-sc*m[1]],[0,sc,t[0]-sc*m[0]]])
def fit(c):
    """Affine taking bare-head coords to cell coords."""
    ch,cw=c.shape[:2]; s=cw/bw
    M=np.float32([[s,0,0],[0,s,(ch-bh*s)/2]])
    tg=cv2.cvtColor(BARE.astype(np.uint8),cv2.COLOR_RGB2GRAY).astype(np.float32)
    cg=cv2.cvtColor(c.astype(np.uint8),cv2.COLOR_RGB2GRAY).astype(np.float32)
    tg=cv2.GaussianBlur(tg,(0,0),2); cg=cv2.GaussianBlur(cg,(0,0),2)
    for it,mode in ((200,cv2.MOTION_TRANSLATION),(300,cv2.MOTION_AFFINE)):
        W0=M.copy()
        try: _,M=cv2.findTransformECC(tg,cg,M,mode,(cv2.TERM_CRITERIA_EPS|cv2.TERM_CRITERIA_COUNT,it,1e-6),FM,5)
        except cv2.error: M=W0
    return M
def sane(M, c):
    a,b,_=M[0]; cc,d,_=M[1]
    s1=np.hypot(a,cc); s2=np.hypot(b,d); ref=c.shape[1]/bw
    return 0.75*ref<s1<1.35*ref and 0.75*ref<s2<1.35*ref and abs(a*b+cc*d)/(s1*s2)<0.12 and abs(cc)/s1<0.15
def run2(name, closing=3, behind=False, smallest=120):
    f,kind,s1=SHEETS[name]; a=load(f'/mnt/user-data/uploads/{f}-image.jpg'); cr=crops(a,s1)
    Ms=[fit(c) for c,_ in cr]; ok=[sane(M,c) for M,(c,_) in zip(Ms,cr)]
    good=np.mean([M for M,o in zip(Ms,ok) if o],0).astype(np.float32)
    print(name,'fits',sum(ok),'/',len(ok))
    for k,(c,_) in enumerate(cr):
        ch,cw=c.shape[:2]; M=Ms[k] if ok[k] else good
        ref=cv2.warpAffine(BARE,M,(cw,ch),flags=cv2.INTER_LINEAR,borderMode=cv2.BORDER_CONSTANT,borderValue=tuple(BG))
        d=np.full((ch,cw),1e9,np.float32)
        for dy in range(-3,4):
            for dx in range(-3,4):
                d=np.minimum(d,np.sqrt(((c-np.roll(ref,(dy,dx),(0,1)))**2).sum(2)))
        d[:16]=0; d[-26:]=0; d[:,:16]=d[:,-16:]=0
        _,cs,cv_=hsv(c); refbg=np.sqrt(((ref-BG)**2).sum(2))<20
        d[refbg&(cs<0.08)&(cv_>0.65)&(cv_<0.9)]=0
        m=(d>30); m=ndimage.binary_opening(m,iterations=1); m=ndimage.binary_closing(m,iterations=closing)
        m=ndimage.binary_fill_holes(m)&((np.sqrt(((c-BG)**2).sum(2))>18)|(d>12))
        if kind=='hair':
            # The hair sheets' faces are drawn a little differently from the bare head, so for
            # hair keep only what is not skin, and nothing inside the face.
            h_,_,_=hsv(c); fm=cv2.warpAffine(FM2,M,(cw,ch))>0
            ey=cv2.transform(BE[:,::-1].reshape(-1,1,2).astype(np.float32),M).reshape(-1,2)
            y=int(ey[:,1].mean()); skin=np.median(c[y+25:y+45,int(ey[0,0]):int(ey[1,0])].reshape(-1,3),0)
            dsk=np.sqrt(((c-skin)**2).sum(2))
            m&=(dsk>30)&~((h_<12)&(cv_<0.6))&~fm&(np.sqrt(((c-BG)**2).sum(2))>28)
            m=ndimage.binary_opening(m,iterations=1); m=ndimage.binary_closing(m,iterations=2)
        if name.startswith(('hats','helmets')):
            # Keep the sheet's own face out of hoods and visors: drop skin, and inside the
            # face keep only what is clearly not face (metal, gold).
            h_,_,_=hsv(c); fm=cv2.warpAffine(FM2,M,(cw,ch))>0
            ey=cv2.transform(BE[:,::-1].reshape(-1,1,2).astype(np.float32),M).reshape(-1,2)
            y=int(ey[:,1].mean()); skin=np.median(c[y+25:y+45,int(ey[0,0]):int(ey[1,0])].reshape(-1,3),0)
            dsk=np.sqrt(((c-skin)**2).sum(2))
            feat=((cv_>0.85)&(cs<0.12))|((cv_<0.42)&(cs<0.35))|((h_<14)&(cv_<0.7))
            m&=(dsk>34)&~(fm&((dsk<70)|feat))
            m=ndimage.binary_opening(m,iterations=2); m=ndimage.binary_closing(m,iterations=2)
        m=keep_big(m,smallest)
        # cell -> bare -> base
        Mi=cv2.invertAffineTransform(M); S=sim(BE,be)
        T=np.vstack([S,[0,0,1]])@np.vstack([Mi,[0,0,1]]); T=T[:2].astype(np.float32)
        def put(rgb,mask,path):
            im=cv2.warpAffine(np.dstack([rgb,mask*255.]).astype(np.float32),T,(W,H),flags=cv2.INTER_LANCZOS4,borderMode=cv2.BORDER_CONSTANT,borderValue=(0,0,0,0))
            Image.fromarray(im.clip(0,255).astype(np.uint8)).filter(ImageFilter.SMOOTH).save(path)
        put(c,m,f'out/{name}-{k+1}.png')
        if behind:
            full=ndimage.binary_fill_holes(ndimage.binary_closing(m,iterations=6))
            back=cv2.inpaint(c.astype(np.uint8),((full&~m)*255).astype(np.uint8),9,cv2.INPAINT_TELEA)
            put(back.astype(float),full,f'out/{name}-{k+1}-behind.png')
    return len(cr)
if __name__=='__main__':
    for n in sys.argv[1:]:
        print(n, run2(n, closing={'beard1':10,'beard2':6,'hair1':4,'hair2':4,'hats1':6,'hats2':6,'hats3':6,'helmets':6}.get(n,3), behind=(n=='hair1'), smallest=1200 if n.startswith('hair') else 120))
