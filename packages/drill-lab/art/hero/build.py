"""Build the hero's layer library for the app: art/hero/parts/*.webp and art/hero/hero.json.

    python3 build.py CUT_DIR SHEET_DIR OUT_DIR [RAW_DIR]

RAW_DIR (default: CUT_DIR's sibling raw/) holds the whole-figure pictures cut.py was given.

CUT_DIR holds cut.py's output (run with HERO_SCALE=0.3): the base body, faces and starting clothes,
cut from whole-figure pictures. SHEET_DIR holds the sheets' output (sheets/sheets2.py and
sheets/batch.py): full-size RGBA layers, already fitted onto the base, named like hair1-7.png, with
-behind.png and -skin.png beside some.

Every layer is scaled to the app's canvas, cropped, and listed in hero.json under its part, with
how the app should colour it:
  skin  - multiplied by the chosen skin colour over the base's skin colour
  iris  - its lightness times the chosen eye colour
  hair  - brownish pixels mapped onto the chosen hair colour, the rest left alone
  paint - left as drawn
Skin seen in sheet pictures (cheeks inside a hood, the hand round a sword) is split into its own skin
layer and evened to the base's skin, so it takes the hero's colour too.
"""
import json
import sys
from pathlib import Path

import cv2
import numpy as np
from scipy import ndimage
from PIL import Image

SCALE = 0.3
W, H = 1664, 2496
CW, CH = round(W * SCALE), round(H * SCALE)

# Skin as drawn in the sheets: heads-and-shoulders sheets, and full-figure sheets.
HEAD_SKIN = np.array([243, 190, 151.0])
FIGURE_SKIN = np.array([243, 187, 148.0])

# The sheets: name prefix -> (slot, how ordinary pixels are coloured, has skin split out here).
SHEETS = {
    # Drawn on the hero's own head, bare first cell (sheets/hairs3.py): already clean.
    'hair3': ('hair', 'hair'),
    'hair4': ('hair', 'hair'),
    'hair5': ('hair', 'hair'),
    'hair6': ('hair', 'hair'),
    'hair7': ('hair', 'hair'),
    'hair8': ('hair', 'hair'),
    'hair9': ('hair', 'hair'),
    'hair10': ('hair', 'hair'),
    'hair11': ('hair', 'hair'),
    'hair12': ('hair', 'hair'),
    'hair13': ('hair', 'hair'),
    'hair14': ('hair', 'hair'),
    'beard3': ('beard', 'hair'),
    'beard4': ('beard', 'hair'),
    'beard5': ('beard', 'hair'),
    'beard6': ('beard', 'hair'),
    'beard7': ('beard', 'hair'),
    'beard8': ('beard', 'paint'),
    'beard9': ('beard', 'paint'),
    'beard10': ('beard', 'paint'),
    'mark2': ('mark', 'paint'),
    'mark3': ('mark', 'paint'),
    'mark4': ('mark', 'paint'),
    'mark5': ('mark', 'paint'),
    'hat': ('head', 'paint'),
    'outfits': ('outfit', 'paint'),
    # Weapons, held: drawn in plain grey steel, coloured for the metal they're forged in.
    'weapons': ('near', 'metal'),
    'wtest': ('near', 'metal'),
    'w4x2': ('near', 'metal'),
    'shields': ('far', 'paint'),
    'items': ('far', 'paint'),
    # Patron sets (3×2 full figures: bare, chest armour, arm and leg armour, cloak hood down, hood up);
    # the arm and leg armour is cut in two at the gap between them (arms, legs).
    'chest': ('chest', 'paint'),
    'arms': ('arms', 'paint'),
    'legs': ('legs', 'paint'),
    'cloak': ('cloak', 'paint'),
    # The Forge's armour (3×2 full figures, one sheet a tier), named by blueprint: plain grey, so
    # coloured for the metal it's forged in.
    # Spirit sets (3×2 full figures: bare, vest, arm guards, leg guards, mantle hood down, hood up),
    # one an animal: 1 wolf, 2 bear, 3 lion, 4 stag. The face inside the hood stays the hero's own.
    'schest': ('chest', 'paint'),
    'sarms': ('arms', 'paint'),
    'slegs': ('legs', 'paint'),
    'scloak': ('cloak', 'paint'),
    # Older faces with expressions (sheets/faces.py: the face inside the head's outline, its irises
    # apart for the eye colour).
    'faces': ('face', 'paint'),
    'ahead': ('head', 'metal'),
    'abody': ('chest', 'metal'),
    'aarms': ('arms', 'metal'),
    'alegs': ('legs', 'metal'),
    'ashield': ('far', 'metal'),
}
# Styles that keep their own colour however the hair is coloured (flame hair).
KEEP_COLOUR: set[str] = set()  # (the flame style once kept its own colour; now it takes the hair colour like the rest)

