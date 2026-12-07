"""Free, original sound library for VentureOS videos (no samples, no licences needed).

Synthesises ambience beds, sound effects and short music loops with numpy and writes 48 kHz
16-bit stereo WAVs. Everything is generated from code, so it is original and royalty-free.

Usage:  python scripts/audio/synth_library.py [out_dir]   (default: assets/audio)
Self-check: python scripts/audio/synth_library.py --check
"""
import json
import sys
import wave
from pathlib import Path

import numpy as np

SR = 48_000
rng = np.random.default_rng(7)


# ---------- building blocks ----------
def t(sec):
    return np.arange(int(sec * SR)) / SR


def env_adsr(n, a=0.01, d=0.1, s=0.7, r=0.2):
    a, d, r = int(a * SR), int(d * SR), int(r * SR)
    sus = max(n - a - d - r, 0)
    e = np.concatenate([np.linspace(0, 1, a, False), np.linspace(1, s, d, False), np.full(sus, s), np.linspace(s, 0, r)])
    return np.pad(e, (0, max(n - len(e), 0)))[:n]


def env_exp(n, decay):
    return np.exp(-np.arange(n) / SR / decay)


def lowpass(x, cutoff):
    """One-pole low-pass; cutoff may be a scalar or a per-sample array."""
    c = np.broadcast_to(np.asarray(cutoff, float), x.shape)
    a = 1 - np.exp(-2 * np.pi * c / SR)
    y = np.empty_like(x)
    acc = 0.0
    for i in range(len(x)):
        acc += a[i] * (x[i] - acc)
        y[i] = acc
    return y


def lp_fast(x, cutoff, passes=2):
    """Cheap fixed low-pass via repeated moving average (vectorised)."""
    k = max(int(SR / (cutoff * 2.2)), 1)
    w = np.ones(k) / k
    for _ in range(passes):
        x = np.convolve(x, w, mode="same")
    return x


def hp_fast(x, cutoff):
    return x - lp_fast(x, cutoff)


def noise(sec):
    return rng.standard_normal(int(sec * SR))


def pink(sec):
    w = noise(sec)
    f = np.fft.rfft(w)
    f /= np.sqrt(np.arange(1, len(f) + 1))
    return np.fft.irfft(f, len(w))


def reverb(x, wet=0.3, size=1.2):
    """Feedback-delay echo cloud: small, dependency-free room reverb."""
    out = x.copy()
    for d, g in [(0.029, 0.6), (0.037, 0.55), (0.041, 0.5), (0.053, 0.45), (0.067, 0.4), (0.079, 0.35)]:
        ds = int(d * size * SR)
        tail = np.zeros(len(x) + ds * 8)
        tail[: len(x)] += x
        for k in range(1, 8):
            tail[ds * k : ds * k + len(x)] += x * (g ** k)
        out = np.pad(out, (0, len(tail) - len(out)))
        out += lp_fast(tail, 5000) * wet / 6
    return out


def bell(freq, sec=2.5, bright=1.0):
    tt = t(sec)
    partials = [(1, 1), (2.76, 0.6 * bright), (5.4, 0.35 * bright), (8.93, 0.2 * bright), (0.5, 0.25)]
    s = sum(g * np.sin(2 * np.pi * freq * r * tt) * env_exp(len(tt), sec / (1 + r * 0.6)) for r, g in partials)
    return s * env_adsr(len(tt), 0.002, 0.05, 1, 0.05)


def pluck(freq, sec=0.6):
    """Karplus-Strong plucked string."""
    n = int(sec * SR)
    p = max(int(SR / freq), 2)
    buf = rng.uniform(-1, 1, p)
    out = np.empty(n)
    for i in range(n):
        out[i] = buf[i % p]
        buf[i % p] = 0.996 * 0.5 * (buf[i % p] + buf[(i + 1) % p])
    return out


