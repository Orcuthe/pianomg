"""Build the hero's layer library for the app: art/hero/parts/*.webp and art/hero/hero.json.

    python3 build.py CUT_DIR SHEET_DIR OUT_DIR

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

import numpy as np
from PIL import Image

SCALE = 0.3
W, H = 1664, 2496
CW, CH = round(W * SCALE), round(H * SCALE)

# Skin as drawn in the sheets: heads-and-shoulders sheets, and full-figure sheets.
HEAD_SKIN = np.array([243, 190, 151.0])
FIGURE_SKIN = np.array([243, 187, 148.0])

# The sheets: name prefix -> (slot, how ordinary pixels are coloured, has skin split out here).
SHEETS = {
    'hair1': ('hair', 'hair'),
    'hair2': ('hair', 'hair'),
    'beard1': ('beard', 'hair'),
    'beard2': ('beard', 'paint'),
    'marks': ('mark', 'paint'),
    'hats1': ('head', 'paint'),
    'hats2': ('head', 'paint'),
    'hats3': ('head', 'paint'),
    'helmets': ('head', 'paint'),
    'outfits': ('outfit', 'paint'),
    'weapons': ('near', 'paint'),
    'wtest': ('near', 'paint'),
    'w4x2': ('near', 'paint'),
    'shields': ('far', 'paint'),
    'items': ('far', 'paint'),
}
# Styles that keep their own colour however the hair is coloured (flame hair).
KEEP_COLOUR = {'hair2-2'}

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
        if P['slot'] not in ('top', 'outfit'):
            continue
        cols = []
        for l in P['layers']:
            if l['k'] != 'paint' or l.get('z'):
                continue
            a = np.asarray(Image.open(parts_dir / l['f']).convert('RGBA')).reshape(-1, 4)
            cols.append(a[a[:, 3] > 200][:, :3])
        if cols:
            P['tone'] = [round(float(v)) for v in np.median(np.concatenate(cols), 0)]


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
        if stem.endswith('-behind') or stem.endswith('-skin'):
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
        if behind.exists():
            L = crop_save(Image.open(behind).convert('RGBA'), parts_dir, f'{stem}-behind')
            if L:
                entry.append({**L, 'k': colour, 'z': 'behind'})
        if slot == 'hair':
            L = crop_save(full, parts_dir, stem)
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
            else:
                sk, rest = skin_split(small, HEAD_SKIN, base_skin)
            L = crop_save(Image.fromarray(rest.astype(np.uint8)), parts_dir, stem)
            if L:
                entry.append({**L, 'k': colour})
            L = crop_save(Image.fromarray(sk.astype(np.uint8)), parts_dir, f'{stem}-skin')
            if L:
                entry.append({**L, 'k': 'skin'})
        if entry:
            parts[stem] = {'slot': slot, 'layers': entry}

    add_under(cut, parts_dir, parts)

    # Where the feet begin: footwear hides the bare feet below this line.
    ankle = min((L['y'] for n, P in parts.items() if P['slot'] == 'feet' for L in P['layers']), default=CH)
    manifest = {'width': CW, 'height': CH, 'skin': man['skin'], 'ankle': ankle, 'parts': parts}
    (out / 'hero.json').write_text(json.dumps(manifest, separators=(',', ':')))
    size = sum(f.stat().st_size for f in parts_dir.glob('*.webp'))
    print(f'{len(parts)} parts, {len(list(parts_dir.glob("*.webp")))} pictures, {size // 1024} KB')


if __name__ == '__main__':
    main(Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3]))
