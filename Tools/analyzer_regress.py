# -*- coding: utf-8 -*-
"""analyzer_regress.py -- the audio analysis against tracks whose truth is known, and against its own last state.

The analyzer (AudioAnalyzer::processBlock and its stages, run every 10 ms) had no test with a truth: on
16.10.2026 its harmonic change had been dead for months (it never passed 0.17) and nothing noticed.  This script
renders the synthetic tracks whose truth the generators write down, runs them through the real analyzer and
conditioner (PresetEditor --features, one row per 10-ms block) and checks:

  chords.wav (Tools/make_chord_wav.py, .changes.txt)
      chord changes seen: the harmony envelope (harm_c) rises above 0.5 within -0.3..+1.0 s of a change;
      false alarms: its rises in the stretches without a change (the drone, the held chord with a melody).
  structure128.wav (Tools/make_structure_wav.py, .drops.txt)
      drops seen: the drop counter steps within one bar (1.875 s) after a true drop; tempo: median 128 +-2 BPM.
  broadband120.wav (Tools/broadband120.wav)
      tempo: median 120 +-2 BPM.

and, for every feature column of every track: mean, 90th percentile, and that it moves at all (variance > 0),
against Tools/analyzer_baseline.json.  A count worse than the baseline, a dead feature, or a mean or p90 that
moved by more than its tolerance fails; `--update` writes the current state as the new baseline (deliberately,
after looking at what changed).

    python Tools/analyzer_regress.py            # exit code 0 = as good as the baseline
    python Tools/analyzer_regress.py --update   # accept the current state

THE SAME OUTPUT, BIT FOR BIT (25.12.2026).  The baseline allows 0.05 -- right for a change that is meant to be one,
useless for one that is not: the analyser feeds back into itself, and a last bit turns into a third of the value
within seconds (Source/Platform.h).  A change that must not be heard or seen is checked against the build before it:

    python Tools/analyzer_regress.py --against OLD.exe [--wav FILE ...] [--only TEXT] [--times N] [--old-header FILE]

OLD.exe is a PresetEditor.exe kept from before (one that knows --features-raw).  Both builds write everything they
put out for every block as raw bytes: every field of AudioFeatures as the analyser publishes it and as the conditioner
hands it on, and the conditioner's signals outside of it (camera, time direction, phrase), in a plain show and in an
eventful one (PresetEditor/main.cpp, dumpRaw()); the four trace files and what they print are compared as well.  The
fields come from Source/AudioFeatures.h, so none can be forgotten; the ones that never moved are listed, because equal
silence proves nothing.  Where the builds part, the fields come in the order of time: the first is the cause.  Inputs:
the synthetic tracks above, a made-up one that goes through the analyser's branches (make_stress()) in stereo, mono
and six channels at 96 kHz, once more with every switch of the environment the two classes know (SWITCHES), and the
files given.  --times N also compares what a block costs, N runs in turns.
"""
import argparse
import csv
import io
import json
import os
import re
import subprocess
import sys
import wave

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCREEN = os.path.join(ROOT, ".screen")
EDITOR = os.path.join(ROOT, "PresetEditor", "build", "Release", "PresetEditor.exe")
BASELINE = os.path.join(ROOT, "Tools", "analyzer_baseline.json")
QT_BIN = os.environ.get("QTDIR", r"C:\Qt\6.11.1\msvc2022_64") + r"\bin"

# A feature's mean or p90 may move this much (absolute, the features are 0..1 or turns) before it counts as changed.
TOL = 0.05
# Columns that are counters, clocks or ids rather than features (their mean says nothing).
SKIP = {"piece", "turn_in", "turn_rise", "drop_in", "t", "sections", "section_id", "known", "drops", "advance", "rotphase", "flip", "harm_adv", "bpm"}


def ensure(wav, maker):
    """Render a synthetic track once (they are deterministic)."""
    if not os.path.exists(wav):
        subprocess.run([sys.executable, os.path.join(ROOT, "Tools", maker), wav], check=True, cwd=ROOT,
                       stdout=subprocess.DEVNULL)
    return wav