def epiano(freq, sec):
    tt = t(sec)
    s = np.sin(2 * np.pi * freq * tt + 0.8 * np.sin(2 * np.pi * freq * 2 * tt) * env_exp(len(tt), 0.4))
    s += 0.25 * np.sin(2 * np.pi * freq * 4 * tt) * env_exp(len(tt), 0.15)
    return s * env_exp(len(tt), 1.6) * env_adsr(len(tt), 0.005, 0.1, 1, 0.08)


def kick(sec=0.45):
    tt = t(sec)
    f = 45 + 110 * np.exp(-tt * 35)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * env_exp(len(tt), 0.13)


def snare(sec=0.25):
    tt = t(sec)
    return (0.7 * hp_fast(noise(sec), 1500) + 0.4 * np.sin(2 * np.pi * 190 * tt)) * env_exp(len(tt), 0.06)


def hat(sec=0.08):
    return hp_fast(noise(sec), 7000) * env_exp(int(sec * SR), 0.015)


def note(n):
    """MIDI note number to Hz."""
    return 440.0 * 2 ** ((n - 69) / 12)


def place(track, clip, at):
    i = int(at * SR)
    end = min(i + len(clip), len(track))
    if i < len(track):
        track[i:end] += clip[: end - i]


def stereo(x, width=0.0):
    """Mono to stereo with an optional short Haas delay for width."""
    d = int(width * 0.012 * SR)
    left = x
    right = np.concatenate([np.zeros(d), x])[: len(x)] if d else x
    return np.stack([left, right], axis=1)


def norm(x, peak_db=-1.0):
    m = np.max(np.abs(x)) or 1.0
    return x / m * 10 ** (peak_db / 20)


def loop_fade(x, sec=0.25):
    """Crossfade the tail into the head so a bed loops without a click."""
    n = int(sec * SR)
    if x.ndim == 1:
        head, tail = x[:n].copy(), x[-n:]
        f = np.linspace(0, 1, n)
        x = x[:-n].copy()
        x[:n] = head * f + tail * (1 - f)
        return x
    return np.stack([loop_fade(x[:, c], sec) for c in range(x.shape[1])], axis=1)


def loop_exact(x, sec):
    """Cut to exactly `sec` and fold the reverb tail back onto the head, so the loop is bar-aligned and seamless."""
    n = int(sec * SR)
    y = x[:n].copy()
    tail = x[n:]
    m = min(len(tail), n)
    y[:m] += tail[:m]
    return y


def save(path, x):
    if x.ndim == 1:
        x = stereo(x)
    pcm = (np.clip(x, -1, 1) * 32767).astype("<i2")
    path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(path), "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())


# ---------- ambience ----------
def amb_wind(sec=30):
    x = pink(sec)
    gust = 0.6 + 0.4 * np.sin(2 * np.pi * t(sec) * 0.07) * np.sin(2 * np.pi * t(sec) * 0.031 + 1)
    x = lp_fast(x, 700) * gust
    return loop_fade(stereo(norm(x, -6), 0.6))


def amb_night_garden(sec=30):
    bed = lp_fast(pink(sec), 400) * 0.4
    cr = np.zeros(int(sec * SR))
    for start in np.arange(0, sec - 1, 0.9):
        start += rng.uniform(0, 0.4)
        burst = t(0.18)
        chirp = np.sin(2 * np.pi * 4300 * burst) * (np.sin(2 * np.pi * 32 * burst) > 0) * env_adsr(len(burst), 0.01, 0.02, 0.8, 0.05)
        place(cr, chirp * rng.uniform(0.15, 0.35), start)
    return loop_fade(stereo(norm(bed + cr, -8), 0.5))


def amb_room_tone(sec=30):
    x = lp_fast(pink(sec), 250) + 0.02 * np.sin(2 * np.pi * 60 * t(sec))
    return loop_fade(stereo(norm(x, -14), 0.3))


