"""Build promo_v5.mp4 (Snowcap Frost Chime), first promo under the 2026-12-04 production standard.

Stages:
  python build_promo_v5.py narration -> narration_v5.wav, captions_v5.ass, clips_v5/narration_v5.json (sentence spans)
  python build_promo_v5.py preview   -> clips_v5/preview_XX.png (3 frames per shot from the source recording)
  python build_promo_v5.py           -> clips_v5/v5_shotXX.mp4, promo_v5_silent.mp4 (captions burned, no audio)
Then: python scripts/audio/mix_audio.py work/videos/snowcap-frost-chime/cues_v5.json -> promo_v5.mp4

Inputs: narration_v5.txt, narration_v5_parts/t_sNN.wav (TTS, silence-trimmed), narration_v5_parts/words.json
(SAPI word offsets), clips_v5/shots_v5.json (recordings in rec_v5/ with a white sync flash at each take's t=0).
Does not touch promo.mp4, promo_v2/v3/v4.mp4, narration.wav or older caption files.
"""
import json, re, subprocess, sys, wave
from pathlib import Path

OUT = Path("C:/Users/alber/VentureOS/work/videos/snowcap-frost-chime")
PARTS, REC, CLIPS = OUT / "narration_v5_parts", OUT / "rec_v5", OUT / "clips_v5"
FPS = 30

sentences = [l.strip() for l in (OUT / "narration_v5.txt").read_text(encoding="utf-8").splitlines() if l.strip()]
assert len(sentences) == 21
LEAD, TAIL = 0.15, 2.0
GAPS = {1: .6, 2: .45, 3: .9, 4: .4, 5: .35, 6: .3, 7: .6, 8: .9, 9: .5, 10: .45, 11: .45, 12: .8, 13: 1.6,
        14: 1.1, 15: .9, 16: .6, 17: .4, 18: 1.3, 19: .5, 20: .45}  # pause after sentence N (riser before 14, chime after)


def ts(s):
    cs = int(round(s * 100))
    return f"{cs // 360000}:{cs // 6000 % 60:02d}:{cs // 100 % 60:02d}.{cs % 100:02d}"


def narration():
    rate, pcm, spans, t = 22050, bytearray(), [], LEAD
    pcm += b"\x00\x00" * int(round(LEAD * rate))
    for i in range(1, 22):
        with wave.open(str(PARTS / f"t_s{i:02d}.wav")) as w:
            assert w.getframerate() == rate and w.getnchannels() == 1 and w.getsampwidth() == 2
            frames = w.readframes(w.getnframes())
        start = len(pcm) / 2 / rate  # sample-exact start, no float drift
        spans.append((start, start + len(frames) / 2 / rate))
        pcm += frames
        pcm += b"\x00\x00" * int(round((TAIL if i == 21 else GAPS[i]) * rate))
    total = len(pcm) / 2 / rate
    with wave.open(str(OUT / "narration_v5.wav"), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(rate); w.writeframes(bytes(pcm))

    # captions: one word per card. SAPI SpeakProgress offsets overrun the audio by 0.1-0.7 s, so only their relative
    # spacing is used: rescaled so word 1 starts at the sentence start and the last word (0.07 s per letter) ends at its end
    words_json = {d["file"]: d["words"] for d in json.loads((PARTS / "words.json").read_text(encoding="utf-8-sig"))}
    cards = []
    for i, ((a, b), s) in enumerate(zip(spans, sentences), 1):
        ws = words_json[f"s{i:02d}"]
        assert [w[1] for w in ws] == [re.sub(r"[.,?]", "", x) for x in s.split()], (i, ws)
        first, last = ws[0][0], ws[-1][0]
        k = ((b - a) - 0.07 * len(ws[-1][1])) / (last - first) if len(ws) > 1 else 0
        starts = [max(a, a + (w[0] - first) * k - 0.04) for w in ws]  # 40 ms early: cards should not trail the voice
        assert all(x < y for x, y in zip(starts, starts[1:])) and starts[-1] < b, (i, starts, b)
        for k in range(1, len(starts)):  # every card on screen >= 0.15 s: push later starts (clamped to the sentence)
            starts[k] = max(starts[k], starts[k - 1] + 0.15)
        assert starts[-1] + 0.15 <= b + 0.12, (i, starts, b)
        for k, (st, w) in enumerate(zip(starts, s.split())):
            end = starts[k + 1] if k + 1 < len(starts) else b + 0.12
            cards.append((st, end, re.sub(r"[.,]", "", w)))
    events = [f"Dialogue: 0,{ts(a)},{ts(b)},Word,,0,0,0,,{{\\an5\\pos(540,1400)\\fscx85\\fscy85\\t(0,80,\\fscx100\\fscy100)}}{w}"
              for a, b, w in cards]
    note_start = spans[18][0]
    events.append(f"Dialogue: 1,{ts(note_start)},{ts(total)},Note,,0,0,0,,{{\\an2\\pos(540,1840)}}Made in Roblox. Synthetic (TTS) voice.")
    assert len(cards) == sum(len(s.split()) for s in sentences)
    (OUT / "captions_v5.ass").write_text("""[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
WrapStyle: 2
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Word,Arial Black,112,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,9,0,5,40,40,0,1
Style: Note,Arial,38,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,3,0,2,40,40,0,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
""" + "\n".join(events) + "\n", encoding="utf-8")
    json.dump(dict(total=total, spans=spans, words=[c[:2] for c in cards]), open(CLIPS / "narration_v5.json", "w"), indent=1)
    for i, (a, b) in enumerate(spans, 1):
        print(f"s{i:02d} {a:6.2f}-{b:6.2f}  {sentences[i - 1]}")
    print("total", round(total, 3), "cards", len(cards))


if __name__ == "__main__" and sys.argv[1:] == ["narration"]:
    narration()
    sys.exit()

# --- picture: rolled-camera recordings -> 1080x1920 shots ---
# Recordings are 2112x1168 with the camera rolled 90 deg: transpose=2 (90 deg CCW) makes them 1168x2112 upright;
# a centred 1168x2076 crop is 9:16. Shot n starts at flash_end + director log offset + LAG in the recording.
LAG = 0.10  # skip the first frames after a cut in the director (render lags the camera switch by 1-2 frames)
VF_ROT = "transpose=2,crop=1168:2076:0:18,scale=1080:1920:flags=lanczos,setsar=1"
shots = json.load(open(CLIPS / "shots_v5.json"))
takes = json.load(open(CLIPS / "takes_v5.json"))
# grade: lantern-off and lantern-on takes rendered the avatar as two different-looking characters; per-channel power
# curves (clips_v5/grade_v5.json) pull both toward the HumanoidDescription colours. ["off", t, "on"] switches at t s.
GRADE = json.load(open(CLIPS / "grade_v5.json"))


def lut(k):
    return "lutrgb=" + ":".join(f"{c}='clip(255*{kk}*pow(val/255\\,{pw})\\,0\\,255)'" for c, (pw, kk) in zip("rgb", GRADE[k]))


def graded(g):
    if isinstance(g, str):
        return lut(g)
    a, t, b = g
    return f"split[ga][gb];[ga]{lut(a)}[ga2];[gb]{lut(b)}[gb2];[ga2][gb2]overlay=enable='gte(t\\,{t})'"
start = 0.0
for s in shots:
    s["start"] = start
    s["frames"] = int(round(s["end"] * FPS)) - int(round(start * FPS))
    start = s["end"]
    t = takes.get(s["take"])
    if t:
        log = dict((int(k), float(v)) for k, v in (x.split("=") for x in t["log"].split()))
        s["rec"], s["src"] = t["rec"], t["flash_end"] + log[s["shot"]] + LAG
        s["tag"] = f"{s['shot']:02d}"


def rec_path(s):
    return REC / f"{s['rec']}.mp4"


if __name__ == "__main__" and sys.argv[1:2] == ["preview"]:
    only = set(int(x) for x in sys.argv[2:])
    for s in shots:
        if "rec" not in s or (only and s["shot"] not in only):
            continue
        tiles = []
        for k, f in enumerate((0.03, 0.35, 0.65, 0.97)):
            tp = CLIPS / f"_p{s['tag']}_{k}.png"
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", f"{s['src'] + s['frames'] / FPS * f:.3f}", "-i", str(rec_path(s)),
                            "-frames:v", "1", "-vf", VF_ROT + ",scale=270:480", str(tp)], check=True)
            tiles.append(tp)
        subprocess.run(["ffmpeg", "-v", "error", "-y", *sum([["-i", str(t)] for t in tiles], []),
                        "-filter_complex", "hstack=4", str(CLIPS / f"preview_{s['tag']}.png")], check=True)
        for t in tiles:
            t.unlink()
    sys.exit()

