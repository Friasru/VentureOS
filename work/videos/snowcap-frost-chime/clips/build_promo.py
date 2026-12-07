"""Build the snowcap-frost-chime draft promo: narration.wav, captions.ass, shot clips, promo.mp4."""
import json, re, subprocess, wave
from pathlib import Path

OUT = Path("C:/Users/alber/VentureOS/work/videos/snowcap-frost-chime")
PARTS = OUT / "narration_parts"
B = Path("C:/Users/alber/VentureOS/work/roblox-builds")
SNOW = B / "snowcap-frost-chime/play_snowfall_during_flurry.png"      # 1920x947, HUD x<310 y<265
GLOW = B / "snowcap-frost-chime/play_glow_closeup_during_flurry.png"  # 1920x1067, HUD x<345 y<295
BEFORE = B / "snowcap-frost-chime/play_beside_lantern_before_ring.png"  # 1920x1067, HUD x<345 y<295
EDIT = B / "snowcap-frost-chime/edit_closeup_lantern_trigger.png"     # 1920x888, no HUD
LOWANG = B / "cozy-prop-smoke-test/closeup_lowangle_base.png"         # 1280x592 picture inside 1920x888 black pad

sentences = [l.strip() for l in (OUT / "narration.txt").read_text(encoding="utf-8").splitlines() if l.strip()]
assert len(sentences) == 21

LEAD, GAP, BEAT_GAP, TAIL = 0.25, 0.45, 0.9, 1.6
beat_ends = {1, 3, 8, 13, 18}   # 1-based sentence numbers that close a beat
big_pause = {13: 1.3}           # dramatic pause before "He rang it."

# 1) narration.wav: trimmed sentence wavs joined with fixed gaps -> exact sentence spans
rate = 22050
pcm, spans, t = bytearray(), [], 0.0
def silence(sec):
    return b"\x00\x00" * int(round(sec * rate))
pcm += silence(LEAD); t = LEAD
for i in range(1, 22):
    with wave.open(str(PARTS / f"t_s{i:02d}.wav")) as w:
        assert w.getframerate() == rate and w.getnchannels() == 1 and w.getsampwidth() == 2
        frames = w.readframes(w.getnframes())
    dur = len(frames) / 2 / rate
    spans.append((t, t + dur))
    pcm += frames; t += dur
    gap = TAIL if i == 21 else big_pause.get(i, BEAT_GAP if i in beat_ends else GAP)
    pcm += silence(gap); t += gap
total = len(pcm) / 2 / rate
with wave.open(str(OUT / "narration.wav"), "wb") as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(rate); w.writeframes(bytes(pcm))

# 2) captions.ass: one word per card, time split by word length inside each sentence span
def ts(s):
    cs = int(round(s * 100)); return f"{cs//360000}:{cs//6000%60:02d}:{cs//100%60:02d}.{cs%100:02d}"
events, n_words = [], 0
for (a, b), s in zip(spans, sentences):
    words = [re.sub(r"[.,]", "", x) for x in s.split()]
    total_len = sum(len(x) + 2 for x in words)  # +2 so short words still get screen time
    cur = a
    for k, wd in enumerate(words):
        end = b if k == len(words) - 1 else cur + (b - a) * (len(wd) + 2) / total_len
        events.append(f"Dialogue: 0,{ts(cur)},{ts(end)},Word,,0,0,0,,{{\\an5\\pos(540,1200)}}{wd}")
        cur = end; n_words += 1
note_start = spans[18][0]
events.append(f"Dialogue: 1,{ts(note_start)},{ts(total)},Note,,0,0,0,,{{\\an2\\pos(540,1840)}}Made in Roblox. Synthetic (TTS) voice.")
assert n_words == sum(len(s.split()) for s in sentences)
ass = f"""[Script Info]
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
""" + "\n".join(events) + "\n"
(OUT / "captions.ass").write_text(ass, encoding="utf-8")

