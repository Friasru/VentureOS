"""Copy a Studio recording into rec_v5/, find the white sync flash, record the take in takes_v5.json.
Usage: python ingest_take.py <capture_dir> <recording_id> <take> "<director log>"
"""
import json, re, shutil, subprocess, sys
from pathlib import Path

CLIPS = Path(__file__).resolve().parent
REC = CLIPS.parent / "rec_v5"
src, rid, take, log = Path(sys.argv[1]), sys.argv[2], sys.argv[3], sys.argv[4]
shutil.copy(src / f"{rid}.mp4", REC / f"{rid}.mp4")
shutil.copy(src / "pts.json", REC / f"pts_{rid}.json")
err = subprocess.run(["ffmpeg", "-hide_banner", "-i", str(REC / f"{rid}.mp4"), "-t", "4", "-vf",
                      "signalstats,metadata=print:key=lavfi.signalstats.YAVG", "-f", "null", "-"],
                     capture_output=True, text=True).stderr
frames = [(float(t), float(y)) for t, y in re.findall(r"pts_time:([\d.]+).*?\n.*?YAVG=([\d.]+)", err)]
white = [i for i, (t, y) in enumerate(frames) if y > 200]
assert white and white[-1] - white[0] + 1 == len(white), ("flash not found or split", white)
flash_end = frames[white[-1] + 1][0]  # first frame after the flash = director T0
takes = json.loads((CLIPS / "takes_v5.json").read_text())
takes[take] = {"rec": rid, "flash_end": round(flash_end, 3), "log": log}
(CLIPS / "takes_v5.json").write_text(json.dumps(takes, indent=1))
print(take, rid, "flash", frames[white[0]][0], "-", frames[white[-1]][0], "end", flash_end)
