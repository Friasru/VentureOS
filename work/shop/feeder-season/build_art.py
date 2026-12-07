"""Builds the Feeder Season (a) artwork and mockup SVGs from hand-placed points.

One unbroken wobbly line (Catmull-Rom through jittered points) + three snow dots.
Run: python build_art.py   (writes art.svg, art_light.svg, mockup_mug.svg, mockup_tee.svg next to this file)
"""
import math
import random
import re
from pathlib import Path

HERE = Path(__file__).parent
DARK, LIGHT = "#2B2A28", "#F1EADB"  # the only inks: charcoal for light blanks, bone for dark blanks
STROKE_DARK, STROKE_LIGHT = 16, 18  # viewBox units (1000 wide); light line slightly heavier per brief

# Hand-placed route, bird facing left, viewBox 0 0 1000 1200, y down. Body is a puffed ball centred at C.
# Angles: 90 = bottom, 180 = left (chest/beak side), 270 = top, 0 = right (tail side).
C, R = (565, 680), 225   # body, puffed belly low
H, HR = (425, 482), 118   # head, overlapping the body's upper left


def on(theta, r=R, c=C):
    t = math.radians(theta)
    return (c[0] + r * math.cos(t), c[1] + r * math.sin(t))


def arc(t0, t1, r=R, c=C, step=12):
    n = max(1, round(abs(t1 - t0) / step))
    return [on(t0 + (t1 - t0) * i / n, r, c) for i in range(1, n + 1)]


def head(theta, r=HR):
    return on(theta, r, H)


EYE = head(213, HR - 20)  # pigtail loop hanging just inside the forehead line
EYE_LOOP = [on(213 + a, 17, EYE) for a in (0, 60, 120, 180, 240, 300, 360)]
FL, BL = on(106), on(76)  # where the short legs meet the belly
TWIG_Y = 935
ROUTE = (
    [(70, TWIG_Y + 12), (200, TWIG_Y + 8), (330, TWIG_Y + 3)]             # twig, left part
    + [(FL[0] + 4, TWIG_Y)] * 2 + [FL] * 2                                # front leg up (sharp joints)
    + arc(106, 180)                                                        # puffed chest
    + arc(150, 183, HR, H)                                                 # throat
    + [head(193, HR + 40)] * 2 + [head(203)]                               # short beak, sharp tip
    + [head(208)] + EYE_LOOP + [head(222)]                                 # small eye loop off the forehead
    + arc(222, 316, HR, H)                                                 # crown
    + arc(266, 378)                                                        # nape into round back, to tail base
    + [(C[0] + R + 105, C[1] + 175)] * 2                                    # tail tip, sharp
    + [on(36, R * 0.98)] * 2                                               # tail underside back to body
    + arc(36, 76) + [BL] * 2                                               # belly
    + [(BL[0] + 3, TWIG_Y - 4)] * 2                                        # back leg down
    + [(700, TWIG_Y - 8), (800, TWIG_Y - 16), (880, TWIG_Y - 30), (935, TWIG_Y - 62), (960, TWIG_Y - 96)]  # twig tip lifts
)
DOTS = [(205, 300), (650, 250), (875, 430)]
DOT_R = 20


def wobble_path(points, seed=7, amp=3.0):
    rnd, jit = random.Random(seed), {}
    for pt in points:  # same jitter for repeated points so sharp corners stay clean
        jit.setdefault(pt, (pt[0] + rnd.uniform(-amp, amp), pt[1] + rnd.uniform(-amp, amp)))
    p = [jit[pt] for pt in points]
    p = [p[0]] + p + [p[-1]]
    d = [f"M{p[1][0]:.1f},{p[1][1]:.1f}"]
    for i in range(1, len(p) - 2):
        if p[i] == p[i + 1]:
            continue  # repeated point = sharp corner; skip the zero-length segment
        (x0, y0), (x1, y1), (x2, y2), (x3, y3) = p[i - 1], p[i], p[i + 1], p[i + 2]
        d.append(f"C{x1 + (x2 - x0) / 6:.1f},{y1 + (y2 - y0) / 6:.1f} "
                 f"{x2 - (x3 - x1) / 6:.1f},{y2 - (y3 - y1) / 6:.1f} {x2:.1f},{y2:.1f}")
    return " ".join(d)


def art_group(ink, stroke):
    dots = "".join(f'<circle cx="{x}" cy="{y}" r="{DOT_R}" fill="{ink}"/>' for x, y in DOTS)
    return (f'<path d="{wobble_path(ROUTE)}" fill="none" stroke="{ink}" stroke-width="{stroke}" '
            f'stroke-linecap="round" stroke-linejoin="round"/>{dots}')


def art_svg(ink, stroke):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1200" width="4500" height="5400">'
            f'{art_group(ink, stroke)}</svg>\n')


def symbol(sid, ink, stroke):
    return f'<symbol id="{sid}" viewBox="0 0 1000 1200">{art_group(ink, stroke)}</symbol>'