CUT_SLOTS = {'base': 'body', 'face': 'face', 'top': 'top', 'bottoms': 'bottoms', 'feet': 'feet', 'back': 'back'}


def crop_save(im: Image.Image, out: Path, name: str):
    """Scale a full-size RGBA layer to the canvas, crop it, save it; its place, or None if empty."""
    if im.size != (CW, CH):
        im = im.resize((CW, CH), Image.LANCZOS)
    box = im.getchannel('A').point(lambda v: 255 if v > 6 else 0).getbbox()
    if not box:
        return None
    im.crop(box).save(out / f'{name}.webp', 'WEBP', quality=82, method=6)
    return {'f': f'{name}.webp', 'x': box[0], 'y': box[1]}




def match_face_skin(sk, parts_dir, parts):
    """
    A face from a face sheet, in the hero's own skin: the sheet's skin can be a shade off the body's,
    which shows as a patch round the face. Scale it so its skin matches the body's skin beneath it.
    """
    L = next((l for l in parts['base']['layers'] if l['k'] == 'skin' and not l.get('z')), None)
    if L is None:
        return sk
    body = np.zeros((CH, CW, 4), np.float32)
    bi = np.asarray(Image.open(parts_dir / L['f']).convert('RGBA')).astype(np.float32)
    h, w = bi.shape[:2]
    body[L['y']:L['y'] + h, L['x']:L['x'] + w] = bi
    both = (sk[..., 3] > 220) & (body[..., 3] > 220)
    if both.sum() < 50:
        return sk
    ratio = np.median(body[both][:, :3], 0) / np.maximum(np.median(sk[both][:, :3].astype(np.float32), 0), 1)
    out = sk.astype(np.float32).copy()
    out[..., :3] = np.clip(out[..., :3] * ratio, 0, 255)
    return out.astype(sk.dtype)


FEATHER = 6  # pixels, at the build's scale


def feather_face(rest, sk):
    """
    Blend a face's oval into the head beneath. Where the face is skin, its uncoloured layer steps
    aside, so it can't show as a pale fringe; then the top and sides of the oval are softened. The
    chin keeps its line: it is the face's own outline.
    """
    from scipy.ndimage import distance_transform_edt
    rest, sk = rest.astype(np.float32).copy(), sk.astype(np.float32).copy()
    whole = np.maximum(rest[..., 3], sk[..., 3])
    rest[..., 3] = np.where(rest[..., 3] > 0, np.maximum(rest[..., 3] * np.clip(1 - sk[..., 3] / np.maximum(whole, 1), 0, 1), 1), 0)
    inside = whole > 0
    ys = np.where(inside.any(1))[0]
    if not len(ys):
        return rest, sk
    fade = np.clip(distance_transform_edt(inside) / FEATHER, 0, 1)
    top, bottom = ys[0], ys[-1]
    # Full softening down to the mouth, easing back to a hard edge at the chin.
    rows = np.clip((np.arange(inside.shape[0]) - (top + 0.62 * (bottom - top))) / (0.2 * (bottom - top)), 0, 1)
    fade = np.maximum(fade, rows[:, None])
    for a in (rest, sk):
        a[..., 3] = np.where(a[..., 3] > 0, np.maximum(a[..., 3] * fade, 1), 0)
    return rest, sk