if __name__ == "__main__" and sys.argv[1:] == []:
    nar = json.load(open(CLIPS / "narration_v5.json"))
    assert sum(s["frames"] for s in shots) == int(round(51.25 * FPS)) and abs(nar["total"] - 51.25) < 0.01
    clips = []
    for s in shots:
        clip = CLIPS / f"v5_shot{s['tag']}.mp4"
        dur = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(rec_path(s))],
                             capture_output=True, text=True, check=True).stdout
        assert s["src"] + s["frames"] / FPS <= float(dur), (s["shot"], s["src"], dur)
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", f"{s['src']:.3f}", "-i", str(rec_path(s)), "-map", "0:v:0", "-an",
                        "-vf", f"fps={FPS}," + VF_ROT + "," + graded(s["grade"]) + ",format=yuv420p", "-frames:v", str(s["frames"]),
                        "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-r", str(FPS), str(clip)], check=True)
        n = subprocess.run(["ffprobe", "-v", "error", "-count_frames", "-select_streams", "v:0", "-show_entries",
                            "stream=nb_read_frames", "-of", "csv=p=0", str(clip)], capture_output=True, text=True).stdout
        assert int(n) == s["frames"], (clip.name, n, s["frames"])
        clips.append(clip)
    (CLIPS / "list.txt").write_text("".join(f"file '{c.as_posix()}'\n" for c in clips))
    # picture-only cut with captions burned in (relative ass path avoids the C: colon in the filter)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", "clips_v5/list.txt",
                    "-vf", "ass=captions_v5.ass", "-an", "-c:v", "libx264", "-preset", "medium", "-crf", "19",
                    "-pix_fmt", "yuv420p", "-r", str(FPS), "-movflags", "+faststart", "promo_v5_silent.mp4"], check=True, cwd=OUT)
    log = [dict(shot=s["shot"], take=s["take"], recording=s["rec"], src_start=round(s["src"], 3),
                edit_start=s["start"], edit_end=s["end"], frames=s["frames"], what=s["what"], sfx=s["sfx"]) for s in shots]
    json.dump(log, open(CLIPS / "timeline_v5.json", "w"), indent=1)
    print("wrote promo_v5_silent.mp4,", sum(s["frames"] for s in shots), "frames")
