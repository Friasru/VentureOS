"""Mix a finished edit's soundtrack: narration + music bed (ducked under the voice) + ambience + timed SFX.

Usage:  python scripts/audio/mix_audio.py cues.json
        python scripts/audio/mix_audio.py --check      (self-test on a generated 6 s clip)

cues.json:
{
  "video": "work/videos/<slug>/promo_silent.mp4",   # picture; its own audio is ignored
  "narration": "work/videos/<slug>/narration.wav",   # optional
  "out": "work/videos/<slug>/promo.mp4",
  "music":    {"file": "assets/audio/music/cozy_lofi_80bpm.wav", "gain_db": -16, "duck": true,
               "fade_in": 0.5, "fade_out": 2.0, "start": 0},
  "ambience": [{"file": "assets/audio/ambience/snow_hush.wav", "gain_db": -24}],
  "sfx":      [{"file": "assets/audio/sfx/chime.wav", "at": 36.6, "gain_db": -6}],
  "loudness_lufs": -14
}
Relative paths are resolved against the repo root. Music and ambience loop to the video length. Output: H.264 copied from the input, AAC 48 kHz, loudness-normalised (two-pass: measure, linear gain, -2 dBFS limiter).
"""
import json
import subprocess
import sys
import tempfile
from pathlib import Path


def probe_duration(path):
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)],
                         capture_output=True, text=True, check=True).stdout.strip()
    return float(out)


ROOT = Path(__file__).resolve().parents[2]  # repo root: cue paths are repo-relative, whatever the working directory


def build_command(cues, base=ROOT, measured=None):
    video = base / cues["video"]
    dur = float(cues.get("duration") or probe_duration(video))
    inputs, filters, mix = ["-i", str(video)], [], []
    idx = 1

    def add_input(f, loop=False):
        nonlocal idx
        if loop:
            inputs.extend(["-stream_loop", "-1"])
        inputs.extend(["-i", str(base / f)])
        idx += 1
        return idx - 1

    voice = None
    if cues.get("narration"):
        n = add_input(cues["narration"])
        filters.append(f"[{n}:a]aresample=48000,aformat=channel_layouts=stereo,apad,atrim=0:{dur:.3f},asplit=2[voice][vkey]")
        voice = "voice"
        mix.append("[voice]")

    m = cues.get("music")
    if m:
        i = add_input(m["file"], loop=True)
        fi, fo, st = m.get("fade_in", 0.5), m.get("fade_out", 2.0), m.get("start", 0)
        chain = (f"[{i}:a]aresample=48000,aformat=channel_layouts=stereo,atrim=0:{dur - st:.3f},"
                 f"volume={m.get('gain_db', -16)}dB,afade=t=in:d={fi},afade=t=out:st={max(dur - st - fo, 0):.3f}:d={fo},"
                 f"adelay={int(st * 1000)}:all=1")
        if voice and m.get("duck", True):
            filters.append(chain + "[mraw]")
            filters.append("[mraw][vkey]sidechaincompress=threshold=0.03:ratio=8:attack=20:release=400[music]")
        else:
            filters.append(chain + "[music]")
        mix.append("[music]")
    elif voice:
        filters.append("[vkey]anullsink")

    for k, a in enumerate(cues.get("ambience", [])):
        i = add_input(a["file"], loop=True)
        filters.append(f"[{i}:a]aresample=48000,aformat=channel_layouts=stereo,atrim=0:{dur:.3f},volume={a.get('gain_db', -24)}dB,"
                       f"afade=t=in:d=1,afade=t=out:st={max(dur - 1.5, 0):.3f}:d=1.5[amb{k}]")
        mix.append(f"[amb{k}]")

    for k, s in enumerate(cues.get("sfx", [])):
        i = add_input(s["file"])
        filters.append(f"[{i}:a]aresample=48000,aformat=channel_layouts=stereo,volume={s.get('gain_db', -6)}dB,"
                       f"adelay={int(float(s['at']) * 1000)}:all=1[sfx{k}]")
        mix.append(f"[sfx{k}]")

    if not mix:
        raise ValueError("Nothing to mix: give narration, music, ambience or sfx.")
    lufs = cues.get("loudness_lufs", -14)
    # two-pass: measured=None -> analysis pass (prints loudnorm JSON); else one linear gain to the target, then a
    # -2 dBFS limiter for stray SFX peaks. Single-pass dynamic loudnorm undershot the target and overshot 0 dBTP
    # on a hook impact at t=0; loudnorm's own linear mode falls back to dynamic whenever a peak would pass TP.
    norm = (f"loudnorm=I={lufs}:TP=-1.5:LRA=11:print_format=json" if measured is None else
            f"volume={lufs - float(measured['input_i']):.2f}dB,alimiter=limit=0.794:attack=5:release=50:level=false")
    filters.append(f"{''.join(mix)}amix=inputs={len(mix)}:normalize=0:duration=longest,atrim=0:{dur:.3f},"
                   f"{norm},aresample=48000[mix]")
    if measured is None:
        return ["ffmpeg", "-hide_banner", "-nostats", *inputs, "-filter_complex", ";".join(filters),
                "-map", "[mix]", "-t", f"{dur:.3f}", "-f", "null", "-"]
    out = base / cues["out"]
    return ["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", *inputs, "-filter_complex", ";".join(filters),
            "-map", "0:v:0", "-map", "[mix]", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ar", "48000",
            "-t", f"{dur:.3f}", "-movflags", "+faststart", str(out)]