def split_metal(rgba):
    """
    A weapon or armour piece drawn in plain grey steel: its steel (to take the metal's colour) and
    the rest (wood, leather, cloth: their own colours). Steel is the near-grey that's solid, with
    a thin edge; thin grey on its own is a wooden haft's highlights and outlines or the
    weapon's shadow on the clothes, so it isn't steel. Shadows (lighter and a little see-through)
    are dropped altogether.
    """
    a = rgba.astype(np.float32)
    rgb, al = a[..., :3], a[..., 3]
    mx, mn = rgb.max(2), rgb.min(2)
    sat = (mx - mn) / (mx + 1e-6)
    m = al > 20
    grey = m & (sat < 0.16)
    core = ndimage.binary_opening(grey, iterations=2)
    # Solid grey and a thin edge round it: a shadow strip running off a blade isn't steel.
    steel = grey & ndimage.binary_dilation(core, iterations=2)
    loose = grey & ~steel
    shadow = loose & (mx > 165) & (al < 240)
    out_s = a.copy(); out_s[~steel, 3] = 0
    out_o = a.copy(); out_o[steel | shadow, 3] = 0
    return out_s, out_o

def skin_split(rgba: np.ndarray, skin: np.ndarray, base_skin: np.ndarray):
    """Pixels the colour of the sheet's skin, evened to the base's skin; and the rest."""
    rgb = rgba[..., :3].astype(float)
    d = np.sqrt(((rgb - skin) ** 2).sum(2))
    mx, mn = rgb.max(2), rgb.min(2)
    sat = (mx - mn) / (mx + 1e-6)
    near = (d < 48) & (sat > 0.12) & (sat < 0.55)
    sk = rgba.copy()
    sk[..., :3] = np.clip(rgb * (base_skin / skin), 0, 255)
    sk[..., 3] = np.where(near, rgba[..., 3], 0)
    rest = rgba.copy()
    rest[..., 3] = np.where(near, 0, rgba[..., 3])
    return sk, rest


def add_under(cut: Path, parts_dir: Path, parts: dict):
    """The base's grey vest and shorts, as a layer of its own ('under'), and each top's and outfit's
    colour ('tone'): where a gap shows between a top and the trousers, the app paints the vest the
    top's colour, so it reads as the shirt tucked in rather than as underclothes."""
    L = next(l for l in parts['base']['layers'] if l['k'] == 'paint')
    im = np.asarray(Image.open(parts_dir / L['f']).convert('RGBA')).astype(float)
    rgb = im[..., :3]
    mx, mn = rgb.max(2), rgb.min(2)
    grey = ((mx - mn) / (mx + 1e-6) < 0.12) & (mx > 115) & (im[..., 3] > 0)
    from scipy import ndimage
    lab, n = ndimage.label(grey)
    sizes = ndimage.sum(grey, lab, range(1, n + 1))
    grey = np.isin(lab, [i + 1 for i, z in enumerate(sizes) if z > 400])
    grey = ndimage.binary_dilation(grey, iterations=1) & (im[..., 3] > 0)
    out = im.copy()
    out[..., 3] = np.where(grey, im[..., 3], 0)
    Image.fromarray(out.astype(np.uint8)).save(parts_dir / 'base-under.webp', 'WEBP', quality=82)
    parts['base']['layers'].append({'f': 'base-under.webp', 'x': L['x'], 'y': L['y'], 'k': 'under'})
    parts['base']['grey'] = [round(float(v)) for v in rgb[grey].mean(0)]
    for name, P in parts.items():
        if P['slot'] not in ('top', 'outfit', 'bottoms', 'feet'):
            continue
        # Everyday clothes can be dyed: their cloth is drawn as 'cloth', re-coloured from its tone.
        if P['slot'] in ('top', 'bottoms', 'feet'):
            for l in P['layers']:
                if l['k'] == 'paint' and not l.get('z'):
                    l['k'] = 'cloth'
        cols = []
        for l in P['layers']:
            if l['k'] not in ('paint', 'cloth') or l.get('z'):
                continue
            a = np.asarray(Image.open(parts_dir / l['f']).convert('RGBA')).reshape(-1, 4)
            cols.append(a[a[:, 3] > 200][:, :3])
        if cols:
            P['tone'] = [round(float(v)) for v in np.median(np.concatenate(cols), 0)]


