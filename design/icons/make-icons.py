"""
Builds the Android launcher icons, splash screens and web favicons for both PianOMG apps from the
emblem drawings beside this script (*.svgfrag, in a 680-wide drawing space), using a headless
Chromium through Playwright:  python3 design/icons/make-icons.py

KeyQuest (packages/drill-lab): a dark steel shield with a gold-inlaid quaver, on #16161d.
PianOMG (packages/practice-app): falling notes onto piano keys, on white.
"""
import asyncio, base64, pathlib
from playwright.async_api import async_playwright

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent.parent
APPS = {
    'drill-lab': {'emblem': 'keyquest-emblem.svgfrag', 'centre': (550, 111), 'height': 114, 'bg': '#16161d'},
    'practice-app': {'emblem': 'practice-emblem.svgfrag', 'centre': (580, 98), 'height': 96, 'bg': '#ffffff'},
}
DENSITIES = {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}


def svg(app, kind, w=108, h=108, px=None):
    """kind: foreground (adaptive, transparent), square (legacy), round (legacy), splash.
    Drawn in a w x h space; `px` renders it at that many pixels wide (default w)."""
    a = APPS[app]
    emblem = (HERE / a['emblem']).read_text()
    cx, cy = a['centre']
    # How tall the emblem is, as a share of the icon: adaptive icons are cropped to the middle 66 of 108.
    share = {'foreground': 0.56, 'square': 0.74, 'round': 0.66, 'splash': 0.3}[kind]
    scale = share * min(w, h) / a['height']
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
            f'<g transform="translate({w / 2} {h / 2}) scale({scale}) translate({-cx} {-cy})">{emblem}</g></svg>')


async def render(page, markup, w, h, out):
    await page.set_viewport_size({'width': w, 'height': h})
    await page.set_content(f'<html><body style="margin:0;background:transparent">{markup}</body></html>')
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