LABEL = ('<text x="600" y="1170" text-anchor="middle" font-family="Arial, sans-serif" font-size="30" '
         'fill="#6b6b6b">illustrative mockup</text>')


def mockup_mug():
    # 11 oz mug front + flat wrap layout (bird on both sides of the handle). Proportions approximate.
    return ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 1200" width="1200" height="1200">'
            f'<defs>{symbol("a", DARK, STROKE_DARK)}</defs>'
            '<rect width="1200" height="1200" fill="#EDE6DA"/>'
            '<path d="M790,250 C930,250 930,560 790,560" fill="none" stroke="#FFFFFF" stroke-width="46"/>'
            '<path d="M790,250 C930,250 930,560 790,560" fill="none" stroke="#D9D2C6" stroke-width="46" opacity="0.25"/>'
            '<rect x="330" y="140" width="480" height="560" rx="26" fill="#FFFFFF"/>'
            '<ellipse cx="570" cy="140" rx="240" ry="20" fill="#F4F1EC" stroke="#D9D2C6" stroke-width="3"/>'
            '<use href="#a" x="410" y="230" width="320" height="384"/>'
            '<rect x="150" y="790" width="900" height="330" fill="#FFFFFF" stroke="#C9C1B3" stroke-width="3" stroke-dasharray="10 8"/>'
            '<use href="#a" x="235" y="815" width="250" height="300"/>'
            '<use href="#a" x="715" y="815" width="250" height="300"/>'
            '<text x="600" y="775" text-anchor="middle" font-family="Arial, sans-serif" font-size="24" fill="#6b6b6b">'
            'flat wrap layout (one bird each side of handle)</text>'
            f'{LABEL}</svg>\n')


TEE = ('M-260,-330 L-120,-370 C-80,-320 80,-320 120,-370 L260,-330 L380,-170 L280,-100 L240,-150 '
       'L240,370 L-240,370 L-240,-150 L-280,-100 L-380,-170 Z')


def tee(cx, colour, sym):
    # Left chest = wearer's left = viewer's right. Art about 3.75 in on a ~20 in wide body.
    return (f'<g transform="translate({cx},560)"><path d="{TEE}" fill="{colour}"/>'
            f'<path d="M-120,-370 C-80,-320 80,-320 120,-370" fill="none" stroke="#000" stroke-opacity="0.15" stroke-width="6"/>'
            f'<use href="#{sym}" x="70" y="-250" width="100" height="120"/></g>')


def mockup_tee():
    return ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 1200" width="1200" height="1200">'
            f'<defs>{symbol("d", DARK, STROKE_DARK)}{symbol("l", LIGHT, STROKE_LIGHT)}</defs>'
            '<rect width="1200" height="1200" fill="#F3F0EA"/>'
            '<g transform="scale(0.62) translate(80,40)">'
            f'{tee(420, "#E9E1D0", "d")}{tee(1250, "#4B5A3C", "l")}</g>'
            '<rect x="175" y="720" width="270" height="270" rx="135" fill="#E9E1D0" stroke="#C9C1B3" stroke-width="3"/>'
            '<use href="#d" x="210" y="745" width="200" height="240"/>'
            '<rect x="755" y="720" width="270" height="270" rx="135" fill="#4B5A3C" stroke="#C9C1B3" stroke-width="3"/>'
            '<use href="#l" x="790" y="745" width="200" height="240"/>'
            '<text x="310" y="1040" text-anchor="middle" font-family="Arial, sans-serif" font-size="26" fill="#6b6b6b">bone tee, charcoal line (close-up)</text>'
            '<text x="890" y="1040" text-anchor="middle" font-family="Arial, sans-serif" font-size="26" fill="#6b6b6b">olive tee, bone line (close-up)</text>'
            f'{LABEL}</svg>\n')


def check(svg):
    paths = re.findall(r'<path d="([^"]+)"[^>]*stroke-width="1[68]"', svg)
    assert len(paths) == 1, "art must be exactly one line"
    assert paths[0].count("M") == 1 and "Z" not in paths[0], "line must be unbroken and open"
    assert svg.count("<circle") == 3, "exactly three snow dots"
    assert "<image" not in svg and "<text" not in svg, "no raster, no text in print art"
    assert len(set(re.findall(r'#[0-9A-Fa-f]{6}', svg))) == 1, "one ink only"


if __name__ == "__main__":
    for name, ink, stroke in (("art.svg", DARK, STROKE_DARK), ("art_light.svg", LIGHT, STROKE_LIGHT)):
        s = art_svg(ink, stroke)
        check(s)
        (HERE / name).write_text(s)
    (HERE / "mockup_mug.svg").write_text(mockup_mug())
    (HERE / "mockup_tee.svg").write_text(mockup_tee())
    print("ok: wrote art.svg, art_light.svg, mockup_mug.svg, mockup_tee.svg")