CLEAN = {'hair3', 'hair4', 'hair5', 'hair6', 'hair7', 'hair8', 'hair9', 'hair10', 'hair11', 'hair12', 'hair13', 'hair14', 'beard3', 'beard4', 'beard5', 'beard6', 'beard7', 'beard8', 'beard9', 'beard10', 'mark2', 'mark3', 'mark4', 'mark5', 'hat1', 'hat2', 'hat3', 'hat4', 'hat5', 'hat6', 'hat7', 'hat8', 'hat9', 'hat10', 'hat11', 'ahead', 'faces'}  # sheets cut against their own bare cell: nothing beneath to take out
CHIN = 0.262  # the chin, as a fraction of the picture's height
SHEET_BG = np.array([248, 244, 233.0])
SKIN_OF_BODY = [216, 157, 123]


def drop_strays(im: np.ndarray, near_main: bool = False) -> np.ndarray:
    """Specks and stray lines cut along with a piece (a thread of a neighbouring cell): small bits
    lying apart from the piece itself."""
    from scipy import ndimage
    solid = im[..., 3] > 40
    lab, n = ndimage.label(ndimage.binary_dilation(solid, iterations=6))
    if n < 2 and not near_main:
        return im
    sizes = ndimage.sum(solid, lab, range(1, n + 1))
    keep = np.isin(lab, [i + 1 for i, z in enumerate(sizes) if z >= 0.04 * sizes.max()])
    if near_main:
        # Thin straight threads (an edge of the next cell): drop them.
        lab1, n1 = ndimage.label(solid)
        for i, sl in enumerate(ndimage.find_objects(lab1)):
            h, w = sl[0].stop - sl[0].start, sl[1].stop - sl[1].start
            area = (lab1[sl] == i + 1).sum()
            if max(h, w) >= 15 and max(h, w) >= 4 * min(h, w) and area < 0.12 * solid.sum():
                keep &= lab1 != i + 1
        # A beard or a mark is one piece: anything well apart from the biggest is a stray.
        main = ndimage.binary_dilation(lab == int(np.argmax(sizes)) + 1, iterations=12)
        near = ndimage.sum(main, lab, range(1, n + 1)) > 0
        keep &= np.isin(lab, [i + 1 for i in range(n) if near[i]])
    out = im.copy()
    out[..., 3] = np.where(keep, im[..., 3], 0)
    return out


def drop_outline(im: np.ndarray, bare: np.ndarray) -> np.ndarray:
    """The sheet's own head outline, cut along with hair or a beard where it lies a little off the
    body's: thin dark lines near the bare head's outline, with little else around them."""
    from scipy import ndimage
    line = ndimage.binary_dilation((bare[..., :3].max(2) < 150) & (bare[..., 3] > 0), iterations=4)
    solid = (im[..., 3] > 128).astype(float)
    full = ndimage.uniform_filter(solid, 9)
    dark = im[..., :3].max(2) < 150
    out = im.copy()
    out[..., 3] = np.where(line & dark & (full < 0.5), 0, im[..., 3])
    return out


def below_chin(im: np.ndarray, chin: int) -> np.ndarray:
    """Below the chin, only what hangs from the piece itself (a long beard, long hair) stays: lines of
    the sheet's neck and vest, lying apart from it, go."""
    from scipy import ndimage
    solid = im[..., 3] > 10
    lab, n = ndimage.label(solid)
    if n < 2:
        return im
    above = np.zeros_like(solid)
    above[:chin] = True
    reach = ndimage.sum(solid & above, lab, range(1, n + 1))
    keep = np.isin(lab, [i + 1 for i in range(n) if reach[i] > 30])
    out = im.copy()
    out[..., 3] = np.where(keep | ~solid, im[..., 3], 0)
    return out


def close_band(im: np.ndarray, bare: np.ndarray) -> np.ndarray:
    """Hair and beards lose a strip where they cross the head's outline (dark hair there looks like the
    outline itself). Close the strip, painting it from the hair round it, so the body's outline doesn't
    show through as a line."""
    from scipy import ndimage
    band = ndimage.binary_dilation((bare[..., :3].max(2) < 150) & (bare[..., 3] > 0), iterations=5)
    solid = im[..., 3] > 128
    closed = ndimage.binary_closing(solid, iterations=5)
    fill = band & closed & ~solid
    if not fill.any():
        return im
    out = im.copy()
    rgb = np.ascontiguousarray(im[..., :3].clip(0, 255).astype(np.uint8))
    painted = cv2.inpaint(rgb, ((fill | ~solid) & ~ndimage.binary_erosion(~solid, iterations=6) | fill).astype(np.uint8) * 255, 5, cv2.INPAINT_TELEA)
    out[..., :3] = np.where(fill[..., None], painted, im[..., :3])
    out[..., 3] = np.where(fill, 255, im[..., 3])
    return out


