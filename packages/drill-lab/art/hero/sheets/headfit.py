import numpy as np, cv2
from skimage.transform import ThinPlateSplineTransform, AffineTransform
# Landmarks: the sheets' bare head (400px cell coords, x,y) and the base body (full picture coords).
BARE = np.array([[200,33],[179,186],[264,194],[232,234],[226,266],[219,318],[82,195],[318,190],[122,245],[300,245],[110,110],[290,110]],float)
BASE = np.array([[830,250],[800,470],[930,470],[875,540],[865,582],[865,652],[662,480],[994,485],[730,570],[978,540],[700,340],[960,340]],float)
be = np.load('/tmp/sheet/bare-eyes.npy')[:, ::-1]   # (x,y)
BE = np.array([[792.6,469.8],[935.2,471.2]])
def sim(src, dst):
    sc = np.linalg.norm(dst[1]-dst[0]) / np.linalg.norm(src[1]-src[0]); m=(src[0]+src[1])/2; t=(dst[0]+dst[1])/2
    return lambda p: (p - m) * sc + t
S = sim(be, BE)
placed = S(BARE)          # where the old fitting put each landmark
# Anchor far points so the warp settles to nothing away from the head.
aff = AffineTransform(); aff.estimate(placed, BASE)
ring = np.array([[x,y] for x in (300,600,900,1200,1400) for y in (0,1000,1300)] + [[300,300],[300,700],[1400,300],[1400,700]],float)
src = np.vstack([BASE, ring]); dst = np.vstack([placed, ring])
tps = ThinPlateSplineTransform(); tps.estimate(src, dst)   # base -> where to read in the old layer
def maps(W=1664, H=2496, box=(450, 0, 1250, 1100)):
    x0,y0,x1,y1 = box
    ys, xs = np.mgrid[y0:y1, x0:x1]
    p = tps(np.c_[xs.ravel(), ys.ravel()].astype(float))
    mx = np.tile(np.arange(W, dtype=np.float32), (H,1)); my = np.tile(np.arange(H, dtype=np.float32)[:,None], (1,W))
    mx[y0:y1, x0:x1] = p[:,0].reshape(y1-y0, x1-x0); my[y0:y1, x0:x1] = p[:,1].reshape(y1-y0, x1-x0)
    return mx, my