def features(wav):
    """The analyzer's and conditioner's output for every 10-ms block of a WAV, as columns."""
    out = os.path.join(SCREEN, os.path.splitext(os.path.basename(wav))[0] + ".features.csv")
    env = dict(os.environ)
    env["PATH"] = QT_BIN + os.pathsep + env.get("PATH", "")
    subprocess.run([EDITOR, "--features", wav, out, "--every", "1"], check=True, env=env,
                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    rows = list(csv.DictReader(io.open(out, encoding="utf-8")))
    return {k: np.array([float(r[k]) for r in rows]) for k in rows[0]}


def rises(t, v, thr):
    """The times a signal crosses thr upward."""
    up = (v[1:] > thr) & (v[:-1] <= thr)
    return t[1:][up]


def truth(wav, kind):
    """The generator's truth beside a track: <wav>.<kind>.txt (or <stem>.<kind>.txt), the time first on each line."""
    for path in (wav + "." + kind + ".txt", os.path.splitext(wav)[0] + "." + kind + ".txt"):
        if os.path.exists(path):
            return [float(l.split()[0]) for l in io.open(path, encoding="utf-8")
                    if l.strip() and not l.startswith("#")]
    sys.exit("no truth file beside %s" % wav)


def stats(f, warm):
    """Mean, p90 and whether it moves, per feature column, after the warm-up."""
    m = f["t"] >= warm
    out = {}
    for k, v in f.items():
        if k in SKIP:
            continue
        x = v[m]
        out[k] = {"mean": round(float(x.mean()), 4), "p90": round(float(np.percentile(x, 90)), 4),
                  "moves": bool(x.var() > 1e-10)}
    return out


# ---- the same output from two builds (--against) --------------------------------------------------------------------

# Every switch of the environment that AudioAnalyzer, AudioConditioner and TempoTracker read, with a value that acts.
SWITCHES = ["KALEIDO_OLD_BUILDUP=0", "KALEIDO_OLD_BUILDUP=1", "KALEIDO_OLD_DRUMS=0", "KALEIDO_OLD_DRUMS=1",
            "KALEIDO_FORCE_MOOD=0.9,0.2", "KALEIDO_MOOD_DEBUG=1", "KALEIDO_SPEECH_DEBUG=1", "KALEIDO_AC_DEBUG=1",
            "KALEIDO_OWN_RANGE=0", "KALEIDO_ADVANCE_START=90000", "KALEIDO_FORCE_DROP=9", "KALEIDO_BREATH_DROP=0",
            "KALEIDO_LETTER_DROP=0", "KALEIDO_REGIE_TEST=1"]
TRACES = ["--tempo-trace", "--section-trace", "--drum-trace", "--buildup-trace"]


def make_stress(path, rate, channels):
    """A made-up track of 90 s that goes through the analyser's branches: silence, a groove, a build-up and a drop, a
    stop and a slam back, chords under a gliding melody, syllables, clipping, an offset, single clicks, a fade-out,
    silence, another groove, slower and swung.  Left and right differ.  The same samples on every run."""
    if os.path.exists(path):
        return path
    rng = np.random.default_rng(1225)
    n = 90 * rate
    out = np.zeros((2, n + rate))

    def put(at, sig, left=1.0, right=1.0):
        i = int(at * rate)
        out[0, i:i + len(sig)] += left * sig
        out[1, i:i + len(sig)] += right * sig

    def secs(d):
        return np.arange(int(d * rate)) / rate

    def kick():
        x = secs(0.25)
        return 0.7 * np.sin(2 * np.pi * np.cumsum(47 + 75 * np.exp(-x / 0.03)) / rate) * np.exp(-x / 0.09)

    def noise(d, tau, bright):
        w = rng.standard_normal(int(d * rate))
        return (np.diff(w, prepend=0.0) if bright else w) * np.exp(-secs(d) / tau)

    def tone(freq, d, parts=6, attack=0.005, release=0.03):
        x = secs(d)
        f = np.full(len(x), freq) if np.isscalar(freq) else np.interp(x, np.linspace(0, d, len(freq)), freq)
        ph = 2 * np.pi * np.cumsum(f) / rate
        sig = sum(np.sin(k * ph) / k for k in range(1, parts + 1))
        return sig * np.clip(x / attack, 0, 1) * np.clip((d - x) / release, 0, 1)

    def groove(at, end, bpm, notes, swing=0.0, drums=1.0):
        beat, k = 60.0 / bpm, 0
        while at + (k + 1) * beat / 4 <= end:
            when = at + (k + (swing if k % 2 else 0.0)) * beat / 4
            if k % 4 == 0:
                put(when, drums * kick())
            if k % 8 == 4:
                put(when, 0.25 * drums * noise(0.18, 0.05, False) + 0.2 * drums * tone(190.0, 0.18, 2), 0.8, 1.0)
            if k % 2 == 0 or k % 16 == 11:
                put(when, 0.12 * drums * noise(0.06, 0.02, True), 1.0, 0.35)
            if k % 4 != 0:
                put(when, 0.14 * tone(notes[(k // 4) % len(notes)], beat / 4.4, 8))
            k += 1

    minor = [55.0, 55.0, 65.41, 55.0, 73.42, 55.0, 82.41, 49.0]
    groove(2.0, 18.0, 126.0, minor)
    k = 0
    at = 18.0
    while at < 25.9:                                                       # the roll, faster and louder
        put(at, (0.05 + 0.025 * (at - 18.0)) * noise(0.12, 0.04, False))
        at += 0.476 / (1 if at < 20 else 2 if at < 22 else 4 if at < 24 else 8)
    x = secs(8.0)
    put(18.0, 0.1 * (x / 8.0) ** 2 * np.diff(rng.standard_normal(len(x)), prepend=0.0), 0.7, 1.0)
    put(18.0, 0.08 * tone([220.0, 880.0], 8.0, 4) * (x / 8.0))
    groove(26.0, 36.0, 126.0, minor, drums=1.2)                            # the drop; then the stop
    groove(38.5, 44.0, 126.0, minor, drums=1.2)                            # the slam back
    chords = [[220.0, 261.6, 329.6], [174.6, 220.0, 261.6], [261.6, 329.6, 392.0], [196.0, 246.9, 293.7]]
    for j, chord in enumerate(chords):
        for m, f in enumerate(chord):
            put(44.0 + 3 * j, 0.07 * tone(f, 3.2, 5, 0.4, 0.4), 1.0 - 0.3 * m, 0.4 + 0.3 * m)
    vib = 1 + 0.01 * np.sin(2 * np.pi * 5.5 * np.linspace(0, 11, 2200))
    line = np.interp(np.linspace(0, 11, 2200), [0, 2, 2.3, 4, 4.4, 7, 7.2, 9, 11],
                     [440, 440, 523, 523, 392, 392, 659, 659, 330])
    put(44.5, 0.12 * tone(line * vib, 11.0, 4, 0.1, 0.3), 0.9, 1.0)
    for j in range(20):                                                    # syllables
        put(56.0 + 0.25 * j, 0.12 * tone([140.0 + 12 * (j % 5), 118.0], 0.05 + 0.03 * (j % 4), 14, 0.01, 0.02))
        put(56.13 + 0.25 * j, 0.03 * noise(0.07, 0.03, True))
    put(61.0, 3.0 * tone(110.0, 1.0, 9))                                   # clipping
    put(62.0, np.full(rate, 0.5) + 0.02 * np.sin(2 * np.pi * 50 * secs(1.0)), 1.0, 0.6)
    for j in range(6):
        put(63.1 + 0.31 * j, np.array([0.9, -0.6, 0.2]), 1.0, 0.0 if j % 2 else 1.0)
    put(65.0, 0.2 * tone(146.8, 5.0, 6, 0.3, 4.5), 1.0, 0.8)               # the fade-out
    groove(73.0, 89.0, 92.0, [61.74, 61.74, 77.78, 92.5], swing=0.33)
    for f in (246.9, 311.1, 370.0):
        put(73.0, 0.05 * tone(f, 16.0, 5, 0.5, 0.5), 1.0, 0.6)
    pcm = out[:, :n] + 1e-5 * rng.standard_normal((2, n))
    mix = {1: [pcm.mean(0)], 2: [pcm[0], pcm[1]]}.get(
        channels, [pcm[0], pcm[1]] + [(0.6 - 0.1 * c) * np.roll(pcm[c % 2], 37 * c) for c in range(channels - 2)])
    data = np.clip(np.stack(mix, 1) * 32767, -32768, 32767).astype("<i2")
    with wave.open(path, "wb") as w:
        w.setnchannels(channels)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes(data.tobytes())
    return path


def layout(header, size):
    """The fields of AudioFeatures as the compiler lays them out, from the header: name -> (numpy type, offset, count);
    checked against the size the build itself wrote."""
    text = re.sub(r"//[^\n]*", "", re.sub(r"/\*.*?\*/", "", io.open(header, encoding="utf-8").read(), flags=re.S))
    start = text.index("struct AudioFeatures")
    body = text[text.index("{", start) + 1:text.index("\n};", start)]
    kinds = {"float": ("<f4", 4), "int": ("<i4", 4), "bool": ("u1", 1), "double": ("<f8", 8)}
    const, fields, at, widest = {}, {}, 0, 1
    for statement in re.sub(r"\{[^{}]*\}", "", body).split(";"):
        words = statement.split(None, 1)
        if not words:
            continue
        m = re.match(r"\s*static\s+const(?:expr)?\s+int\s+(\w+)\s*=\s*(\d+)\s*$", statement)
        if m:
            const[m.group(1)] = int(m.group(2))
        if words[0] == "static":
            continue
        if words[0] not in kinds:
            sys.exit("%s: cannot read '%s'" % (header, " ".join(statement.split())))
        kind, width = kinds[words[0]]
        for item in words[1].split(","):
            m = re.match(r"\s*(\w+)\s*((?:\[\s*\w+\s*\]\s*)*)(?:=.*)?$", item, re.S)
            if not m:
                sys.exit("%s: cannot read '%s'" % (header, " ".join(item.split())))
            count = 1
            for n in re.findall(r"\w+", m.group(2)):
                count *= const.get(n) or int(n)
            at = -(-at // width) * width
            fields[m.group(1)] = (kind, at, count)
            at += width * count
            widest = max(widest, width)
    if -(-at // widest) * widest != size:
        sys.exit("%s describes %d bytes, the build wrote %d -- not its header (--old-header)?" % (header, at, size))
    return fields


def run_raw(exe, wav, out, env, traces):
    """One build over one track: its dump, its traces, what it printed and the processor time per block."""
    e = dict(os.environ, KALEIDO_NO_ACTIVATE="1", QT_QPA_PLATFORM="offscreen")
    e["PATH"] = QT_BIN + os.pathsep + e.get("PATH", "")
    if env:
        e.update([env.split("=", 1)])
    cmd = [exe, "--features-raw", wav, out]
    if traces:
        for t in TRACES:
            cmd += [t, out + t[1:]]
    p = subprocess.run(cmd, env=e, capture_output=True)
    text = p.stderr.decode("utf-8", "replace")
    m = re.search(r"analyser ([\d.]+) us, conditioner ([\d.]+) us", text)
    if p.returncode or not m:
        sys.exit("%s failed on %s:\n%s" % (exe, os.path.basename(wav), text[-600:]))
    said = [l for l in text.splitlines() if not l.startswith("features: ")]
    return said, float(m.group(1)), float(m.group(2))


def read_raw(path, header):
    """A dump as {(show, stage, name): array of the field per block}, and its number of blocks and block rate."""
    with open(path, "rb") as f:
        head = f.readline()
    info = dict(w.split("=", 1) for w in head.decode("ascii").split()[1:])
    size, signals = int(info["features"]), info["director"].split(",")
    fields = layout(header, size)
    feature = np.dtype({"names": list(fields), "itemsize": size, "offsets": [o for _, o, _ in fields.values()],
                        "formats": [(k, (c,)) for k, _, c in fields.values()]})
    show = np.dtype([("published", feature), ("conditioned", feature),
                     ("director", [(s, "<f4", (1,)) for s in signals])])
    data = np.fromfile(path, dtype=[(s, show) for s in info["shows"].split(",")], offset=len(head))
    if len(data) != int(info["blocks"]):
        sys.exit("%s is cut short" % path)
    return {(s, part, name): data[s][part][name] for s in data.dtype.names for part in show.names
            for name in show[part].names}, len(data), int(info["rate"]) / 480.0


def against(old_exe, old_header, wavs, times, only):
    """Runs both builds over every input (with `only`: those whose name contains it) and compares everything they put
    out byte by byte; the number of inputs on which anything differs."""
    header = os.path.join(ROOT, "Source", "AudioFeatures.h")
    tracks = [("chords", ensure(os.path.join(SCREEN, "chords.wav"), "make_chord_wav.py"), ""),
              ("structure 128", ensure(os.path.join(SCREEN, "structure128.wav"), "make_structure_wav.py"), "")]
    for name in ("broadband120", "review128"):
        if os.path.exists(os.path.join(ROOT, "Tools", name + ".wav")):
            tracks.append((name, os.path.join(ROOT, "Tools", name + ".wav"), ""))
    stress = make_stress(os.path.join(SCREEN, "stress_44k_2.wav"), 44100, 2)
    tracks += [("stress, 44.1 kHz stereo", stress, ""),
               ("stress, 48 kHz mono", make_stress(os.path.join(SCREEN, "stress_48k_1.wav"), 48000, 1), ""),
               ("stress, 96 kHz six channels", make_stress(os.path.join(SCREEN, "stress_96k_6.wav"), 96000, 6), "")]
    tracks += [("file %d" % (k + 1), w, "") for k, w in enumerate(wavs)]
    tracks += [("stress, " + s, stress, s) for s in SWITCHES]
    tracks = [t for t in tracks if only in t[0]] or sys.exit("no input is called '%s'" % only)
    paths = [os.path.join(SCREEN, "raw_%s_%d.bin" % (who, os.getpid())) for who in ("old", "new")]
    moved, seen, bad, blocks, values = set(), set(), 0, 0, 0
    print("%-34s %7s %7s  result" % ("input", "blocks", "fields"))
    for name, wav, env in tracks:
        said = [run_raw(exe, wav, out, env, True)[0] for exe, out in zip((old_exe, EDITOR), paths)]
        (a, na, rate), (b, nb, _) = read_raw(paths[0], old_header or header), read_raw(paths[1], header)
        both = [k for k in a if k in b]
        wrong = ["%d blocks, was %d" % (nb, na)] if na != nb else []
        parted = []                                                        # (first block, what), in the order of time
        for key in both if na == nb else []:
            x, y = np.ascontiguousarray(a[key]), np.ascontiguousarray(b[key])
            seen.add(key)
            if (x != x[0]).any():
                moved.add(key)
            values += x.size
            d = (x.view(np.uint8) != y.view(np.uint8)).reshape(na, -1).any(1)
            if d.any():
                i = int(np.argmax(d))
                j = int(np.argmax(x[i] != y[i])) if (x[i] != y[i]).any() else 0
                far = np.abs(y.astype(np.float64) - x.astype(np.float64))
                if min(x.min(), y.min()) >= 0 and max(x.max(), y.max()) <= 1:
                    far = np.minimum(far, 1 - far)                         # a phase that has wrapped in one of them
                parted.append((i, "%s %s %s: %d blocks, first at %.2f s, %.9g was %.9g, at most %.2g apart" %
                               (key + (int(d.sum()), i / rate, y[i][j], x[i][j], np.nanmax(far)))))
        wrong += [w for _, w in sorted(parted, key=lambda p: p[0])]
        for t in TRACES:
            if open(paths[0] + t[1:], "rb").read() != open(paths[1] + t[1:], "rb").read():
                wrong.append("%s differs" % t[2:])
        if said[0] != said[1]:
            wrong.append("the printed lines differ")
        blocks += na
        bad += bool(wrong)
        print("%-34s %7d %7d  %s" % (name, na, len(both), "DIFFERENT" if wrong else "identical"))
        for w in wrong[:12]:
            print("    " + w)
        if len(wrong) > 12:
            print("    ... and %d more" % (len(wrong) - 12))
    alone = [sorted({k[2] for k in u if k not in v}) for u, v in ((a, b), (b, a))]
    print("%d inputs, %d blocks, %d values compared" % (len(tracks), blocks, values))
    for who, names in zip(("old", "new"), alone):
        if names:
            print("only in the %s build: %s" % (who, ", ".join(names)))
    still = {k[2] for k in seen} - {k[2] for k in moved}
    print("never moved on any input, so not shown to be the same: %s" % (", ".join(sorted(still)) or "none"))

    if times:
        print("\nprocessor time per block, us (median of %d runs in turns, the least in brackets)" % times)
        for name, wav, _ in [t for t in tracks if not t[2]]:
            cost = np.array([[run_raw(exe, wav, out, "", False)[1:] for exe, out in zip((old_exe, EDITOR), paths)]
                             for _ in range(times)])
            mid, low = np.median(cost, 0), cost.min(0)
            print("%-34s analyser %6.2f -> %6.2f (%6.2f -> %6.2f)   conditioner %5.3f -> %5.3f (%5.3f -> %5.3f)" % (
                name, mid[0, 0], mid[1, 0], low[0, 0], low[1, 0], mid[0, 1], mid[1, 1], low[0, 1], low[1, 1]))
    for p in paths:
        for q in [p] + [p + t[1:] for t in TRACES]:
            if os.path.exists(q):
                os.remove(q)
    print("against %s: %s" % (os.path.basename(old_exe), "identical" if not bad else "%d input(s) DIFFER" % bad))
    return bad


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--update", action="store_true", help="write the current state as the baseline")
    ap.add_argument("--allow-missing", action="store_true",
                    help="skip broadband120.wav when it is absent (it is not in the repository; the CI runner has "
                         "only the two synthetic tracks)")
    ap.add_argument("--against", metavar="OLD.exe", help="compare every output bit for bit with an older build's")
    ap.add_argument("--wav", nargs="+", default=[], help="with --against: more inputs (16-bit PCM)")
    ap.add_argument("--times", type=int, default=0, metavar="N", help="with --against: time both builds, N runs each")
    ap.add_argument("--only", default="", metavar="TEXT", help="with --against: the inputs whose name contains TEXT")
    ap.add_argument("--old-header", metavar="FILE", help="with --against: the older build's AudioFeatures.h, if the "
                                                         "fields have changed since")
    a = ap.parse_args()
    if a.update and a.allow_missing:
        sys.exit("--update needs every track: a baseline without broadband120 would drop its checks for good")
    sys.stdout.reconfigure(encoding="utf-8")
    os.makedirs(SCREEN, exist_ok=True)
    if not os.path.exists(EDITOR):
        sys.exit("PresetEditor is not built: %s" % EDITOR)
    if a.against:
        return 1 if against(os.path.abspath(a.against), a.old_header, a.wav, a.times, a.only) else 0

    now = {"counts": {}, "stats": {}}

    # ---- chord changes ----
    chords = ensure(os.path.join(SCREEN, "chords.wav"), "make_chord_wav.py")
    f = features(chords)
    changes = truth(chords, "changes")
    up = rises(f["t"], f["harm_c"], 0.5)
    seen = sum(1 for c in changes if any(c - 0.3 <= u <= c + 1.0 for u in up))
    quiet = [(2.0, 30.0), (126.0, 156.0)]                    # the drone; the held chord under a melody
    false = sum(1 for u in up if any(lo <= u < hi for lo, hi in quiet))
    now["counts"]["chord_changes_seen"] = seen
    now["counts"]["chord_changes_total"] = len(changes)
    now["counts"]["chord_false_alarms"] = false
    now["stats"]["chords"] = stats(f, 12.0)

    # ---- drops and tempo ----
    struct_wav = ensure(os.path.join(SCREEN, "structure128.wav"), "make_structure_wav.py")
    f = features(struct_wav)
    drops = truth(struct_wav, "drops")
    steps = f["t"][1:][np.diff(f["drops"]) > 0]
    now["counts"]["drops_seen"] = sum(1 for d in drops if any(d - 0.2 <= s <= d + 1.875 for s in steps))
    now["counts"]["drops_total"] = len(drops)
    now["counts"]["drops_false"] = sum(1 for s in steps if not any(d - 0.2 <= s <= d + 1.875 for d in drops))
    bpm = f["bpm"][(f["t"] >= 16.0) & (f["bpm"] > 0)]
    now["counts"]["bpm_128_median"] = round(float(np.median(bpm)), 1) if bpm.size else 0.0
    now["stats"]["structure128"] = stats(f, 16.0)

    bb = os.path.join(ROOT, "Tools", "broadband120.wav")
    if os.path.exists(bb) or not a.allow_missing:
        f = features(bb)
        bpm = f["bpm"][(f["t"] >= 8.0) & (f["bpm"] > 0)]
        now["counts"]["bpm_120_median"] = round(float(np.median(bpm)), 1) if bpm.size else 0.0
        now["stats"]["broadband120"] = stats(f, 8.0)
    else:
        print("broadband120.wav is absent -- its tempo and features are not checked (--allow-missing)")
        now["counts"]["bpm_120_median"] = 120.0

    c = now["counts"]
    print("chord changes seen  %d of %d, %d false alarm(s)" % (c["chord_changes_seen"], c["chord_changes_total"],
                                                               c["chord_false_alarms"]))
    print("drops seen          %d of %d, %d false" % (c["drops_seen"], c["drops_total"], c["drops_false"]))
    print("tempo               %.1f BPM (128), %.1f BPM (120)" % (c["bpm_128_median"], c["bpm_120_median"]))

    if a.update or not os.path.exists(BASELINE):
        io.open(BASELINE, "w", encoding="utf-8").write(json.dumps(now, indent=1, sort_keys=True) + "\n")
        print("baseline written: %s" % BASELINE)
        return 0

    base = json.load(io.open(BASELINE, encoding="utf-8"))
    bad = []
    bc = base["counts"]
    for k in ("chord_changes_seen", "drops_seen"):
        if c[k] < bc.get(k, 0):
            bad.append("%s %d < %d" % (k, c[k], bc[k]))
    for k in ("chord_false_alarms", "drops_false"):
        if c[k] > bc.get(k, 0):
            bad.append("%s %d > %d" % (k, c[k], bc[k]))
    for k, want in (("bpm_128_median", 128.0), ("bpm_120_median", 120.0)):
        if abs(c[k] - want) > 2.0:
            bad.append("%s %.1f, not %g +-2" % (k, c[k], want))
    for track, feats in now["stats"].items():
        for name, s in feats.items():
            b = base["stats"].get(track, {}).get(name)
            if b is None:
                continue
            if b["moves"] and not s["moves"]:
                bad.append("%s: %s no longer moves" % (track, name))
            for q in ("mean", "p90"):
                if abs(s[q] - b[q]) > TOL * max(1.0, abs(b[q])):
                    bad.append("%s: %s %s %.4f, was %.4f" % (track, name, q, s[q], b[q]))
    for b in bad:
        print("  CHANGED  " + b)
    print("analyzer: %s" % ("as the baseline" if not bad else "%d difference(s) -- look, then --update" % len(bad)))
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