def amb_rain(sec=30):
    x = hp_fast(lp_fast(noise(sec), 6000), 400) * 0.5
    drops = np.zeros(int(sec * SR))
    for at in rng.uniform(0, sec - 0.05, int(sec * 25)):
        place(drops, hp_fast(noise(0.02), 2500) * env_exp(int(0.02 * SR), 0.004) * rng.uniform(0.2, 0.8), at)
    return loop_fade(stereo(norm(x + drops, -6), 0.7))


def amb_snow_hush(sec=30):
    x = lp_fast(pink(sec), 1200) * (0.7 + 0.3 * np.sin(2 * np.pi * t(sec) * 0.05))
    sparkle = np.zeros(int(sec * SR))
    for at in np.arange(1, sec - 3, 2.3):
        place(sparkle, bell(note(rng.choice([84, 88, 91, 96])), 2.0) * 0.06, at + rng.uniform(0, 1))
    return loop_fade(stereo(norm(x * 0.5 + sparkle, -10), 0.6))


# ---------- sound effects ----------
def sfx_chime():
    x = sum(bell(note(n), 3.5) * g for n, g in [(76, 1), (83, 0.6), (88, 0.4)])
    return stereo(norm(reverb(x, 0.4), -2), 0.4)


def sfx_sparkle():
    x = np.zeros(int(2.5 * SR))
    for i, n in enumerate([84, 88, 91, 96, 100]):
        place(x, bell(note(n), 1.4, 0.6) * 0.5, i * 0.07)
    return stereo(norm(reverb(x, 0.35), -3), 0.5)


def sfx_whoosh(sec=0.9):
    tt = t(sec)
    cut = 300 + 5000 * np.sin(np.pi * tt / sec) ** 2
    x = lowpass(noise(sec), cut) * np.sin(np.pi * tt / sec) ** 2
    return stereo(norm(x, -3), 0.8)


def sfx_pop():
    tt = t(0.15)
    f = 900 * np.exp(-tt * 25) + 300
    return norm(np.sin(2 * np.pi * np.cumsum(f) / SR) * env_exp(len(tt), 0.03), -3)


def sfx_snow_step():
    x = lp_fast(noise(0.22), 3000) * (rng.uniform(0, 1, int(0.22 * SR)) > 0.6) * env_adsr(int(0.22 * SR), 0.01, 0.05, 0.5, 0.12)
    return norm(x, -6)


def sfx_impact():
    tt = t(1.6)
    boom = np.sin(2 * np.pi * np.cumsum(38 + 60 * np.exp(-tt * 8)) / SR) * env_exp(len(tt), 0.5)
    crack = lp_fast(noise(1.6), 2500) * env_exp(len(tt), 0.08)
    return stereo(norm(reverb(boom + 0.6 * crack, 0.3), -1), 0.3)


def sfx_riser(sec=3.0):
    tt = t(sec)
    f = 200 * (2 ** (tt / sec * 3))
    tone = np.sin(2 * np.pi * np.cumsum(f) / SR) * 0.4
    swell = lowpass(noise(sec), 300 + 6000 * (tt / sec) ** 2)
    return stereo(norm((tone + swell) * (tt / sec) ** 1.5, -3), 0.8)


def sfx_click():
    return norm(hp_fast(noise(0.03), 2000) * env_exp(int(0.03 * SR), 0.004), -6)


def sfx_heartbeat():
    x = np.zeros(int(1.2 * SR))
    for at, g in [(0, 1), (0.28, 0.7)]:
        tt = t(0.25)
        place(x, np.sin(2 * np.pi * 55 * tt) * env_exp(len(tt), 0.06) * g, at)
    return norm(lp_fast(x, 200), -3)


def sfx_bass_drop():
    tt = t(2.0)
    f = 110 * np.exp(-tt * 1.5) + 30
    return stereo(norm(np.tanh(2 * np.sin(2 * np.pi * np.cumsum(f) / SR)) * env_exp(len(tt), 0.9), -1))


def sfx_glitch():
    x = np.concatenate([np.sign(np.sin(2 * np.pi * rng.uniform(200, 1800) * t(0.03))) * rng.uniform(0.3, 1) for _ in range(12)])
    return norm(x, -6)


