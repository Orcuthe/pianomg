"""Faces: a head sheet whose first cell is the bare head (sheets/hairs3.py fits the cells and places
them); the face inside the head's outline is cut, and its irises apart. MODE=face."""
import numpy as np, cv2, sys
from PIL import Image, ImageOps
from scipy import ndimage
g = {'__name__': 'lib'}; exec(open('/tmp/sheet/grid.py').read(), g)
B = np.asarray(Image.open('/tmp/hero/raw/base.png').convert('RGB')).astype(np.float32); H, W = B.shape[:2]
BG = np.array([248, 244, 233.])
def gray(a): return cv2.GaussianBlur(cv2.cvtColor(a.clip(0,255).astype(np.uint8), cv2.COLOR_RGB2GRAY).astype(np.float32), (0,0), 1.5)
def ecc(t, i, M, mode, it=300):
    try: _, M = cv2.findTransformECC(gray(t), gray(i), M, mode, (3, it, 1e-6), None, 5)
    except cv2.error: print('ecc failed')
    return M
def near(a, b, r=3):
    d = np.full(a.shape[:2], 1e9, np.float32)
    for dy in range(-r, r+1):
        for dx in range(-r, r+1): d = np.minimum(d, np.sqrt(((a - np.roll(b, (dy, dx), (0, 1)))**2).sum(2)))
    return d