def unmix(im: np.ndarray, under: np.ndarray, where: np.ndarray, reach: float) -> np.ndarray:
    """Take what's beneath out of a layer: where the layer matches `under` (the body as painted, or
    the sheets' bare head fitted onto it) it becomes see-through, and where it's part blended with it
    (the soft edge of hair on a forehead, a collar on a neck) the blend is undone, so only the layer's
    own colour is left and the hero's skin shows through in the hero's colour, with no seam."""
    from scipy import ndimage
    rgb = im[..., :3]
    # Nearest match within two pixels, so a line a pixel out of place isn't counted as a difference.
    d = np.full(rgb.shape[:2], 1e9)
    for dy in (-2, -1, 0, 1, 2):
        for dx in (-2, -1, 0, 1, 2):
            d = np.minimum(d, np.sqrt(((rgb - np.roll(under, (dy, dx), (0, 1))) ** 2).sum(2)))
    keep = np.clip((d - 8) / reach, 0, 1)
    keep = np.where(where, keep, 1)
    out = im.copy()
    k = np.maximum(keep, 1e-3)[..., None]
    out[..., :3] = np.where(where[..., None] & (keep[..., None] < 1), np.clip((rgb - (1 - k) * under) / k, 0, 255), rgb)
    out[..., 3] = im[..., 3] * keep
    return out


def clear_under(parts_dir: Path, parts: dict, bare_on_base: Path | None):
    """The face and skin beneath every layer of the head (hair, beards, marks, hats) and the skin
    beneath the everyday clothes are taken out (see unmix), so one skin, the body's, shows."""
    from scipy import ndimage
    base_paint = _place(parts_dir, next(l for l in parts['base']['layers'] if l['k'] == 'paint'))
    body_skin = _place(parts_dir, next(l for l in parts['base']['layers'] if l['k'] == 'skin'))[..., 3] > 20
    bare = None
    if bare_on_base and bare_on_base.exists():
        b = np.asarray(Image.open(bare_on_base).convert('RGBA').resize((CW, CH), Image.LANCZOS)).astype(float)
        # Only the head and body in it, not the sheet's cream around them.
        sil = ndimage.binary_fill_holes(np.sqrt(((b[..., :3] - SHEET_BG) ** 2).sum(2)) > 25) & (b[..., 3] > 250)
        b[..., 3] = np.where(sil, 255, 0)
        bare = b
    for name, P in parts.items():
        slot = P['slot']
        if name == 'base' or slot in ('outfit', 'near', 'far', 'body', 'chest', 'arms', 'legs', 'cloak'):
            continue
        head = slot in ('hair', 'beard', 'mark', 'head')
        if head and bare is None:
            continue
        if name.split('-')[0] in CLEAN:
            continue
        under = bare[..., :3] if head else base_paint[..., :3]
        where = ndimage.binary_erosion(bare[..., 3] > 250, iterations=2) if head else ndimage.binary_dilation(body_skin, iterations=2)
        for L in P['layers']:
            if L['k'] not in ('paint', 'hair') or L.get('z'):
                continue
            im = _place(parts_dir, L)
            if head:
                # Not against the head's dark outlines: dark hair there would be taken for them.
                light = np.where((under.max(2) < 150)[..., None], -1000.0, under)
                out = unmix(im, light, where, 70)
                # Edges blended with the sheet's cream background: take the cream out too.
                bgc = np.broadcast_to(SHEET_BG, out[..., :3].shape)
                out = unmix(out, bgc, ~where if slot in ('mark', 'head') else np.ones_like(where), 45)
                if slot != 'mark':
                    out = close_band(out, bare)
                out = drop_strays(out, near_main=slot in ('beard', 'mark'))
                if slot in ('beard', 'hair'):
                    out = below_chin(out, int(np.where(bare[..., 3].any(1))[0].max() * 0 + CHIN * CH))
            elif slot == 'face':
                # Only what is the body unchanged comes out (blending would whiten the outline).
                out = im.copy()
                d = np.sqrt(((im[..., :3] - under) ** 2).sum(2))
                out[..., 3] = np.where(where & (d < 14), 0, im[..., 3])
                inside = ndimage.binary_erosion((base_paint[..., 3] > 200) | body_skin, iterations=2)
                out[..., 3] = np.where(inside, out[..., 3], 0)
                # The picture's pale backdrop round the head's edge.
                rgb = out[..., :3]
                pale = (rgb.min(2) > 200) & ((rgb.max(2) - rgb.min(2)) < 30)
                out[..., 3] = np.where(ndimage.binary_dilation(pale, iterations=1), 0, out[..., 3])
            else:
                # Clothes: only what is the body unchanged (cream cloth is close to light skin),
                # and its colour left alone.
                out = im.copy()
                d = np.sqrt(((im[..., :3] - under) ** 2).sum(2))
                out[..., 3] = np.where(where & (d < 10), 0, im[..., 3])
            if slot == 'face':
                # Skin the face part repaints (a cheek raised in a laugh, a blush) goes with the skin.
                rgb = out[..., :3]
                mx, mn = rgb.max(2), rgb.min(2)
                sat = (mx - mn) / (mx + 1e-6)
                hue = 60 * (rgb[..., 1] - rgb[..., 2]) / (mx - mn + 1e-6)
                sk = (rgb[..., 0] >= mx) & (sat > 0.12) & (sat < 0.58) & (hue < 36) & (mx > 100) & where
                skin = out.copy()
                skin[..., :3] = np.clip(rgb * (np.array(SKIN_OF_BODY) / np.array(SKIN_OF_BODY)), 0, 255)
                skin[..., 3] = np.where(sk, out[..., 3], 0)
                out[..., 3] = np.where(sk, 0, out[..., 3])
                S = crop_save(Image.fromarray(skin.astype(np.uint8)), parts_dir, L['f'][:-5] + '-sk')
                if S:
                    P['layers'].append({**S, 'k': 'skin'})
            h, wd = Image.open(parts_dir / L['f']).size[::-1]
            Image.fromarray(out[L['y']:L['y'] + h, L['x']:L['x'] + wd].astype(np.uint8)).save(parts_dir / L['f'], 'WEBP', quality=86, method=4)


