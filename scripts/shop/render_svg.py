"""Rasterise an SVG print file to PNG with headless Microsoft Edge (installed on Windows 11; free, offline).

Usage: python scripts/shop/render_svg.py art.svg art.png [width] [height]
Default 4500x5400 (common print-on-demand shirt size), transparent background; add --opaque for mockups.
Self-check: --check
"""
import subprocess
import sys
import tempfile
from pathlib import Path

EDGE_PATHS = [r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe", r"C:\Program Files\Microsoft\Edge\Application\msedge.exe"]


def edge():
    for p in EDGE_PATHS:
        if Path(p).exists():
            return p
    raise FileNotFoundError("Microsoft Edge not found; install it or rasterise the SVG another way.")


def render(svg, png, width=4500, height=5400, transparent=True):
    svg, png = Path(svg).resolve(), Path(png).resolve()
    # Wrap in HTML so the SVG scales to the window. Print files need a transparent background (no white box on coloured blanks).
    html = svg.with_suffix(".render.html")
    bg = "transparent" if transparent else "#fff"
    html.write_text(f'<html><body style="margin:0;overflow:hidden;background:{bg}"><img src="{svg.name}" style="width:{width}px;height:{height}px;object-fit:contain"></body></html>')
    args = [edge(), "--headless", "--disable-gpu", "--hide-scrollbars", f"--screenshot={png}", f"--window-size={width},{height}"]
    if transparent:
        args.append("--default-background-color=00000000")
    try:
        subprocess.run([*args, html.as_uri()], check=True, capture_output=True, timeout=120)
    finally:
        html.unlink(missing_ok=True)
    if not png.exists():
        raise RuntimeError("Edge did not write the PNG")
    # Edge writes no pHYs chunk; print providers read DPI from it, so stamp 300 DPI.
    from PIL import Image
    with Image.open(png) as im:
        im.load()
        im.save(png, dpi=(300, 300))
    return png


def check():
    from PIL import Image
    with tempfile.TemporaryDirectory() as d:
        svg = Path(d) / "a.svg"
        svg.write_text('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 120"><circle cx="50" cy="60" r="30" fill="#2d5f3c"/></svg>')
        png = render(svg, Path(d) / "a.png", 500, 600)
        im = Image.open(png).convert("RGBA")
        assert im.size == (500, 600), im.size
        assert im.getpixel((250, 300))[3] == 255 and im.getpixel((250, 300))[:3] != (255, 255, 255), "artwork not drawn"
        assert im.getpixel((5, 5))[3] == 0, "background is not transparent"
        assert tuple(round(v) for v in Image.open(png).info["dpi"]) == (300, 300), "missing 300 DPI"
    print("ok: svg rendered 500x600")


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "--check":
        check()
    elif len(sys.argv) >= 3:
        rest = [a for a in sys.argv[3:] if a != "--opaque"]
        w = int(rest[0]) if rest else 4500
        h = int(rest[1]) if len(rest) > 1 else 5400
        print("wrote", render(sys.argv[1], sys.argv[2], w, h, transparent="--opaque" not in sys.argv))
    else:
        sys.exit(__doc__)