import os
MODE = os.environ.get('MODE', 'hair')
KEEP = {('hair7', 2)}
def keep_colour(name, k): return (name, k) in KEEP or os.environ.get('KEEPALL') == '1'
def run(path, name, cols, rows):
    a = np.asarray(ImageOps.exif_transpose(Image.open(path)).convert('RGB')).astype(np.float32)
    h, w = a.shape[:2]; cw, ch = w/cols, h/rows
    cells = [a[int(r*ch)+6:int((r+1)*ch)-6, int(c*cw)+6:int((c+1)*cw)-6] for r in range(rows) for c in range(cols)]
    # Framed sheets: blank each cell's box lines and anything outside them.
    def unframe(x):
        x = x.copy(); line = np.abs(x - np.array([214, 200, 186.])).sum(2) < 24
        for ax in (0, 1):
            frac = line.mean(1 - ax); idx = np.where(frac > 0.6)[0]
            for i in idx:
                lo, hi = max(i - 3, 0), i + 4
                if ax == 0: x[lo:hi] = BG
                else: x[:, lo:hi] = BG
            n = x.shape[ax]
            first = [i for i in idx if i < n * 0.2]; last = [i for i in idx if i > n * 0.8]
            if first:
                if ax == 0: x[:max(first) + 4] = BG
                else: x[:, :max(first) + 4] = BG
            if last:
                if ax == 0: x[min(last) - 3:] = BG
                else: x[:, min(last) - 3:] = BG
        return x
    cells = [unframe(x) for x in cells]
    S = min(x.shape[0] for x in cells), min(x.shape[1] for x in cells)
    cells = [x[:S[0], :S[1]] for x in cells]
    ref = cells[0]
    # Fit every cell onto the bare first cell: the face (below the hairline) guides it.
    mask = np.zeros(S, np.uint8)
    if MODE == 'hat': mask[int(.50*S[0]):int(.76*S[0]), int(.36*S[1]):int(.64*S[1])] = 255   # nose, mouth, chin
    elif MODE == 'beard': mask[int(.06*S[0]):int(.40*S[0]), int(.22*S[1]):int(.78*S[1])] = 255   # the scalp and brows: the lower face is beard
    elif MODE == 'face':
        # The scalp and the ears: the face itself changes.
        mask[int(.05*S[0]):int(.30*S[0]), int(.2*S[1]):int(.8*S[1])] = 255
        mask[int(.34*S[0]):int(.58*S[0]), int(.08*S[1]):int(.26*S[1])] = 255
        mask[int(.34*S[0]):int(.58*S[0]), int(.74*S[1]):int(.92*S[1])] = 255
    else: mask[int(.42*S[0]):int(.75*S[0]), int(.3*S[1]):int(.7*S[1])] = 255
    fitted = [ref]
    reE = g['eyes'](ref, (int(.25*S[1]), int(.35*S[0]), int(.75*S[1]), int(.65*S[0])))[:, ::-1]
    fm = mask > 0
    for c in cells[1:]:
        inits = [np.eye(2, 3, dtype=np.float32)]
        try:
            ce = g['eyes'](c, (int(.25*S[1]), int(.35*S[0]), int(.75*S[1]), int(.65*S[0])))[:, ::-1]
            s_ = np.linalg.norm(ce[1]-ce[0]) / np.linalg.norm(reE[1]-reE[0]); mr = (reE[0]+reE[1])/2; mc = (ce[0]+ce[1])/2
            if 0.7 < s_ < 1.4: inits.append(np.float32([[s_, 0, mc[0]-s_*mr[0]], [0, s_, mc[1]-s_*mr[1]]]))
        except Exception: pass
        best = None
        def sane(M):
            s1 = np.hypot(M[0,0], M[1,0]); s2 = np.hypot(M[0,1], M[1,1])
            return 0.85 < s1 < 1.18 and 0.85 < s2 < 1.18 and abs(M[1,0]) / s1 < 0.06 and abs(M[0,1]) / s2 < 0.06
        for M in inits:
            cand = []
            try: _, Mt = cv2.findTransformECC(gray(ref), gray(c), M.copy(), cv2.MOTION_TRANSLATION, (3, 300, 1e-6), mask, 5); cand.append(Mt)
            except cv2.error: cand.append(M)
            try:
                _, Ma = cv2.findTransformECC(gray(ref), gray(c), cand[0].copy(), cv2.MOTION_AFFINE, (3, 300, 1e-6), mask, 5)
                if sane(Ma): cand.append(Ma)
            except cv2.error: pass
            for Mc in cand:
                w_ = cv2.warpAffine(c, Mc, (S[1], S[0]), flags=cv2.INTER_LINEAR + cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE)
                err = np.abs(w_ - ref)[fm].mean()
                if best is None or err < best[0]: best = (err, Mc)
        print('cell err', round(float(best[0]), 1))
        M = best[1]
        fitted.append(cv2.warpAffine(c, M, (S[1], S[0]), flags=cv2.INTER_LINEAR + cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE))
    # The bare cell onto the body: eyes first, then the face's shape (smooth flow).
    # The bare cell onto the body by the head itself (the scalp's top, width and middle), not the eyes:
    # the AI draws eyes further apart or closer than the body's, and hair belongs to the scalp.
    def headbox(img):
        bg = np.median(img[:10].reshape(-1, 3), 0)
        m = ndimage.binary_fill_holes(ndimage.binary_closing(np.sqrt(((img - bg)**2).sum(2)) > 30, iterations=3))
        top = np.where(m.any(1))[0].min()
        rows = [top + d for d in range(40, 200, 10)]
        mids = []; wid = []
        for r in rows:
            xs = np.where(m[r])[0]
            # the run of the head, nearest the middle
            lab, n = ndimage.label(m[r]); c0 = lab[int(np.median(xs))] if n else 0
            xs = np.where(lab == c0)[0] if c0 else xs
            mids.append((xs.min() + xs.max()) / 2); wid.append(xs.max() - xs.min())
        return top, np.array(mids), np.array(wid)
    bt, bm, bw = headbox(B)
    rt, rm, rw = headbox(ref)
    # Match the scalp's outline over its top part: width row by row (scale), top line and middle.
    sc = float(np.median(bw[:8] / np.maximum(rw[:8], 1)))
    A = np.float32([[sc, 0, np.median(bm[:8]) - sc * np.median(rm[:8])], [0, sc, bt - sc * rt]])
    mx = np.tile(np.arange(W, dtype=np.float32), (H, 1)); my = np.tile(np.arange(H, dtype=np.float32)[:, None], (1, W))
    # Write the bare cell, as placed, for checking; and each piece.
    Ai = cv2.invertAffineTransform(A)
    cx = Ai[0, 0]*mx + Ai[0, 1]*my + Ai[0, 2]; cy = Ai[1, 0]*mx + Ai[1, 1]*my + Ai[1, 2]
    cx = cx.astype(np.float32); cy = cy.astype(np.float32)
    put = lambda rgba: cv2.remap(rgba, cx, cy, cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=0)
    np.save(f'/tmp/sheet/{name}-maps.npy', np.stack([cx, cy]))
    Image.fromarray(put(np.dstack([ref, np.full(S, 255, np.float32)])).clip(0, 255).astype(np.uint8)).save(f'/tmp/sheet/out2/{name}-bare.png')
    skin = np.median(ref[int(.6*S[0]):int(.65*S[0]), int(.4*S[1]):int(.6*S[1])].reshape(-1, 3), 0)

    # The face: an oval round the features, from above the brows to the chin, inside the head's
    # outline (the body's own outline and ears stay); its eyes' irises separately, for eye colour.
    sil = ndimage.binary_fill_holes(np.sqrt(((ref - BG) ** 2).sum(2)) > 25)
    de = np.linalg.norm(reE[1] - reE[0]); cxy = (reE[0] + reE[1]) / 2
    yy, xx = np.mgrid[0:S[0], 0:S[1]].astype(np.float32)
    cyo = cxy[1] + 0.55 * de
    oval = ((xx - cxy[0]) / (1.02 * de)) ** 2 + ((yy - cyo) / (1.45 * de)) ** 2 < 1
    for k, c in enumerate(fitted[1:], 1):
        silc = ndimage.binary_fill_holes(np.sqrt(((c - BG) ** 2).sum(2)) > 25)
        m = oval & ndimage.binary_erosion(sil & silc, iterations=9)
        al = cv2.GaussianBlur(m.astype(np.float32), (0, 0), 3.0) * m
        out = put(np.dstack([c * al[..., None], al * 255]).astype(np.float32))
        A_ = out[..., 3:]; out[..., :3] = np.where(A_ > 0, out[..., :3] * 255 / np.maximum(A_, 1e-3), 0)
        Image.fromarray(out.clip(0, 255).astype(np.uint8)).save(f'/tmp/sheet/out2/{name}-{k}.png')
        # Irises: grey, mid to dark, round each eye.
        try: ce = g['eyes'](c, (int(.25*S[1]), int(.35*S[0]), int(.75*S[1]), int(.65*S[0])))[:, ::-1]
        except Exception: ce = reE
        mxc, mnc = c.max(2), c.min(2); sat = (mxc - mnc) / (mxc + 1e-6); v = mxc / 255
        iris = np.zeros(S, bool)
        for ex, ey in ce:
            iris |= ((xx - ex) ** 2 + (yy - ey) ** 2 < (0.2 * de) ** 2) & (sat < 0.3) & (v > 0.12) & (v < 0.62)
        iris = ndimage.binary_opening(iris, iterations=1) & m
        ia = cv2.GaussianBlur(iris.astype(np.float32), (0, 0), 0.8) * m
        outi = put(np.dstack([c * ia[..., None], ia * 255]).astype(np.float32))
        A_ = outi[..., 3:]; outi[..., :3] = np.where(A_ > 0, outi[..., :3] * 255 / np.maximum(A_, 1e-3), 0)
        Image.fromarray(outi.clip(0, 255).astype(np.uint8)).save(f'/tmp/sheet/out2/{name}-{k}-iris.png')
        # Everything but the whites (eyes, teeth) and irises takes the hero's skin tone: shading,
        # lips, brows and the line work darken with it, as the body's own face does.
        white = (sat < 0.14) & (v > 0.72)
        sk = m & ~white & ~iris
        sa = cv2.GaussianBlur(sk.astype(np.float32), (0, 0), 0.8) * al
        outs = put(np.dstack([c * sa[..., None], sa * 255]).astype(np.float32))
        A_ = outs[..., 3:]; outs[..., :3] = np.where(A_ > 0, outs[..., :3] * 255 / np.maximum(A_, 1e-3), 0)
        Image.fromarray(outs.clip(0, 255).astype(np.uint8)).save(f'/tmp/sheet/out2/{name}-{k}-skin.png')

run(sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]))
