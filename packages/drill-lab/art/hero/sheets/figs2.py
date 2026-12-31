exec(open('/tmp/sheet/grid.py').read())
import os
B=load('/tmp/hero/raw/base.png'); H,W=B.shape[:2]
def gridcells(a,cols,rows):
    h,w=a.shape[:2]; cw=w/cols; ch=h/rows
    return [a[int(r*ch)+10:int((r+1)*ch)-10, int(c*cw)+10:int((c+1)*cw)-10] for r in range(rows) for c in range(cols)]
def figbox(img):
    bgc=np.median(img[:10].reshape(-1,3),0); m=np.sqrt(((img-bgc)**2).sum(2))>40
    m=keep_big(m,500) if 'keep_big' in globals() else m
    ys,xs=np.where(m); return ys.min(),ys.max(),xs.min(),xs.max()
def keep_big(m, smallest):
    lab,n=ndimage.label(m)
    if not n: return m
    sz=ndimage.sum(m,lab,range(1,n+1)); return np.isin(lab,[q+1 for q,z in enumerate(sz) if z>smallest])
def ecc(t,i,M,mode,mask=None):
    tg=cv2.cvtColor(t.astype(np.uint8),cv2.COLOR_RGB2GRAY).astype(np.float32); ig=cv2.cvtColor(i.astype(np.uint8),cv2.COLOR_RGB2GRAY).astype(np.float32)
    try: _,M=cv2.findTransformECC(tg,ig,M,mode,(3,300,1e-6),mask,5)
    except cv2.error as e: print('ecc fail')
    return M
def run(f,name,cols,rows):
    a=load(f'/mnt/user-data/uploads/{f}-image.jpg'); cs=gridcells(a,cols,rows)
    ch,cw=cs[0].shape[:2]; ref=cs[0].astype(np.float32)
    # ref figure -> base: figure height, then ECC (affine)
    t0,b0,l0,r0=figbox(ref); t1,b1,l1,r1=figbox(B)
    s=(b1-t1)/(b0-t0)
    T=np.float32([[1,0,((l1+r1)/2)/s-(l0+r0)/2],[0,1,t1/s-t0]])
    small=cv2.resize(B.astype(np.float32),(int(round(W/s)),int(round(H/s))),interpolation=cv2.INTER_AREA)
    T=ecc(ref,small,T,cv2.MOTION_AFFINE)
    A=(np.diag([s,s,1])@np.vstack([T,[0,0,1]]))[:2].astype(np.float32)
    skin=np.median(ref[int(t0+0.12*(b0-t0)):int(t0+0.14*(b0-t0)), int((l0+r0)/2)-8:int((l0+r0)/2)+8].reshape(-1,3),0)
    os.makedirs('out',exist_ok=True)
    for k,c in enumerate(cs[1:]):
        c=c.astype(np.float32)
        M=ecc(ref,c,np.eye(2,3,dtype=np.float32),cv2.MOTION_TRANSLATION)
        c=cv2.warpAffine(c,M,(cw,ch),flags=cv2.INTER_LINEAR+cv2.WARP_INVERSE_MAP,borderMode=cv2.BORDER_REPLICATE)
        d=np.full((ch,cw),1e9,np.float32)
        for dy in range(-2,3):
            for dx in range(-2,3): d=np.minimum(d,np.sqrt(((c-np.roll(ref,(dy,dx),(0,1)))**2).sum(2)))
        d[:12]=d[-12:]=0; d[:,:12]=d[:,-12:]=0
        m=d>30; m=ndimage.binary_opening(m,iterations=1); m=ndimage.binary_closing(m,iterations=4); m=ndimage.binary_fill_holes(m)
        m=keep_big(m,300)
        dsk=np.sqrt(((c-skin)**2).sum(2)); sk=m&(dsk<55)
        for suffix,mm in (('',m),('-skin',sk)):
            im=cv2.warpAffine(np.dstack([c,mm*255.]).astype(np.float32),A,(W,H),flags=cv2.INTER_CUBIC,borderMode=cv2.BORDER_CONSTANT,borderValue=(0,0,0,0))
            Image.fromarray(im.clip(0,255).astype(np.uint8)).save(f'out/{name}-{k+1}{suffix}.png')
    print(name,'scale %.2f'%s, 'skin',skin.round())
if __name__=='__main__': run(sys.argv[1],sys.argv[2],int(sys.argv[3]),int(sys.argv[4]))
