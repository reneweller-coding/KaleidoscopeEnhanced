# -*- coding: utf-8 -*-
r"""The bench's piece of music with every event in it: a loop of ten bars that holds what a scene can react to.

    python Tools/make_event_wav.py [out.wav] [seconds]      # -> .screen/events128.wav, 600 s

Why: the review bench (Tools/jump_screen.py) shows a scene for some twenty seconds.  With real music it meets
whatever those twenty seconds hold -- a drop, a stop of the music or the first kick after a passage without drums
only by chance.  On 03.12.2026 two steps of light the host made at every stop and every drop had passed every bench
before, because only the two scenes that happened to be on screen there showed them (docs/engine-internals.md
(89)).  This loop is shorter than a scene's window, so every scene meets every event, wherever its window starts.

The loop (128 BPM, 1.875 s a bar, 18.75 s; the truth is written beside the wav as <out>.events.txt):

    bar 0-1   the full groove, section A: kick, snare, hats, bass, chords, lead -- and, where the loop starts over,
              the DROP: kick and bass back after the breakdown's 7.5 s without them (the analyser's "gap")
    bar 2     the kick alone (four hits and nothing else: what a scene hangs on audioKick shows by itself)
    bar 3     the groove again, its second half silent: a STOP of the music of 0.94 s (the analyser's level takes
              half a second to fall; one beat of silence it did not take for a stop) ...
    bar 4-5   ... and the slam-back into section B: another key (a fourth up), no lead, hats twice as fast
    bar 6-9   the breakdown and build-up: no kick, no bass; chords, a rising noise, hats that thicken, a snare roll
              over the last bar

The phrase (32 beats = 15 s) wraps in every window as well; the photos are the bench's matter (jump_screen.py
--events gives its presets a photo cycle of nine seconds).

The synthesiser is make_structure_wav.py's (drums, saw bass, chord bed, lead).
"""
import io
import os
import sys
import wave

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import make_structure_wav as S  # noqa: E402

SR, SPB, BAR = S.SR, S.SPB, S.BAR
LOOP_BARS = 10


def shifted(fn, semis):
    """A chord or bass function of make_structure_wav, played `semis` semitones higher (another key)."""
    def f(bar_idx, dur, gain):
        chords, bass = S.CHORDS, S.BASS
        S.CHORDS = [[n + semis for n in c] for c in chords]
        S.BASS = [n + semis for n in bass]
        try:
            return fn(bar_idx, dur, gain)
        finally:
            S.CHORDS, S.BASS = chords, bass
    return f


def groove(buf, t0, bars, key=0, lead=True, hat_div=2, level=1.0):
    """Bars of the full groove from t0 (make_structure_wav.groove_bars with a key)."""
    bed, bass = shifted(S.chord_bed, key), shifted(S.bass_line, key)
    for b in range(bars):
        bt = t0 + b * BAR
        S.add(buf, bed(b, BAR, 0.16 * level), bt)
        S.add(buf, bass(b, BAR, level), bt)
        if lead:
            S.add(buf, S.lead(b, BAR, 0.20 * level), bt)
        for q in range(4):
            S.add(buf, S.kick(), bt + q * SPB, 0.9 * level)
            if q in (1, 3):
                S.add(buf, S.snare(), bt + q * SPB, 0.55 * level)
        for h in range(4 * hat_div):
            S.add(buf, S.hat(), bt + h * SPB / hat_div, 0.18 * level)


def breakdown(buf, t0, bars):
    """No kick, no bass: chords, a rising noise, hats that thicken, a snare roll over the last bar."""
    n = int(SR * bars * BAR)
    noise = np.random.default_rng(3).standard_normal(n)
    hp = noise - np.convolve(noise, np.ones(64) / 64.0, "same")          # highs only: nothing in the bass
    tt = np.arange(n) / SR
    S.add(buf, hp * (tt / (bars * BAR)) ** 2 * 0.8, t0)
    for b in range(bars):
        bt = t0 + b * BAR
        bed = S.chord_bed(b, BAR, 0.20 + 0.06 * b)
        # the chord bed without its lowest octave would still reach ~130 Hz: keep it, it is 30 dB under the bass line
        S.add(buf, bed, bt)
        div = 2 if b < 2 else (4 if b < 3 else 8)
        for h in range(4 * div):
            S.add(buf, S.hat(), bt + h * SPB / div, 0.16 + 0.03 * b)
        if b == bars - 1:
            for r in range(16):
                S.add(buf, S.snare(), bt + r * SPB / 4, 0.25 + 0.35 * r / 16)


def loop():
    """One turn of the loop and its events (name, seconds into the loop)."""
    buf = np.zeros(int(round(SR * LOOP_BARS * BAR)))
    events = [("drop", 0.0)]
    groove(buf, 0.0, 2, level=1.1)                                       # bars 0-1, section A (the drop lands here)
    S.add(buf, S.kick(0.5), 0.0, 0.5)
    events.append(("kick alone", 2 * BAR))
    for q in range(4):                                                   # bar 2: the kick alone
        S.add(buf, S.kick(), 2 * BAR + q * SPB, 0.9)
    groove(buf, 3 * BAR, 1)                                              # bar 3, its second half cut: the stop
    a = int(SR * (4 * BAR - 2 * SPB))
    buf[a:int(SR * 4 * BAR)] = 0.0
    events.append(("stop", 4 * BAR - 2 * SPB))
    events.append(("slam-back, section B (a fourth up)", 4 * BAR))
    groove(buf, 4 * BAR, 2, key=5, lead=False, hat_div=4, level=1.05)    # bars 4-5, section B
    events.append(("breakdown (no kick, no bass)", 6 * BAR))
    breakdown(buf, 6 * BAR, 4)                                           # bars 6-9
    return buf, events


def main():
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(root, ".screen", "events128.wav")
    secs = float(sys.argv[2]) if len(sys.argv) > 2 else 600.0
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    one, events = loop()
    turns = int(np.ceil(secs / (LOOP_BARS * BAR))) + 1
    # Tails ring over the seam (a kick's last 0.2 s, the chord bed): the loop is added to itself, shifted, so the
    # piece has no click where it starts over.  The first turn is a plain groove -- the analyser warms up on it.
    buf = np.zeros(len(one) * turns + SR)
    warm = np.zeros(len(one))
    groove(warm, 0.0, LOOP_BARS, level=0.9)
    buf[:len(one)] += warm
    for k in range(1, turns):
        buf[k * len(one):(k + 1) * len(one)] += one
    buf = buf[:int(SR * secs)]
    buf = buf / (np.max(np.abs(buf)) + 1e-9) * 0.89
    w = wave.open(out, "wb")
    w.setnchannels(1)
    w.setsampwidth(2)
    w.setframerate(SR)
    w.writeframes((buf * 32767).astype("<i2").tobytes())
    w.close()
    period = LOOP_BARS * BAR
    lines = ["# the loop is %.3f s long; it starts after one turn of plain groove (%.3f s) and repeats" % (period, period)]
    lines += ["%.3f\t%s" % (t, n) for n, t in events]
    io.open(out + ".events.txt", "w", encoding="utf-8").write("\n".join(lines) + "\n")
    print("%s  (%.1f s, a loop of %.2f s)" % (out, len(buf) / SR, period))
    for n, t in events:
        print("  %6.2f s  %s" % (t, n))
    return 0


if __name__ == "__main__":
    sys.exit(main())