def sfx_ding():
    return stereo(norm(reverb(bell(note(93), 1.5, 0.4), 0.2), -3))


# ---------- music loops (original, procedural) ----------
def music_cozy_lofi(bars=8, bpm=80):
    beat = 60 / bpm
    sec = bars * 4 * beat
    mel = np.zeros(int(sec * SR) + SR)
    drums = np.zeros_like(mel)
    chords = [[57, 60, 64, 67], [53, 57, 60, 64], [55, 59, 62, 65], [52, 55, 59, 62]]  # Am7 Fmaj7 G7 Em7
    for b in range(bars):
        ch = chords[b % 4]
        for n in ch:
            place(mel, epiano(note(n), 4 * beat) * 0.18, b * 4 * beat + rng.uniform(0, 0.02))
        place(mel, epiano(note(ch[0] - 12), 4 * beat) * 0.25, b * 4 * beat)
        for k in range(4):
            at = (b * 4 + k) * beat
            if k in (0, 2):
                place(drums, kick() * 0.5, at)
            if k in (1, 3):
                place(drums, snare() * 0.25, at + 0.01)
            for h in (0, 0.5):
                place(drums, hat() * 0.12, at + h * beat + (0.03 if h else 0))
    vinyl = lp_fast(noise(len(mel) / SR), 3000) * 0.01
    x = lp_fast(mel, 3500) + drums + vinyl
    return norm(loop_exact(stereo(reverb(x[: int(sec * SR)], 0.2), 0.4), sec), -3)


def music_mystery(bars=8, bpm=96):
    beat = 60 / bpm
    sec = bars * 4 * beat
    x = np.zeros(int(sec * SR) + SR)
    roots = [50, 50, 46, 45]  # Dm Dm Bb A
    arp = [0, 3, 7, 12, 7, 3, 0, 3]
    for b in range(bars):
        r = roots[b % 4]
        for i, step in enumerate(arp):
            place(x, pluck(note(r + 12 + step), 0.5) * 0.35, (b * 4 + i * 0.5) * beat)
        drone = np.sin(2 * np.pi * note(r - 12) * t(4 * beat)) * env_adsr(int(4 * beat * SR), 0.3, 0.2, 0.8, 0.5)
        place(x, drone * 0.25, b * 4 * beat)
        place(x, sfx_heartbeat() * 0.25, b * 4 * beat)
    return norm(loop_exact(stereo(reverb(x[: int(sec * SR)], 0.35), 0.6), sec), -3)


def music_upbeat(bars=8, bpm=120):
    beat = 60 / bpm
    sec = bars * 4 * beat
    x = np.zeros(int(sec * SR) + SR)
    prog = [60, 67, 69, 65]  # C G Am F
    for b in range(bars):
        r = prog[b % 4]
        third = 3 if r == 69 else 4
        for i in range(8):
            n = r + [0, third, 7, 12][i % 4]
            tt = t(0.2)
            sq = np.sign(np.sin(2 * np.pi * note(n + 12) * tt)) * env_exp(len(tt), 0.08)
            place(x, lp_fast(sq, 4000) * 0.12, (b * 4 + i * 0.5) * beat)
        bass = np.sin(2 * np.pi * note(r - 24) * t(beat)) * env_adsr(int(beat * SR), 0.005, 0.1, 0.6, 0.1)
        for k in range(4):
            at = (b * 4 + k) * beat
            place(x, bass * 0.35, at)
            place(x, kick() * 0.55, at)
            if k in (1, 3):
                place(x, snare() * 0.35, at)
            place(x, hat() * 0.15, at + beat / 2)
    return norm(loop_exact(stereo(reverb(x[: int(sec * SR)], 0.15), 0.3), sec), -3)