def solid_body(raw: Path, parts_dir: Path, parts: dict):
    """The body is solid inside its outline (the whites of the eyes came out see-through)."""
    from scipy import ndimage
    Ls = parts['base']['layers']
    paint = next(l for l in Ls if l['k'] == 'paint')
    a = sum(_place(parts_dir, l)[..., 3] for l in Ls if l['k'] in ('paint', 'skin', 'iris'))
    inside = ndimage.binary_erosion(ndimage.binary_fill_holes(a > 128), iterations=1)
    im = _place(parts_dir, paint)
    gap = inside & (a < 250)
    pic = np.asarray(Image.open(raw / 'base.png').convert('RGB').resize((CW, CH), Image.LANCZOS)).astype(float)
    im[..., :3] = np.where(gap[..., None] & (im[..., 3:] < 128), pic, im[..., :3])
    im[..., 3] = np.where(gap, np.maximum(im[..., 3], 255 - np.clip(a - im[..., 3], 0, 255)), im[..., 3])
    h, w = Image.open(parts_dir / paint['f']).size[::-1]
    Image.fromarray(im[paint['y']:paint['y'] + h, paint['x']:paint['x'] + w].astype(np.uint8)).save(parts_dir / paint['f'], 'WEBP', quality=86, method=4)


def fill_clothes(raw: Path, parts_dir: Path, parts: dict):
    """Specks left out of clothes cut from whole figures (where the cloth happened to match the body
    beneath) are filled back in from the picture, unless they really are skin."""
    from scipy import ndimage
    base_paint = _place(parts_dir, next(l for l in parts['base']['layers'] if l['k'] == 'paint'))[..., :3]
    for name, P in parts.items():
        if P['slot'] not in ('top', 'bottoms', 'feet', 'back') or not (raw / f'{name}.png').exists():
            continue
        pic = np.asarray(Image.open(raw / f'{name}.png').convert('RGB').resize((CW, CH), Image.LANCZOS)).astype(float)
        for L in P['layers']:
            if L['k'] != 'paint' or L.get('z'):
                continue
            im = _place(parts_dir, L)
            solid = im[..., 3] > 128
            holes = ndimage.binary_fill_holes(solid) & ~solid
            mx, mn = pic.max(2), pic.min(2)
            sat = (mx - mn) / (mx + 1e-6)
            hue = 60 * (pic[..., 1] - pic[..., 2]) / (mx - mn + 1e-6)
            skin = (pic[..., 0] >= mx) & (sat > 0.18) & (sat < 0.53) & (hue > 8) & (hue < 36) & (np.sqrt(((pic - base_paint) ** 2).sum(2)) < 30)
            # Small holes only: a gap at the neck or a cuff is meant.
            lab, n = ndimage.label(holes)
            sizes = ndimage.sum(holes, lab, range(1, n + 1)) if n else []
            small = np.isin(lab, [i + 1 for i, z in enumerate(sizes) if z < 400])
            fill = small & ~skin
            if not fill.any():
                continue
            im[fill, :3] = pic[fill]
            im[fill, 3] = 255
            h, wd = Image.open(parts_dir / L['f']).size[::-1]
            Image.fromarray(im[L['y']:L['y'] + h, L['x']:L['x'] + wd].astype(np.uint8)).save(parts_dir / L['f'], 'WEBP', quality=82, method=4)


