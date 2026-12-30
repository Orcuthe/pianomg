exec(open('/tmp/sheet/grid.py').read())
import os
B=load('/tmp/hero/raw/base.png'); H,W=B.shape[:2]
BG=np.array([248,244,233.])
def figbox(img,bgc):
    m=np.sqrt(((img-bgc)**2).sum(2))>40; ys,xs=np.where(m); return ys.min(),ys.max(),xs.min(),xs.max()
def run(f,name):
    a=load(f'/mnt/user-data/uploads/{f}-image.jpg'); cs=[a[y0:y1,x0:x1] for (x0,x1),(y0,y1) in cells(a)]
    ch,cw=cs[0].shape[:2]
    stack=np.stack([c.astype(np.float32) for c in cs])
    med=np.median(stack,0)
    # refine each cell onto the median, then median again
    mg=cv2.cvtColor(med.astype(np.uint8),cv2.COLOR_RGB2GRAY).astype(np.float32)
    for k in range(len(stack)):
        cg=cv2.cvtColor(stack[k].astype(np.uint8),cv2.COLOR_RGB2GRAY).astype(np.float32); M=np.eye(2,3,dtype=np.float32)
        try:
            _,M=cv2.findTransformECC(mg,cg,M,cv2.MOTION_TRANSLATION,(3,100,1e-5),None,3)
            stack[k]=cv2.warpAffine(stack[k],M,(cw,ch),flags=cv2.INTER_LINEAR+cv2.WARP_INVERSE_MAP,borderMode=cv2.BORDER_REPLICATE)
        except cv2.error: pass
    med=np.median(stack,0)
    # median figure -> base: by figure height (head top to feet), then ECC
    bgc=np.median(med[:10].reshape(-1,3),0)
    t0,b0,l0,r0=figbox(med,bgc); t1,b1,l1,r1=figbox(B,np.median(B[:10].reshape(-1,3),0))
    s=(b1-t1)/(b0-t0)
    S=np.float32([[s,0,(l1+r1)/2-s*(l0+r0)/2],[0,s,t1-s*t0]])
    small=cv2.resize(B.astype(np.float32),(int(W/s),int(H/s)),interpolation=cv2.INTER_AREA)
    # ECC in base-at-cell-scale coords: template = med, input = small base
    Ssmall=S.copy(); Ssmall/=1  # map med -> base; to small: divide by s
    T=np.float32([[1,0,S[0,2]/s],[0,1,S[1,2]/s]])
    tg=cv2.cvtColor(med.astype(np.uint8),cv2.COLOR_RGB2GRAY).astype(np.float32); ig=cv2.cvtColor(small.astype(np.uint8),cv2.COLOR_RGB2GRAY).astype(np.float32)
    try: _,T=cv2.findTransformECC(tg,ig,T,cv2.MOTION_AFFINE,(3,300,1e-6),None,5)
    except cv2.error as e: print('ecc fail',e)
    A=np.vstack([np.diag([s,s,1])[:2],[0,0,1]])@np.vstack([T,[0,0,1]]); A=A[:2].astype(np.float32)
    os.makedirs('out',exist_ok=True)
    for k in range(len(stack)):
        c=stack[k]; d=np.full((ch,cw),1e9,np.float32)
        for dy in range(-2,3):
            for dx in range(-2,3): d=np.minimum(d,np.sqrt(((c-np.roll(med,(dy,dx),(0,1)))**2).sum(2)))
        d[:8]=d[-8:]=0; d[:,:8]=d[:,-8:]=0
        m=d>32; m=ndimage.binary_opening(m,iterations=1); m=ndimage.binary_closing(m,iterations=3); m=ndimage.binary_fill_holes(m)
        lab,n=ndimage.label(m)
        if n: sz=ndimage.sum(m,lab,range(1,n+1)); m=np.isin(lab,[q+1 for q,z in enumerate(sz) if z>60])
        im=cv2.warpAffine(np.dstack([c,m*255.]).astype(np.float32),A,(W,H),flags=cv2.INTER_CUBIC,borderMode=cv2.BORDER_CONSTANT,borderValue=(0,0,0,0))
        Image.fromarray(im.clip(0,255).astype(np.uint8)).save(f'out/{name}-{k+1}.png')
    print(name,'scale',round(s,2))
if __name__=='__main__':
    for a in sys.argv[1:]:
        f,n=a.split(':'); run(f,n)