def measure(cues, base=ROOT):
    err = subprocess.run(build_command(cues, base), capture_output=True, text=True, check=True).stderr
    return json.loads(err[err.rindex("{"):err.rindex("}") + 1])


def integrated(path):
    err = subprocess.run(["ffmpeg", "-nostdin", "-hide_banner", "-i", str(path), "-af", "ebur128", "-f", "null", "-"],
                         capture_output=True, text=True).stderr
    return float(err.rsplit("I:", 1)[1].split("LUFS")[0])


def mix(cues_path):
    p = Path(cues_path)
    cues = json.loads(p.read_text())
    m, target = measure(cues), cues.get("loudness_lufs", -14)
    for _ in range(3):  # the limiter shaves peaks, so re-measure the output and correct the gain (max 2 corrections)
        subprocess.run(build_command(cues, measured=m), check=True)
        got = integrated(ROOT / cues["out"])
        if abs(got - target) <= 0.5:
            break
        m = {**m, "input_i": float(m["input_i"]) - (target - got)}
    print(f"integrated {got:.1f} LUFS (target {target})")
    print("wrote", cues["out"])


def check():
    """Self-test: 6 s colour clip + library music/ambience/sfx + a sine 'voice' -> asserts audio stream, length, loudness."""
    lib = ROOT / "assets" / "audio"
    assert (lib / "music" / "cozy_lofi_80bpm.wav").exists(), "run synth_library.py first"
    with tempfile.TemporaryDirectory() as d:
        d = Path(d)
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", "color=c=navy:s=320x568:d=6:r=30",
                        "-c:v", "libx264", "-pix_fmt", "yuv420p", str(d / "v.mp4")], check=True)
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", "sine=f=220:d=3", str(d / "n.wav")], check=True)
        cues = {"video": str(d / "v.mp4"), "narration": str(d / "n.wav"), "out": str(d / "o.mp4"),
                "music": {"file": str(lib / "music" / "cozy_lofi_80bpm.wav")},
                "ambience": [{"file": str(lib / "ambience" / "snow_hush.wav")}],
                "sfx": [{"file": str(lib / "sfx" / "chime.wav"), "at": 4.0}]}
        subprocess.run(build_command(cues, measured=measure(cues)), check=True)  # absolute paths ignore the repo-root base
        dur = probe_duration(d / "o.mp4")
        assert abs(dur - 6.0) < 0.15, dur
        codec = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "a", "-show_entries", "stream=codec_name",
                                "-of", "csv=p=0", str(d / "o.mp4")], capture_output=True, text=True).stdout.strip()
        assert codec == "aac", codec
        vol = subprocess.run(["ffmpeg", "-hide_banner", "-i", str(d / "o.mp4"), "-af", "volumedetect", "-f", "null", "-"],
                             capture_output=True, text=True).stderr
        mean = float(vol.split("mean_volume:")[1].split("dB")[0])
        assert -30 < mean < -8, mean
    print(f"ok: mixed 6 s test clip, aac, mean {mean} dB")


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    check() if sys.argv[1] == "--check" else mix(sys.argv[1])