def _place(parts_dir: Path, L: dict) -> np.ndarray:
    c = np.zeros((CH, CW, 4))
    im = np.asarray(Image.open(parts_dir / L['f']).convert('RGBA'), float)
    h, w = im.shape[:2]
    c[L['y']:L['y'] + h, L['x']:L['x'] + w] = im[: CH - L['y'], : CW - L['x']]
    return c


def main(cut: Path, sheets: Path, out: Path):
    parts_dir = out / 'parts'
    parts_dir.mkdir(parents=True, exist_ok=True)
    man = json.loads((cut / 'hero.json').read_text())
    assert (man['width'], man['height']) == (CW, CH), 'run cut.py with HERO_SCALE=0.3'
    base_skin = np.array(man['skin'], float)
    parts = {}

    # From cut.py: copy, with the kinds it already split.
    for name, layers in man['layers'].items():
        first = name.split('-')[0]
        if first not in CUT_SLOTS:
            continue
        entry = []
        order = ['behind', 'paint', 'skin', 'iris', 'hair']
        for kind in order:
            if kind not in layers:
                continue
            L = layers[kind]
            src = Image.open(cut / L['file'])
            fname = L['file']
            src.save(parts_dir / fname, 'WEBP', quality=82, method=6)
            entry.append({'f': fname, 'x': L['x'], 'y': L['y'], 'k': {'behind': 'paint'}.get(kind, kind), **({'z': 'behind'} if kind == 'behind' else {})})
        if entry:
            parts[name] = {'slot': CUT_SLOTS[first], 'layers': entry}

    # From the sheets.
    for p in sorted(sheets.glob('*.png')):
        stem = p.stem
        # The first weapons sheet (weapons drawn alone, without a hand) cut badly: left out.
        if stem.startswith('weapons1-'):
            continue
        # (A sheet's bare cell, written for checking how it was placed, isn't a piece.)
        if stem.endswith('-behind') or stem.endswith('-skin') or stem.endswith('-iris') or stem.endswith('-bare'):
            continue
        prefix = stem.split('-')[0]
        sheet = prefix.rstrip('0123456789') if prefix.rstrip('0123456789') in SHEETS else prefix
        if sheet not in SHEETS:
            continue
        slot, colour = SHEETS[sheet]
        if stem in KEEP_COLOUR:
            colour = 'paint'
        full = Image.open(p).convert('RGBA')
        head_sheet = slot in ('hair', 'beard', 'mark', 'head')
        entry = []
        behind = p.with_name(f'{stem}-behind.png')
        if behind.exists() and slot != 'hair':
            L = crop_save(Image.open(behind).convert('RGBA'), parts_dir, f'{stem}-behind')
            if L:
                entry.append({**L, 'k': colour, 'z': 'behind'})
        if slot == 'hair':
            L = crop_save(full, parts_dir, stem)  # (its skin is taken out by clear_under)
            if L:
                entry.append({**L, 'k': colour})
        else:
            small = np.asarray(full.resize((CW, CH), Image.LANCZOS)).copy()
            skin_png = p.with_name(f'{stem}-skin.png')
            if skin_png.exists():
                # Full-figure sheets: the skin (hands) was found when cutting.
                sk = np.asarray(Image.open(skin_png).convert('RGBA').resize((CW, CH), Image.LANCZOS)).copy()
                sk[..., :3] = np.clip(sk[..., :3] * (base_skin / FIGURE_SKIN), 0, 255)
                rest = small  # the skin layer is drawn over it
            elif head_sheet:
                sk, rest = np.zeros_like(small), small
            else:
                sk, rest = skin_split(small, HEAD_SKIN, base_skin)
            if sheet == 'faces':
                sk = match_face_skin(sk, parts_dir, parts)
                rest, sk = feather_face(rest, sk)
            if slot in ('chest', 'arms', 'legs', 'cloak') or sheet in ('ahead', 'ashield'):
                # Armour and clothes worn over the body: the body's own skin shows through, so the
                # sheet's skin (between plates, at the neck) is left out, not tinted.
                rest = rest.copy()
                rest[sk[..., 3] > 40, 3] = 0
                sk = np.zeros_like(sk)
            if colour == 'metal':
                steel, other = split_metal(rest)
                L = crop_save(Image.fromarray(other.astype(np.uint8)), parts_dir, stem)
                if L:
                    entry.append({**L, 'k': 'paint'})
                L = crop_save(Image.fromarray(steel.astype(np.uint8)), parts_dir, f'{stem}-steel')
                if L:
                    entry.append({**L, 'k': 'metal'})
            else:
                L = crop_save(Image.fromarray(rest.astype(np.uint8)), parts_dir, stem)
                if L:
                    entry.append({**L, 'k': colour})
            L = crop_save(Image.fromarray(sk.astype(np.uint8)), parts_dir, f'{stem}-skin')
            if L:
                entry.append({**L, 'k': 'skin'})
            iris_png = p.with_name(f'{stem}-iris.png')
            if iris_png.exists():
                L = crop_save(Image.open(iris_png).convert('RGBA').resize((CW, CH), Image.LANCZOS), parts_dir, f'{stem}-iris')
                if L:
                    entry.append({**L, 'k': 'iris'})
        if entry:
            parts[stem] = {'slot': slot, 'layers': entry}

    solid_body(Path(sys.argv[4]) if len(sys.argv) > 4 else cut.parent / 'raw', parts_dir, parts)
    add_under(cut, parts_dir, parts)
    fill_clothes(Path(sys.argv[4]) if len(sys.argv) > 4 else cut.parent / 'raw', parts_dir, parts)
    clear_under(parts_dir, parts, sheets / 'bare-on-base.png')

    # Where the feet begin: footwear hides the bare feet below this line.
    ankle = min((L['y'] for n, P in parts.items() if P['slot'] == 'feet' for L in P['layers']), default=CH)
    # What each piece covers or needs (art/hero/labels.json): see src/doll.ts, fitTogether.
    labels = json.loads((Path(__file__).parent / 'labels.json').read_text())
    for lab, ids in labels.items():
        for i in ids:
            if i in parts:
                parts[i][lab] = True
    # A hooded cloak (hood up, -2) names its picture with the hood down (-1), worn under a hat or helm.
    for name in list(parts):
        if parts[name]['slot'] == 'cloak' and name.endswith('-2') and name[:-2] + '-1' in parts:
            parts[name]['hoodDown'] = name[:-2] + '-1'
    # The patron sets' own hoods are the cloaks' (hood up): the head sheets' hoods aren't used.
    for n in range(6, 12):
        parts.pop(f'hat{n}-5', None)
    manifest = {'width': CW, 'height': CH, 'skin': man['skin'], 'ankle': ankle, 'parts': parts}
    (out / 'hero.json').write_text(json.dumps(manifest, separators=(',', ':')))
    size = sum(f.stat().st_size for f in parts_dir.glob('*.webp'))
    print(f'{len(parts)} parts, {len(list(parts_dir.glob("*.webp")))} pictures, {size // 1024} KB')


if __name__ == '__main__':
    main(Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3]))