def music_cinematic_swell(sec=12):
    tt = t(sec)
    pad = sum(np.sin(2 * np.pi * note(n) * tt + 0.3 * np.sin(2 * np.pi * 0.2 * tt * (i + 1))) for i, n in enumerate([45, 52, 57, 60, 64]))
    pad *= np.minimum(tt / (sec * 0.7), 1) ** 2
    return stereo(norm(reverb(lp_fast(pad, 2500), 0.4), -3), 0.8)


LIBRARY = {
    "ambience/wind_soft.wav": (amb_wind, "Soft outdoor wind bed, gusting, seamless 30 s loop"),
    "ambience/night_garden.wav": (amb_night_garden, "Night garden: low air bed with crickets, 30 s loop"),
    "ambience/room_tone.wav": (amb_room_tone, "Quiet indoor room tone, 30 s loop"),
    "ambience/rain_light.wav": (amb_rain, "Light rain with droplets, 30 s loop"),
    "ambience/snow_hush.wav": (amb_snow_hush, "Hushed snowy air with faint distant chimes, 30 s loop"),
    "sfx/chime.wav": (sfx_chime, "Bright bell chime with reverb tail (rings, reveals)"),
    "sfx/sparkle.wav": (sfx_sparkle, "Rising sparkle arpeggio (magic, payoff)"),
    "sfx/whoosh.wav": (sfx_whoosh, "Air whoosh 0.9 s (cuts, camera moves)"),
    "sfx/pop.wav": (sfx_pop, "Cartoon pop (caption pops, items appearing)"),
    "sfx/snow_step.wav": (sfx_snow_step, "Single crunchy snow footstep"),
    "sfx/impact.wav": (sfx_impact, "Deep cinematic impact boom (hook, reveal)"),
    "sfx/riser.wav": (sfx_riser, "3 s tension riser into a reveal"),
    "sfx/click.wav": (sfx_click, "Short UI click / tick"),
    "sfx/heartbeat.wav": (sfx_heartbeat, "Two-beat heartbeat (suspense)"),
    "sfx/bass_drop.wav": (sfx_bass_drop, "Distorted bass drop (punchline, twist)"),
    "sfx/glitch.wav": (sfx_glitch, "Digital glitch burst (record-scratch style beat change)"),
    "sfx/ding.wav": (sfx_ding, "Clean notification ding"),
    "music/cozy_lofi_80bpm.wav": (music_cozy_lofi, "Cozy lo-fi loop, 80 BPM, A minor, e-piano + soft drums (24 s)"),
    "music/mystery_96bpm.wav": (music_mystery, "Mysterious plucked arpeggio over drone, 96 BPM, D minor (20 s)"),
    "music/upbeat_120bpm.wav": (music_upbeat, "Upbeat chiptune-pop loop, 120 BPM, C major (16 s)"),
    "music/cinematic_swell.wav": (music_cinematic_swell, "12 s cinematic pad swell for intros and endings"),
}


def build(out_dir):
    out = Path(out_dir)
    manifest = []
    for rel, (fn, desc) in LIBRARY.items():
        x = fn()
        save(out / rel, x)
        manifest.append({"file": rel, "seconds": round(len(x) / SR, 2), "description": desc, "source": "synthesised by scripts/audio/synth_library.py (original, royalty-free)"})
        print(f"{rel:32s} {len(x) / SR:6.2f}s")
    (out / "manifest.json").write_text(json.dumps(manifest, indent=2))
    return manifest


def check():
    """Assert-based self-check: every generator returns finite, non-silent, in-range audio."""
    for rel, (fn, _) in LIBRARY.items():
        x = fn()
        assert np.isfinite(x).all(), rel
        assert np.max(np.abs(x)) <= 1.0 + 1e-9, rel
        assert np.sqrt(np.mean(x ** 2)) > 1e-3, f"{rel} is silent"
    print(f"ok: {len(LIBRARY)} sounds")


if __name__ == "__main__":
    if "--check" in sys.argv:
        check()
    else:
        build(sys.argv[1] if len(sys.argv) > 1 else "assets/audio")
