"""Build promo_v4.mp4: v3 edit re-recorded with the recolored generic avatar (green sweater, charcoal legs).
Reuses v1 narration.wav, v1 shot timing (clips/timeline.json) and captions_v2.ass (word cards at y=1400).
Source ranges and crop paths: clips_v4/shots_v4.json (recordings in rec_v4/, 2384x1168).
Usage: python build_promo_v4.py preview   -> clips_v4/preview_*.png (crop boxes on 5 source frames per shot)
       python build_promo_v4.py           -> clips_v4/v4_shotXX.mp4, promo_v4.mp4, still_v4_*.png, timeline_v4.json
Does not touch promo.mp4, promo_v2.mp4, promo_v3.mp4, narration.wav or the caption files.
"""
import json, subprocess, sys
from pathlib import Path

OUT = Path("C:/Users/alber/VentureOS/work/videos/snowcap-frost-chime")
REC, CLIPS = OUT / "rec_v4", OUT / "clips_v4"
FPS, W, H, CW = 30, 2384, 1168, 657  # v4 recordings are 2384x1168; 657x1168 is the 9:16 column

tl = json.load(open(OUT / "clips/timeline.json"))
v1 = {s["shot"]: s for s in tl["shots"]}
shots = json.load(open(CLIPS / "shots_v4.json"))
# v2 merges v1 shots 9+10 into one take; every v2 shot runs until the next v2 shot's v1 start
# entries with an explicit "frames" split one v1 shot into several takes
acc = 0
for i, s in enumerate(shots):
    nxt = shots[i + 1]["shot"] if i + 1 < len(shots) else None
    if "frames" not in s:
        s["frames"] = sum(v1[k]["frames"] for k in v1 if k >= s["shot"] and (nxt is None or k < nxt))
    s["dur"] = s["frames"] / FPS
    s["start"] = round(acc / FPS, 3)
    acc += s["frames"]
for s in shots:
    s["tag"] = f"{int(s['shot']):02d}" + ("b" if s["shot"] % 1 else "")
assert sum(s["frames"] for s in shots) == 1645 == sum(v["frames"] for v in v1.values())


def rec_len(name):
    out = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=duration",
                          "-of", "csv=p=0", str(REC / f"{name}.mp4")], capture_output=True, text=True, check=True)
    return float(out.stdout.split()[0])


for s in shots:  # source range must lie inside the recording
    assert s["src"] >= 0 and s["src"] + s["dur"] <= rec_len(s["rec"]) + 1e-3, (s["shot"], s["src"], s["dur"])


def xexpr(s):
    """Crop centre path: [x0, x1] linear, or [x0, xmid, x1] two linear legs."""
    for x in s["x"]:
        assert CW / 2 <= x <= W - CW / 2, (s["shot"], x)
    d = s["dur"]
    if len(s["x"]) == 2:
        x0, x1 = s["x"]
        return f"{x0 - CW / 2:.0f}+({x1 - x0})*t/{d:.3f}"
    x0, xm, x1 = s["x"]
    h = d / 2
    return (f"if(lt(t,{h:.3f}),{x0 - CW / 2:.0f}+({xm - x0})*t/{h:.3f},"
            f"{xm - CW / 2:.0f}+({x1 - xm})*(t-{h:.3f})/{h:.3f})")


def xat(s, f):
    x = s["x"]
    if len(x) == 2:
        return x[0] + (x[1] - x[0]) * f
    return x[0] + (x[1] - x[0]) * f * 2 if f < 0.5 else x[1] + (x[2] - x[1]) * (f - 0.5) * 2


if len(sys.argv) > 1 and sys.argv[1] == "preview":
    for s in shots:
        tiles = []
        for k, f in enumerate((0.02, 0.25, 0.5, 0.75, 0.98)):
            t = s["src"] + s["dur"] * f
            x = xat(s, f) - CW / 2
            p = CLIPS / f"_p{s['tag']}_{k}.png"
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", f"{t:.3f}", "-i", str(REC / f"{s['rec']}.mp4"),
                            "-map", "0:v:0", "-frames:v", "1", "-vf",
                            f"drawbox=x={x:.0f}:y=0:w={CW}:h={H}:color=red:t=8,scale=596:-1", str(p)], check=True)
            tiles.append(p)
        subprocess.run(["ffmpeg", "-v", "error", "-y", *sum([["-i", str(p)] for p in tiles], []),
                        "-filter_complex", "hstack=5", str(CLIPS / f"preview_{s['tag']}.png")], check=True)
        for p in tiles:
            p.unlink()
    sys.exit()

clips = []
for s in shots:
    clip = CLIPS / f"v4_shot{s['tag']}.mp4"
    vf = (f"fps={FPS},crop={CW}:{H}:'{xexpr(s)}':0,scale=1080:1920:flags=lanczos,setsar=1,"
          f"tpad=stop_mode=clone:stop_duration=1,format=yuv420p")  # tpad only guards a missing last frame
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", f"{s['src']:.3f}", "-i", str(REC / f"{s['rec']}.mp4"),
                    "-map", "0:v:0", "-an", "-vf", vf, "-frames:v", str(s["frames"]), "-c:v", "libx264",
                    "-preset", "medium", "-crf", "17", "-r", str(FPS), str(clip)], check=True)
    n = subprocess.run(["ffprobe", "-v", "error", "-count_frames", "-select_streams", "v:0", "-show_entries",
                        "stream=nb_read_frames", "-of", "csv=p=0", str(clip)], capture_output=True, text=True)
    assert int(n.stdout.strip()) == s["frames"], (clip.name, n.stdout, s["frames"])
    clips.append(clip)
(CLIPS / "list.txt").write_text("".join(f"file '{c.as_posix()}'\n" for c in clips))

subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", "clips_v4/list.txt",
                "-i", "narration.wav", "-vf", "ass=captions_v2.ass", "-map", "0:v", "-map", "1:a",
                "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p", "-r", str(FPS),
                "-c:a", "aac", "-b:a", "160k", "-ar", "48000", "-shortest", "-movflags", "+faststart",
                "promo_v4.mp4"], check=True, cwd=OUT)

for name, t in (("hook_1s", 1.0), ("middle_27s", 27.0), ("payoff_44s", 44.0), ("end_50s", 50.0)):
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", str(t), "-i", "promo_v4.mp4", "-frames:v", "1",
                    f"still_v4_{name}.png"], check=True, cwd=OUT)

log = [dict(shot=s["shot"], what=s["what"], recording=s["rec"], src_start=round(s["src"], 2),
            src_end=round(s["src"] + s["dur"], 2), crop_x=s["x"], edit_start=s["start"],
            edit_end=round(s["start"] + s["dur"], 2), frames=s["frames"]) for s in shots]
json.dump(log, open(CLIPS / "timeline_v4.json", "w"), indent=1)
for r in log:
    print(r)
