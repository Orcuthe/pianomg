"""
Cut the hero's paper-doll layers out of the AI pictures.

Every picture is the same figure in the same pose, with one thing added (a face, a hairstyle, a
garment, an item). Each layer is what changed from the base picture: a shadow the item cast on the
figure (the same colour, only darker) is left out. Skin, eyes and hair are split into their own
parts, so the app can colour them; everything else keeps its painted colours.

    python3 cut.py RAW_DIR OUT_DIR

RAW_DIR holds base.png and one picture per layer, named by layer (face-1.png, hair-short.png,
top-tunic.png, near-sword.png, far-shield.png...). OUT_DIR gets the parts as WebP, cropped, and
hero.json: each layer's parts with their places on the shared canvas.
"""

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter, ImageOps
from scipy import ndimage

SCALE = float(__import__("os").environ.get("HERO_SCALE", "0.3"))  # The pictures are 1664 by 2496; the layers are kept at 30%.
QUALITY = 86

# Where the hands are, as fractions of the picture (in the ready pose): skin in an item's picture
# (the fingers round a handle) is only looked for there.
HANDS = [(0.43, 0.48, 0.10), (0.75, 0.35, 0.10)]  # (x, y, radius)
# The head, for faces: a face layer is only the face.
HEAD = (0.36, 0.08, 0.62, 0.27)  # left, top, right, bottom


def load(path: Path) -> np.ndarray:
    return np.asarray(ImageOps.exif_transpose(Image.open(path)).convert('RGB')).astype(np.float32)


def hsv(a: np.ndarray):
    r, g, b = a[..., 0] / 255, a[..., 1] / 255, a[..., 2] / 255
    mx, mn = np.maximum(np.maximum(r, g), b), np.minimum(np.minimum(r, g), b)
    d = mx - mn + 1e-6
    h = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) * 60
    s = np.where(mx > 0, (mx - mn) / (mx + 1e-6), 0)
    return h, s, mx


def skin_like(a: np.ndarray) -> np.ndarray:
    """Skin and its reddish outline: warm, not grey, not the yellower brown of wood and leather."""
    h, s, v = hsv(a)
    return ((h < 24) | (h > 350)) & (s > 0.12) & (s < 0.72) & (v > 0.3)


def bare(a: np.ndarray, mask: np.ndarray) -> np.ndarray:
    """For the base and faces: everything but the grey vest and shorts, eye whites and teeth.

    The base shows nothing but skin and grey clothes, so this catches the skin's shading and
    outline too, which skin_like misses: tinting only some of the skin leaves blotches."""
    h, s, v = hsv(a)
    grey = (s < 0.12) & (v > 0.45) & ndimage.binary_erosion(mask, iterations=2)
    lab, n = ndimage.label(ndimage.binary_closing(grey, iterations=3))
    sizes = ndimage.sum(np.ones_like(grey), lab, range(1, n + 1)) if n else []
    cloth = np.isin(lab, [i + 1 for i, z in enumerate(sizes) if z > 3000])
    cloth = ndimage.binary_dilation(ndimage.binary_fill_holes(cloth), iterations=3)
    return ~cloth & ~grey


def shadow(a: np.ndarray, base: np.ndarray) -> np.ndarray:
    """The base's own colour, only darker: a shadow cast on the figure, not a new thing."""
    ratio = (a + 8) / (base + 8)
    k = ratio.mean(axis=2)
    spread = ratio.max(axis=2) - ratio.min(axis=2)
    return (k > 0.5) & (k < 0.98) & (spread < 0.08)


def changed(a: np.ndarray, base: np.ndarray, region=None, smallest=1500, cloth=False) -> np.ndarray:
    d = np.sqrt(((a - base) ** 2).sum(axis=2))
    sh = shadow(a, base)
    if cloth:
        # Brown trousers over skin look like a shadow of it: for clothes, only shadows
        # on the backdrop are dropped.
        sh &= ~BODY
    m = (d > 20) & ~sh
    if region is not None:
        H, W = m.shape
        l, t, r, b = region
        keep = np.zeros_like(m)
        keep[int(t * H):int(b * H), int(l * W):int(r * W)] = True
        m &= keep
    m = ndimage.binary_opening(m, iterations=1 if region is not None else 2)
    m = ndimage.binary_closing(m, iterations=8)
    # Fill small holes only: a gap in curly hair is background and stays open.
    holes = ndimage.binary_fill_holes(m) & ~m
    lab, n = ndimage.label(holes)
    if n:
        sizes = ndimage.sum(holes, lab, range(1, n + 1))
        m |= np.isin(lab, [i + 1 for i, s in enumerate(sizes) if s < 4000])
    lab, n = ndimage.label(m)
    if n:
        sizes = ndimage.sum(m, lab, range(1, n + 1))
        m = np.isin(lab, [i + 1 for i, s in enumerate(sizes) if s > smallest])
    return ndimage.binary_dilation(m, iterations=2)


def near_hands(shape) -> np.ndarray:
    H, W = shape
    yy, xx = np.mgrid[0:H, 0:W]
    out = np.zeros(shape, bool)
    for x, y, r in HANDS:
        out |= (xx - x * W) ** 2 + (yy - y * H) ** 2 < (r * W) ** 2
    return out


