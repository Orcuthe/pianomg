"""A head sheet whose first cell is the bare head: every cell is fitted onto the first, the piece is
what differs from it, and the first cell is fitted onto the body's head (eyes, then the head's shape)."""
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
    for k, c in enumerate(fitted[1:], 1):
        top = (np.arange(S[0]) < 0.36 * S[0])[:, None]
        ref_light = np.where(((ref.max(2) < 170) & top)[..., None], -1000, ref).astype(np.float32)
        d = near(c, ref_light); d_bg = np.sqrt(((c-BG)**2).sum(2)); d_sk = np.sqrt(((c-skin)**2).sum(2))
        mxc, mnc = c.max(2), c.min(2); sat = (mxc - mnc) / (mxc + 1e-6)
        hue = 60 * (c[..., 1] - c[..., 2]) / (mxc - mnc + 1e-6)
        skinlike = (c[..., 0] >= mxc) & (mxc > 175) & (sat > 0.15) & (sat < 0.5) & (hue > 8) & (hue < 34)
        pale = (sat < 0.12) & (mxc > 200) & (np.sqrt(((c - BG) ** 2).sum(2)) < 30)
        brow = (np.arange(S[0]) < 0.40 * S[0])[:, None]
        skinlike &= ~brow
        hair = (d > 28) & (d_bg > 16) & ~(skinlike & (d < 40)) & ~pale
        hair = ndimage.binary_opening(hair, iterations=1); hair = ndimage.binary_closing(hair, iterations=3) & (d_bg > 10) & ~pale & ~(skinlike & (d < 40))
        # Gaps inside the hair over the scalp (a shine the colour of skin): close them.
        onhead = np.sqrt(((ref - BG) ** 2).sum(2)) > 25
        hair |= ndimage.binary_closing(hair, iterations=8) & onhead & ~(skinlike & (d < 25))
        holes = ndimage.binary_fill_holes(hair) & ~hair
        lab, n = ndimage.label(holes)
        if n:
            sz = ndimage.sum(holes, lab, range(1, n+1)); hair |= np.isin(lab, [i+1 for i, z in enumerate(sz) if z < 150]) & ~pale & (d_bg > 12)
        lab, n = ndimage.label(hair)
        if n:
            sz = ndimage.sum(hair, lab, range(1, n+1)); hair = np.isin(lab, [i+1 for i, z in enumerate(sz) if z > 0.03 * sz.max()])
        # Over the face itself: no skin-coloured bits and no thin lines (the face drawn a touch
        # differently in that cell); a fringe is solid, so it stays.
        face = np.zeros(S, bool); face[int(.40*S[0]):int(.80*S[0]), int(.26*S[1]):int(.74*S[1])] = True
        thick = ndimage.binary_dilation(ndimage.binary_opening(hair, iterations=3), iterations=3)
        onbody = np.sqrt(((ref - BG) ** 2).sum(2)) > 25
        lowerhead = (np.arange(S[0]) >= int(.40*S[0]))[:, None]
        hair &= ~(face & (skinlike | ~thick))
        hair &= ~(onbody & lowerhead & skinlike & (mxc > 160) & (d < 60))
        hair &= ~(onbody & lowerhead & ~thick)
        # Hair by its colour: the sheets draw it mid-brown, darker and more saturated than skin.
        # Brown body (core); the hair's own outlines and beads only next to it; nothing skin-pale.
        if not keep_colour(name, k):
            v = mxc / 255
            core = (sat > 0.33) & (v < 0.80) & (v > 0.12) & (hue > 5) & (hue < 50)
            core = ndimage.binary_opening(core, iterations=1)
            lab, n = ndimage.label(core)
            if n:
                sz = ndimage.sum(core, lab, range(1, n+1)); core = np.isin(lab, [i+1 for i, z in enumerate(sz) if z > 80])
            close_ = ndimage.binary_dilation(core, iterations=3)
            skinpale = (v > 0.78) & (sat > 0.12) & (sat < 0.48) & (hue > 8) & (hue < 36)
            hair &= (core | close_) & ~(skinpale & ~ndimage.binary_erosion(ndimage.binary_closing(core, iterations=2), iterations=1))
            # Small gaps inside the hair (its shine) are hair.
            holes = ndimage.binary_fill_holes(hair) & ~hair
            lab, n = ndimage.label(holes)
            if n:
                sz = ndimage.sum(holes, lab, range(1, n+1)); hair |= np.isin(lab, [i+1 for i, z in enumerate(sz) if z < 120]) & ~skinpale
        # The sheet's own face below the brows (its outline found in the bare cell): only real hair
        # (the brown body of a fringe or a strand) may lie over it.
        sil = np.sqrt(((ref - BG) ** 2).sum(2)) > 25
        sil = ndimage.binary_fill_holes(ndimage.binary_closing(sil, iterations=3))
        facezone = sil & (np.arange(S[0]) > 0.40 * S[0])[:, None] & (np.abs(np.arange(S[1]) - S[1] / 2) < 0.24 * S[1])[None, :]
        if not keep_colour(name, k):
            hair &= ~(facezone & ~ndimage.binary_opening(core, iterations=2))
            # ... and only hair that hangs from above (a fringe, a strand), joined by more than a line.
            thickh = ndimage.binary_opening(hair, iterations=3)
            lab, n = ndimage.label(thickh)
            if n:
                top = ndimage.sum(thickh & (np.arange(S[0]) < 0.40 * S[0])[:, None], lab, range(1, n+1))
                hung = ndimage.binary_dilation(np.isin(lab, [i+1 for i in range(n) if top[i] > 0]), iterations=3)
                hair &= ~(facezone & ~hung)
        chin = int(0.67 * S[0])
        below = (np.arange(S[0]) >= chin)[:, None]
        hair &= ~(below & ((sat < 0.18) | (d < 40)))
        lab, n = ndimage.label(hair)
        if n:
            up = ndimage.sum(hair & ~below, lab, range(1, n+1))
            hair &= np.isin(lab, [i+1 for i in range(n) if up[i] > 50])
        if not keep_colour(name, k):
            hair &= ~((c.min(2) > 195) & (sat < 0.2))
            # Pale, greyish pixels at the hair's edge are the sheet's backdrop or vest blended in.
            inner = ndimage.binary_erosion(hair, iterations=3)
            hair &= ~(~inner & (mxc > 160) & (sat < 0.3))
            # The sheet's jaw and neckline: thin lines near the bare head's own lines, low on the face,
            # and anything greyish below the chin (the vest).
            low = (np.arange(S[0]) > 0.55 * S[0])[:, None]
            lines = ndimage.binary_dilation((ref.max(2) < 150) & low, iterations=8)
            thick2 = ndimage.binary_dilation(ndimage.binary_opening(hair, iterations=4), iterations=2)
            hair &= ~(lines & ~thick2 & (d < 45))
            hair &= ~(low & (sat < 0.3) & (c.max(2) > 120))
            hair &= ~(low & (sat < 0.25) & ~ndimage.binary_dilation(core, iterations=1))   # near-white: the sheet's backdrop or vest at the edges
        # Close thin gaps across the hair (where it crossed the sheet's shoulders and neckline),
        # painting them from the hair around.
        gaps = ndimage.binary_closing(hair, iterations=5) & ~hair & ~ndimage.binary_dilation(face, iterations=6)
        lab, n = ndimage.label(gaps)
        if n:
            sz = ndimage.sum(gaps, lab, range(1, n+1)); gaps = np.isin(lab, [i+1 for i, z in enumerate(sz) if z < 400])
            if gaps.any():
                c = c.copy()
                fill = cv2.inpaint(c.clip(0, 255).astype(np.uint8), (gaps * 255).astype(np.uint8), 4, cv2.INPAINT_TELEA).astype(np.float32)
                c[gaps] = fill[gaps]; hair |= gaps; d = np.where(gaps, 255, d)
        if MODE != 'hair':
            # Beards and marks: what differs from the bare cell, on the face (the head lined up).
            # Not against the bare head's dark lines (its jaw, mouth): a dark beard over them matches them.
            refL = np.where((ref.max(2) < 150)[..., None], -1000, ref).astype(np.float32) if MODE == 'beard' else ref
            dd = near(c, refL, 2)
            m = (dd > (32 if MODE == 'beard' else 30)) & (d_bg > 16)
            if MODE != 'hat': m &= ~(skinlike & (dd < 50))
            rows = np.arange(S[0])[:, None]; cols_ = np.abs(np.arange(S[1]) - S[1] / 2)[None, :]
            if MODE == 'hat':
                # The sheet's own skin (by its colour, as in the bare cell, shaded or not) on or by the
                # head is left out: the hero's own face shows through the opening.
                sil0h = ndimage.binary_fill_holes(np.sqrt(((ref - BG) ** 2).sum(2)) > 25)
                refsk = sil0h & (ref[..., 0] >= ref.max(2)) & (ref.max(2) > 150)
                rg0 = np.median(ref[..., 0][refsk] / np.maximum(ref[..., 1][refsk], 1))
                gb0 = np.median(ref[..., 1][refsk] / np.maximum(ref[..., 2][refsk], 1))
                rg = c[..., 0] / np.maximum(c[..., 1], 1); gb = c[..., 1] / np.maximum(c[..., 2], 1)
                skinc = (np.abs(rg - rg0) < 0.09) & (np.abs(gb - gb0) < 0.11) & (mxc > 120)
                skinc &= ndimage.binary_dilation(sil0h, iterations=10)
                m &= ~skinc
                # Eyes, brows, nose and mouth lines are small islands left inside the opening.
                lab, n = ndimage.label(m)
                if n:
                    sz = ndimage.sum(m, lab, range(1, n+1))
                    m = np.isin(lab, [i+1 for i, z in enumerate(sz) if z > 0.03 * sz.max()])
                eyes_ = reE  # (x, y) in cell
                seeds = [(int(eyes_[0][1]), int(eyes_[0][0])), (int(eyes_[1][1]), int(eyes_[1][0])),
                         (int(eyes_[:, 1].mean() + 0.75 * abs(eyes_[1][0] - eyes_[0][0])), int(eyes_[:, 0].mean()))]
            if MODE == 'beard':
                # The eyes and brows are drawn a touch differently in beard cells: never part of it.
                m &= ~((rows > 0.33 * S[0]) & (rows < 0.53 * S[0]) & (cols_ < 0.13 * S[1]))
                if not keep_colour(name, k):
                    v = mxc / 255
                    corec = (sat > 0.25) & (v < 0.85) & (hue > 5) & (hue < 50)
                    m &= ndimage.binary_dilation(corec, iterations=2) | ((sat < 0.3) & (v > 0.5) & (v < 0.85) & ~(sat < 0.12))
                    m &= ~((sat < 0.14) & (mxc > 120))   # the grey vest
            m = ndimage.binary_opening(m, iterations=1)
            m = ndimage.binary_closing(m, iterations=2) & (d_bg > 10)
            lab, n = ndimage.label(m)
            if n:
                sz = ndimage.sum(m, lab, range(1, n+1))
                big = sz.max()
                m = np.isin(lab, [i+1 for i, z in enumerate(sz) if z > (0.04 * big if MODE in ('beard', 'hat') else 25)])
            sil0 = ndimage.binary_fill_holes(np.sqrt(((ref - BG) ** 2).sum(2)) > 25)
            edge = ndimage.binary_dilation(sil0 & ~ndimage.binary_erosion(sil0, iterations=2), iterations=7)
            lab, n = ndimage.label(m)
            for i, sl in enumerate(ndimage.find_objects(lab)):
                comp = lab[sl] == i + 1
                if (edge[sl] & comp).sum() > 0.6 * comp.sum():
                    m[sl] &= ~comp     # the sheet's own head outline, a little off the body's
            if MODE == 'beard' and not keep_colour(name, k):
                # A beard is solid: inside it, everything but skin left as drawn (under the lip).
                solid = ndimage.binary_fill_holes(ndimage.binary_closing(m, iterations=4))
                m = solid & ~(skinlike & (dd < 22)) & ~((sat < 0.14) & (mxc > 120) & ~ndimage.binary_erosion(solid, iterations=3))
                m = ndimage.binary_opening(m, iterations=1)
            # Below the chin, the sheet's vest and neck lines are thin: only solid parts stay there.
            low = (np.arange(S[0]) > 0.74 * S[0])[:, None]
            m &= ~low | ndimage.binary_dilation(ndimage.binary_opening(m, iterations=2), iterations=2)
            lab, n = ndimage.label(m)
            if n:
                sz = ndimage.sum(m, lab, range(1, n+1))
                m = np.isin(lab, [i+1 for i, z in enumerate(sz) if z > 25])
            if MODE == 'hat':
                # The sheet's head outline (thin, along the bare head's edge) is not part of a hat.
                thin = m & ~ndimage.binary_dilation(ndimage.binary_opening(m, iterations=2), iterations=1)
                m &= ~(thin & edge)
                # Holes: the face's opening (where the eyes and nose are) stays open; any other hole
                # (a highlight as pale as the backdrop) is part of the hat.
                holes = ndimage.binary_fill_holes(m) & ~m
                lab, n = ndimage.label(holes)
                openl = {lab[y, x] for y, x in seeds if 0 <= y < S[0] and 0 <= x < S[1] and lab[y, x]}
                if n:
                    skf = ndimage.mean(skinc, lab, range(1, n+1))
                    m |= np.isin(lab, [i for i in range(1, n+1) if i not in openl and skf[i-1] < 0.4])
                # Below the neck, armour belongs with the clothes: the hat ends at the collar.
                ramp = np.clip((0.86 * S[0] - np.arange(S[0])) / (0.04 * S[0]), 0, 1)[:, None]
                # ... and no wider than the neck below the chin (no shoulder plates or pelts).
                cx_ = np.abs(np.arange(S[1]) - eyes_[:, 0].mean())[None, :]
                neck = np.clip((0.19 * S[1] - cx_) / (0.02 * S[1]), 0, 1)
                belowc = np.clip((np.arange(S[0]) - 0.76 * S[0]) / (0.03 * S[0]), 0, 1)[:, None]
                ramp = ramp * (1 - belowc * (1 - neck))
                m &= ramp > 0
                hatramp = ramp
            if MODE == 'beard':
                lab, n = ndimage.label(m)
                if n:
                    up = ndimage.sum(m & ~low, lab, range(1, n+1))
                    m &= np.isin(lab, [i+1 for i in range(n) if up[i] > 20])
            hair = m
            below = np.zeros_like(hair)
        al = cv2.GaussianBlur(hair.astype(np.float32), (0, 0), 0.7)
        if MODE == 'hat': al = al * hatramp.astype(np.float32)
        # Hair that ran off the bottom of the cell fades out rather than stopping in a straight line.
        ramp = np.clip((S[0] - 4 - np.arange(S[0])) / 40, 0, 1)[:, None]
        al *= ramp
        # Soft edges: take out the bare head / background the edge was blended with.
        under = np.where(np.sqrt(((ref-BG)**2).sum(2))[..., None] < 20, BG, ref)
        k_ = np.clip((d - 8) / 50, 0, 1)
        k_ = np.where(hair & ~ndimage.binary_erosion(hair, iterations=2), np.maximum(k_, 0.15), 1)
        col = np.minimum(np.clip((c - (1 - k_[..., None]) * under) / k_[..., None], 0, 255), c)
        a2 = al * k_
        out = put(np.dstack([col * a2[..., None], a2 * 255]).astype(np.float32))
        A_ = out[..., 3:]; out[..., :3] = np.where(A_ > 0, out[..., :3] * 255 / np.maximum(A_, 1e-3), 0)
        Image.fromarray(out.clip(0, 255).astype(np.uint8)).save(f'/tmp/sheet/out2/{name}-{k}.png')
        if MODE == 'hat':
            sil0 = ndimage.binary_fill_holes(np.sqrt(((ref - BG) ** 2).sum(2)) > 25)
            scalp = sil0 & (np.arange(S[0]) < 0.30 * S[0])[:, None]
            cover = (ndimage.binary_opening(hair, iterations=3) & scalp).sum() / max(scalp.sum(), 1)
            open(f'/tmp/sheet/out2/{name}-{k}.cover', 'w').write(f'{cover:.3f}')
        if MODE != 'hair':
            continue
        # Behind the body: the hair's whole outline, filled, in the hair's own colours spread
        # inwards. It closes any gap between the hair and a face or neck shaped a little
        # differently from the sheet's, and between strands.
        full = ndimage.binary_fill_holes(ndimage.binary_closing(hair, iterations=12)) | hair
        full &= ~(below & ~ndimage.binary_dilation(hair, iterations=10))
        full &= ~ndimage.binary_dilation(facezone, iterations=2)   # never under the face itself
        wsum = cv2.GaussianBlur(hair.astype(np.float32), (0, 0), 6)
        csum = cv2.GaussianBlur(c * hair[..., None], (0, 0), 6)
        spread = np.where(hair[..., None], c, csum / np.maximum(wsum[..., None], 1e-3))
        for _ in range(3):
            w2 = cv2.GaussianBlur((wsum > 1e-3).astype(np.float32), (0, 0), 12)
            spread = np.where((wsum[..., None] > 1e-3), spread, cv2.GaussianBlur(spread * (wsum > 1e-3)[..., None], (0, 0), 12) / np.maximum(w2[..., None], 1e-3))
            wsum = np.maximum(wsum, w2)
        darker = spread * 0.8   # in shadow, behind the head
        ab = cv2.GaussianBlur(full.astype(np.float32), (0, 0), 1.0)
        back = put(np.dstack([darker * ab[..., None], ab * 255]).astype(np.float32))
        Ab = back[..., 3:]; back[..., :3] = np.where(Ab > 0, back[..., :3] * 255 / np.maximum(Ab, 1e-3), 0)
        Image.fromarray(back.clip(0, 255).astype(np.uint8)).save(f'/tmp/sheet/out2/{name}-{k}-behind.png')
    print(name, 'done, scale', round(sc, 3))
if __name__ == '__main__':
    run(sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]))
