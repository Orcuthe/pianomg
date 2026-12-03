"""
Builds the Android launcher icons, splash screens and web favicons for both PianOMG apps from the
emblem drawings beside this script (*.svgfrag, in a 680-wide drawing space), using a headless
Chromium through Playwright:  python3 design/icons/make-icons.py

KeyQuest (packages/drill-lab): a dark steel shield with a gold-inlaid quaver, on #16161d.
PianOMG (packages/practice-app): the wordmark "PianOMG!", "Pian" in Playfair Display and "OMG!" in
Bungee at the height of the P, its letters overlapping, on cream. The fonts (SIL Open Font License)
are in fonts/; the wordmark is laid out in the browser, which measures the letters.
"""
import asyncio, base64, pathlib
from playwright.async_api import async_playwright

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent.parent
APPS = {
    'drill-lab': {'emblem': 'keyquest-emblem.svgfrag', 'centre': (550, 111), 'height': 114, 'bg': '#16161d'},
    'practice-app': {'emblem': 'practice-wordmark.svgfrag', 'wordmark': True, 'bg': '#f6f0e2'},
}
DENSITIES = {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}


def svg(app, kind, w=108, h=108, px=None):
    """kind: foreground (adaptive, transparent), square (legacy), round (legacy), splash.
    Drawn in a w x h space; `px` renders it at that many pixels wide (default w)."""
    a = APPS[app]
    emblem = (HERE / a['emblem']).read_text()
    if a.get('wordmark'):
        # How wide the wordmark is, as a share of the icon: adaptive icons are cropped to a circle in the middle 66 of 108.
        share = {'foreground': 0.58, 'square': 0.8, 'round': 0.74, 'splash': 0.45}[kind]
        group = f'<g class="fit" data-width="{share * min(w, h)}" data-cx="{w / 2}" data-cy="{h / 2}">{emblem}</g>'
    else:
        cx, cy = a['centre']
        # How tall the emblem is, as a share of the icon: adaptive icons are cropped to the middle 66 of 108.
        share = {'foreground': 0.56, 'square': 0.74, 'round': 0.66, 'splash': 0.3}[kind]
        scale = share * min(w, h) / a['height']
        group = f'<g transform="translate({w / 2} {h / 2}) scale({scale}) translate({-cx} {-cy})">{emblem}</g>'
    back = ''
    if kind == 'square':
        back = f'<rect width="{w}" height="{h}" rx="{w * 0.2}" fill="{a["bg"]}"/>'
    elif kind == 'round':
        back = f'<circle cx="{w / 2}" cy="{h / 2}" r="{w / 2}" fill="{a["bg"]}"/>'
    elif kind == 'splash':
        back = f'<rect width="{w}" height="{h}" fill="{a["bg"]}"/>'
    pw = px or w
    ph = round(pw * h / w)
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{pw}" height="{ph}" viewBox="0 0 {w} {h}">{back}'
            f'{group}</svg>')


FONT_CSS = ''.join(
    f"@font-face{{font-family:'{name}';font-weight:{weight};src:url(data:font/woff2;base64,{base64.b64encode((HERE / 'fonts' / file).read_bytes()).decode()}) format('woff2')}}"
    for name, weight, file in [('Playfair Display', 700, 'playfair-display-latin-700-normal.woff2'), ('Bungee', 400, 'bungee-latin-400-normal.woff2')]
)
WORDMARK_CSS = (".pian{font-family:'Playfair Display';font-weight:700;font-size:40px}"
                ".omg{font-family:Bungee;paint-order:stroke;stroke:#f6f0e2;stroke-linejoin:round}")
# "OMG!" at the cap height of the P, each letter tucked over the one before (and the O over the n),
# then the whole wordmark scaled and centred to its width.
FIT_JS = '''async () => {
  await document.fonts.load("700 40px 'Playfair Display'");
  await document.fonts.load("40px Bungee");
  const cap = (font, ch) => { const c = document.createElement('canvas').getContext('2d'); c.font = font; return c.measureText(ch).actualBoundingBoxAscent; };
  const size = 40 * cap("700 100px 'Playfair Display'", 'P') / cap('100px Bungee', 'O');
  for (const t of document.querySelectorAll('.omg')) { t.setAttribute('font-size', size); t.setAttribute('stroke-width', size * 0.09); }
  for (const t of document.querySelectorAll('.over')) t.setAttribute('dx', -size * 0.16);
  for (const t of document.querySelectorAll('.tuck')) t.setAttribute('dx', -size * 0.12);
  for (const g of document.querySelectorAll('.fit')) {
    const b = g.getBBox();
    const s = g.dataset.width / b.width;
    g.setAttribute('transform', `translate(${g.dataset.cx} ${g.dataset.cy}) scale(${s}) translate(${-(b.x + b.width / 2)} ${-(b.y + b.height / 2)})`);
  }
}'''


async def render(page, markup, w, h, out):
    await page.set_viewport_size({'width': w, 'height': h})
    await page.set_content(f'<html><head><style>{FONT_CSS}{WORDMARK_CSS}</style></head><body style="margin:0;background:transparent">{markup}</body></html>')
    if 'class="fit"' in markup:
        await page.evaluate(FIT_JS)
    out.parent.mkdir(parents=True, exist_ok=True)
    await page.screenshot(path=str(out), omit_background=True, clip={'x': 0, 'y': 0, 'width': w, 'height': h})


async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        page = await browser.new_page()
        for app, a in APPS.items():
            res = ROOT / 'packages' / app / 'android/app/src/main/res'
            for name, d in DENSITIES.items():
                legacy, fg = round(48 * d), round(108 * d)
                # Drawn at 108 units, rendered at the density's pixel size.
                for kind, size, file in [('square', legacy, 'ic_launcher.png'), ('round', legacy, 'ic_launcher_round.png'), ('foreground', fg, 'ic_launcher_foreground.png')]:
                    await render(page, svg(app, kind, px=size), size, size, res / f'mipmap-{name}' / file)
            for splash in sorted(res.glob('drawable*/splash.png')):
                import struct
                w, h = struct.unpack('>II', splash.read_bytes()[16:24])
                await render(page, svg(app, 'splash', w, h), w, h, splash)
            (res / 'values/ic_launcher_background.xml').write_text(
                f'<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">{a["bg"].upper()}</color>\n</resources>\n')
            # A favicon for the web page, and a preview to look at.
            (HERE / f'{app}-icon.svg').write_text(svg(app, 'square'))
            await render(page, svg(app, 'square', px=512), 512, 512, HERE / f'{app}-icon.png')
        await browser.close()


asyncio.run(main())
