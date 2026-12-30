"""Hair sheets, fitted: each cell drawn back onto the bare head (in the bare head's own space), the hair
taken as what differs from both the bare head and the sheet's own face, then placed on the base."""
import numpy as np, cv2, sys, os
from PIL import Image
from scipy import ndimage
g = {'__name__': 'lib'}
exec(open('/tmp/sheet/sheets2.py').read(), g)
h = {'__name__': 'lib'}
exec(open('/tmp/sheet/headfit.py').read(), h)
BARE = g['BARE'].astype(np.float32) if False else np.load('/tmp/sheet/bare.npy').astype(np.float32)
mx = np.load('/tmp/sheet/mapx2.npy'); my = np.load('/tmp/sheet/mapy2.npy')
be = h['be']; BE = h['BE']
sc = np.linalg.norm(BE[1]-BE[0]) / np.linalg.norm(be[1]-be[0]); m = (be[0]+be[1])/2; t = (BE[0]+BE[1])/2
BX = ((mx - t[0]) / sc + m[0]).astype(np.float32); BY = ((my - t[1]) / sc + m[1]).astype(np.float32)
BG = np.array([248, 244, 233.])
# The bare head without its dark outlines: hair as dark as an outline must never count as 'the head'.
BARE_LIGHT = np.where((BARE.max(2) < 150)[..., None], -1000, BARE).astype(np.float32)
FM2 = g['FM2'] > 0
def near(a, b, r=2):
    d = np.full(a.shape[:2], 1e9, np.float32)
    for dy in range(-r, r+1):
        for dx in range(-r, r+1):
            d = np.minimum(d, np.sqrt(((a - np.roll(b, (dy, dx), (0, 1)))**2).sum(2)))
    return d
def run(name, f, s1):
    a = g['load'](f'/mnt/user-data/uploads/{f}-image.jpg'); cr = g['crops'](a, s1)
    Ms = [g['fit'](c) for c, _ in cr]
    def sane(M, c):
        a, b, _ = M[0]; cc, d, _ = M[1]; s1 = np.hypot(a, cc); s2 = np.hypot(b, d); ref = c.shape[1] / 400
        return 0.6 * ref < s1 < 1.4 * ref and 0.6 * ref < s2 < 1.4 * ref and abs(s1 - s2) / s1 < 0.12 and abs(cc) / s1 < 0.15
    ok = [sane(M, c) for M, (c, _) in zip(Ms, cr)]
    print([round(float(np.hypot(M[0][0], M[1][0])), 2) for M in Ms])
    good = np.mean([M for M, o in zip(Ms, ok) if o], 0).astype(np.float32)
    cells = []
    for (c, _), M, o in zip(cr, Ms, ok):
        cells.append(cv2.warpAffine(c.astype(np.float32), M if o else good, (400, 400), flags=cv2.INTER_LINEAR + cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE))
    med = np.median(np.stack(cells), 0)
    skin = np.median(BARE[200:230, 190:250].reshape(-1, 3), 0)
    print(name, 'fits', sum(ok))
    for k, c in enumerate(cells):
        d_bare = near(c, BARE_LIGHT, 4); d_med = near(c, med, 3); d_bg = np.sqrt(((c - BG)**2).sum(2)); d_sk = np.sqrt(((c - skin)**2).sum(2))
        mx_, mn_ = c.max(2), c.min(2); grey = (mx_ - mn_) / (mx_ + 1e-6) < 0.16
        low = np.arange(400)[:, None] > 290   # below the chin: the vest's grey lines are not hair
        hair = (d_bare > 30) & (d_bg > 18) & (d_sk > 28) & ~(FM2 & (d_med < 34)) & ~(low & grey)
        hair = ndimage.binary_opening(hair, iterations=1)
        # Below the chin, only real masses of hair: the thin outlines there are the sheet's neck and vest.
        lowp = hair & low
        thick = ndimage.binary_opening(lowp, iterations=3)
        thick = ndimage.binary_dilation(thick, iterations=4) & lowp
        hair = (hair & ~low) | thick
        # The jaw and neck outlines the sheet shares (a little apart from the bare head's): thin, and
        # the same in every cell.
        jaw = (np.arange(400)[:, None] > 235) & (d_med < 40)
        thin = hair & ~ndimage.binary_dilation(ndimage.binary_opening(hair, iterations=2), iterations=2)
        hair &= ~(jaw & thin)
        # Hair grows from the scalp or hangs outside the head: keep only pieces that reach there
        # (a mouth, an ear's lines or a fleck on the shoulder are left behind).
        core = (np.arange(400)[:, None] < 160) | (np.sqrt(((BARE - BG) ** 2).sum(2)) < 20)
        lab, n = ndimage.label(ndimage.binary_dilation(hair, iterations=1))
        if n:
            touch = ndimage.sum(hair & core, lab, range(1, n+1))
            hair &= np.isin(lab, [i+1 for i, z in enumerate(touch) if z >= 30])
        hair = ndimage.binary_closing(hair, iterations=2) & (d_bg > 12)
        lab, n = ndimage.label(hair)
        if n:
            sz = ndimage.sum(hair, lab, range(1, n+1)); hair = np.isin(lab, [i+1 for i, z in enumerate(sz) if z > 120])
        soft = cv2.GaussianBlur(hair.astype(np.float32), (0, 0), 0.8)
        rgba = np.dstack([c * soft[..., None], soft * 255]).astype(np.float32)
        out = cv2.remap(rgba, BX, BY, cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=0)
        al = out[..., 3:]; out[..., :3] = np.where(al > 0, out[..., :3] * 255 / np.maximum(al, 1e-3), 0)
        Image.fromarray(out.clip(0, 255).astype(np.uint8)).save(f'/tmp/sheet/out2/{name}-{k+1}.png')
run('hair1', '3442c204', True); run('hair2', '8a7a23da', False)