def irises(a: np.ndarray, mask: np.ndarray) -> np.ndarray:
    """The grey irises: grey, mid to dark, in the eye band of the head."""
    H, W = mask.shape
    h, s, v = hsv(a)
    band = np.zeros_like(mask)
    band[int(0.155 * H):int(0.205 * H), int(0.43 * W):int(0.58 * W)] = True
    m = band & mask & (s < 0.2) & (v > 0.15) & (v < 0.6)
    m = ndimage.binary_opening(m, iterations=1)
    # Keep the two biggest blobs: the irises (with their pupils).
    lab, n = ndimage.label(ndimage.binary_closing(m, iterations=2))
    if n > 2:
        sizes = ndimage.sum(m, lab, range(1, n + 1))
        keep = np.argsort(sizes)[-2:] + 1
        m = np.isin(lab, keep) & m
    return m


def save(a: np.ndarray, alpha: np.ndarray, out: Path, name: str):
    """Save a part, scaled and cropped; returns its place on the canvas, or None if empty."""
    if alpha.max() < 0.05:
        return None
    rgba = np.dstack([a, alpha * 255]).astype(np.uint8)
    im = Image.fromarray(rgba, 'RGBA')
    W, H = im.size
    im = im.resize((round(W * SCALE), round(H * SCALE)), Image.LANCZOS)
    box = im.getchannel('A').point(lambda v: 255 if v > 6 else 0).getbbox()
    if not box:
        return None
    im.crop(box).save(out / f'{name}.webp', quality=QUALITY, method=6)
    return {'file': f'{name}.webp', 'x': box[0], 'y': box[1]}


def soft(mask: np.ndarray) -> np.ndarray:
    return np.asarray(Image.fromarray((mask * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.5))) / 255


def split(name: str, a: np.ndarray, mask: np.ndarray, kind: str, out: Path) -> dict:
    """A layer's parts: painted, skin (coloured by the app), iris and hair."""
    parts = {}
    skin = mask & (bare(a, mask) if kind in ('face', 'base') else skin_like(a))
    if kind == 'wear':
        skin[:] = False
    if kind in ('item',):
        skin &= near_hands(mask.shape)
    if kind == 'hair':
        # Curls let the backdrop show through: leave out anything pale and grey.
        h, s, v = hsv(a)
        hair = mask & ~((s < 0.15) & (v > 0.8))
        hair = ndimage.binary_opening(hair, iterations=1)
        parts['hair'] = save(a, soft(hair), out, name)
        return {k: v for k, v in parts.items() if v}
    if kind == 'back':
        # A pack hangs behind the body but its straps cross in front: what lies outside
        # the base body is drawn behind it, the rest (the straps) over the clothes.
        behind = mask & ~BODY
        parts['behind'] = save(a, np.minimum(soft(mask), soft(behind)), out, f'{name}-behind')
        mask = mask & BODY
        skin &= BODY
    iris = irises(a, mask) if kind in ('face', 'base') else np.zeros_like(mask)
    skin &= ~iris
    rest = mask & ~skin & ~iris
    m = soft(mask)
    parts['paint'] = save(a, np.minimum(m, soft(rest)), out, name)
    parts['skin'] = save(a, np.minimum(m, soft(skin)), out, f'{name}-skin')
    parts['iris'] = save(a, np.minimum(m, soft(iris)), out, f'{name}-iris')
    return {k: v for k, v in parts.items() if v}


def main(raw: Path, out: Path):
    out.mkdir(parents=True, exist_ok=True)
    base = load(raw / 'base.png')
    H, W, _ = base.shape
    # The base: everything that isn't background.
    bg = np.median(np.concatenate([base[:40].reshape(-1, 3), base[-40:].reshape(-1, 3)]), axis=0)
    body = np.sqrt(((base - bg) ** 2).sum(axis=2)) > 14
    body = ndimage.binary_fill_holes(ndimage.binary_closing(body, iterations=4))
    global BODY
    BODY = body
    layers = {'base': split('base', base, body, 'base', out)}
    for path in sorted(raw.glob('*.png')):
        name = path.stem
        if name == 'base':
            continue
        first = name.split('-')[0]
        kind = {'face': 'face', 'hair': 'hair', 'near': 'item', 'far': 'item', 'back': 'back'}.get(first, 'wear')
        a = load(path)
        mask = changed(a, base, HEAD, smallest=150) if kind == 'face' else changed(a, base, cloth=kind == 'wear')
        if kind == 'wear':
            # Leave out what is still the base underneath: skin at the cuffs and hems (so
            # the app's skin colour shows) and the grey vest and shorts redrawn.
            d = np.sqrt(((a - base) ** 2).sum(axis=2))
            _, s, _ = hsv(a)
            bs = bare(base, BODY)
            mask &= ~(((d < 22) & bs) | ((d < 45) & (s < 0.1)))
            mask = ndimage.binary_opening(mask, iterations=2)
        layers[name] = split(name, a, mask, kind, out)
    # The base's own colours, which the app's colours are measured against.
    h, s, v = hsv(base)
    skin = body & skin_like(base)
    manifest = {
        'width': round(W * SCALE),
        'height': round(H * SCALE),
        'skin': [round(float(x)) for x in np.median(base[skin & (v > 0.75)], axis=0)],
        'layers': layers,
    }
    (out / 'hero.json').write_text(json.dumps(manifest, indent=1))
    print(json.dumps({k: list(v) for k, v in layers.items()}))


if __name__ == '__main__':
    main(Path(sys.argv[1]), Path(sys.argv[2]))