# 3) shots: (first sentence number, source, crop w:h:x:y, motion)
# crops are 9:16 and stay right of / below the HUD boxes
shots = [
    (1,  SNOW,   (533, 947, 700, 0),   "in"),     # hook: snow falling on avatar + lantern
    (2,  EDIT,   (400, 711, 755, 0),   "in"),     # rule: lantern head against sky
    (3,  EDIT,   (450, 800, 730, 88),  "down"),   # lantern rests: tilt down the post
    (4,  BEFORE, (420, 747, 830, 250), "in"),     # this is my friend (no snow)
    (6,  BEFORE, (600, 1067, 720, 0),  "out"),    # never seen the snow
    (8,  BEFORE, (360, 640, 860, 380), "left"),   # showed up right after: drift to lantern
    (9,  BEFORE, (500, 889, 760, 178), "in"),     # waited by the lantern
    (10, BEFORE, (340, 604, 860, 200), "up"),     # asked if broken: from his face up to the empty sky
    (12, EDIT,   (330, 587, 790, 120), "in"),     # forty five seconds: slow push on lantern
    (13, BEFORE, (330, 587, 870, 330), "in"),     # lantern woke up
    (14, GLOW,   (480, 853, 1040, 214), "in"),     # he rang it: lantern + snow
    (15, SNOW,   (450, 800, 720, 147), "up"),     # snow came down: tilt up = flakes fall
    (17, GLOW,   (600, 1067, 690, 0),  "in"),     # did not say a word
    (18, GLOW,   (420, 747, 750, 0),   "up"),     # just looked up: tilt to sky
    (19, SNOW,   (533, 947, 690, 0),   "out"),    # closing: pull back on snowy garden
]
FPS = 30
starts = [0.0] + [(spans[s - 2][1] + spans[s - 1][0]) / 2 for s, *_ in shots[1:]]
ends = starts[1:] + [total]
motions = {
    "in":   ("1+0.12*on/{N}", "iw/2-iw/zoom/2", "ih/2-ih/zoom/2"),
    "out":  ("1.14-0.14*on/{N}", "iw/2-iw/zoom/2", "ih/2-ih/zoom/2"),
    "up":   ("1.15", "iw/2-iw/zoom/2", "(ih-ih/zoom)*(1-on/{N})"),
    "down": ("1.15", "iw/2-iw/zoom/2", "(ih-ih/zoom)*on/{N}"),
    "left": ("1.15", "(iw-iw/zoom)*(1-on/{N})", "ih/2-ih/zoom/2"),
}
clip_dir = OUT / "clips"
shotlog, frame_total, clip_list = [], 0, []
for idx, ((s, src, (cw, ch, cx, cy), mo), a, b) in enumerate(zip(shots, starts, ends), 1):
    n = int(round(b * FPS)) - frame_total; frame_total += n  # frame-exact so clips sum to total
    z, x, y = (e.format(N=n) for e in motions[mo])
    vf = (f"crop={cw}:{ch}:{cx}:{cy},scale=2160:3840:flags=lanczos,setsar=1,"
          f"zoompan=z='{z}':x='{x}':y='{y}':d={n}:s=1080x1920:fps={FPS},format=yuv420p")
    clip = clip_dir / f"shot{idx:02d}.mp4"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(src), "-vf", vf, "-frames:v", str(n),
                    "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-r", str(FPS), str(clip)], check=True)
    clip_list.append(clip)
    shotlog.append(dict(shot=idx, src=src.name, crop=f"{cw}x{ch}+{cx}+{cy}", motion=mo,
                        start=round(a, 2), end=round(b, 2), frames=n, first_line=sentences[s - 1]))
(clip_dir / "list.txt").write_text("".join(f"file '{c.as_posix()}'\n" for c in clip_list))

# 4) final: concat clips, burn captions (relative path avoids the C: colon in the filter), add narration
subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", "clips/list.txt",
                "-i", "narration.wav", "-vf", "ass=captions.ass", "-map", "0:v", "-map", "1:a",
                "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p", "-r", str(FPS),
                "-c:a", "aac", "-b:a", "160k", "-ar", "48000", "-shortest", "-movflags", "+faststart",
                "promo.mp4"], check=True, cwd=OUT)

json.dump(dict(total=total, spans=spans, shots=shotlog), open(OUT / "clips/timeline.json", "w"), indent=1)
print("narration total", round(total, 3), "words", n_words)
for r in shotlog: print(r)
