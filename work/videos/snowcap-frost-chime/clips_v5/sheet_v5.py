"""Per-shot frame sheet: 3 frames per shot (15/50/85 %), 4 shots per row. Usage: python sheet_v5.py <video> <out.png>"""
import json, subprocess, sys
from pathlib import Path
c = Path(__file__).resolve().parent; video, out = sys.argv[1], sys.argv[2]
tl = json.load(open(c / "timeline_v5.json")); tiles = []
for s in tl:
    for k, f in enumerate((0.15, 0.5, 0.85)):
        t = s["edit_start"] + (s["edit_end"] - s["edit_start"]) * f
        p = c / f"_s{s['shot']:02d}_{k}.png"
        subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-ss", f"{t:.3f}", "-i", video, "-frames:v", "1", "-vf", "scale=180:320", str(p)], check=True)
        tiles.append(p)
pad = tiles + [tiles[-1]] * (-len(tiles) % 12); rows = []
for r in range(0, len(pad), 12):
    o = c / f"_row{r // 12}.png"
    subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", *sum([["-i", str(t)] for t in pad[r:r + 12]], []), "-filter_complex", "hstack=12", str(o)], check=True)
    rows.append(o)
subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", *sum([["-i", str(t)] for t in rows], []), "-filter_complex", f"vstack={len(rows)}", out], check=True)
for p in set(tiles) | set(rows): p.unlink()
