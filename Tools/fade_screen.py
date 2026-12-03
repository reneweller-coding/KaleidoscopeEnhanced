# -*- coding: utf-8 -*-
r"""Screen a preset's fades for jumps: the preset run as a show, the whole clip measured, every hit placed against
the scene fades.

Tools/jump_screen.py holds each scene on the review bench and measures the 25 s between two fades: the bench fades in
0.8 s by a cross-fade, and the windows start 3 s after it.  So nothing looked at a fade as a show makes it -- the
preset's own transitions over their real lengths (a calm preset's floor of 8 or 10 s), a scene's first seconds seen
through the fade, the handover at the fade's end, the overlays changing beside it.  This runs a copy of the preset
that is not a bench (its name does not start with "Test"), with the solos shortened so that a fade comes every 15 to
20 s, as a video export with the scheduler's FADE lines, and measures every frame of it:

    jump    the picture's structure changes more than FACTOR times the median of the 30 frames around (the frames
            normalised to zero mean and unit deviation, as in jump_screen.py)
    level   the frame's mean colour steps by more than LEVEL (R + G + B, 8 bit) and FACTOR times its neighbourhood --
            a step in brightness, which the normalised frames cannot see
    flick   the frame's mean colour is unlike both neighbours' (jump_screen.py's flicker)

and says where each hit lies: at a fade's start or end (within NEAR frames), inside the fade, within AFTER seconds
after it, or in a solo.  A light pulse on a kick is a level hit in a solo and no finding; a level hit on a fade's
first or last frame is one.  Beside the single hits it prints the mean of all fades around their start and their
end (the change of each frame against its neighbourhood, frame by frame): a small step every fade makes at the same
frame stands out there even where no single one crosses a threshold.

    python Tools/fade_screen.py SpaceAmbient                       # 20 minutes of the preset as a show
    python Tools/fade_screen.py Ambient --minutes 10 --run 1       # another run (its own seed, video and rows)
    python Tools/fade_screen.py SpaceAmbient --solo 4,6 --seed 9
    python Tools/fade_screen.py --report SpaceAmbient              # what the runs so far measured
    python Tools/fade_screen.py SpaceAmbient --run 5 --music calm.wav   # another music, looped to the run's length

The screening's own music (the tracks of .screen/music) has a beat throughout: with it every fade is four beats long
and so the preset's floor (8 or 10 s).  A preset's own fade time (SpaceAmbient: 22 to 45 s) shows only under music
without a beat -- --music with a pad or a drone.

Everything lands in .screen/jumps/Show<preset>/: the videos and logs (kept: a hit is read frame by frame),
fades.tsv (run, start, length, the scene going, the scene coming, the transition, hits), hits.tsv (run, kind, time,
ratio, phase, seconds into the phase, going -> coming, transition) and a strip of four frames around every jump and
flicker frame.

A fade's first and last frame are taken from the run's knob log (KALEIDO_KNOB_LOG, show<run>.knob: a line per frame
for every shader drawn), not from its FADE line: a fade towards a scene whose program or model is still being built
is parked at its start, and in an export, which renders several times faster than the helper builds, it begins up
to 1.8 s of video after its line.  The same log says which shaders were drawn in the frame of a hit and what their
knobs and clocks were.  Two runs with the same seed show the same fades, but not the same frames: what is still
being built comes in a few frames earlier or later.  A fade of 0.8 s is a cut the export asks for at a track's
boundary (the live show takes a new song as a natural change).
"""
import argparse
import io
import os
import re
import subprocess
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import jump_screen as js  # noqa: E402

ROOT, REL, FPS = js.ROOT, js.REL, js.FPS
W, H = 320, 180
FACTOR, FLOOR, FLICK = js.FACTOR, js.FLOOR, js.FLICK
LEVEL = 6.0                       # a level step: the mean colour moves this far in one frame (R + G + B, 8 bit)
NEAR = 3                          # frames around a fade's first or last frame that count as "at" it
AFTER = 3.0                       # seconds after a fade that are still its own (jump_screen.py's GUARD_IN)
SPAN = 10                         # frames each side in the mean of all fades
STRIPS = 40                       # picture strips written per run at most
FADE = re.compile(r"^FADE (\S+) via (\S+): ([0-9.]+) s .* at ([0-9.]+) s")


def base(path):
    """A shader's name without folder and extension."""
    return re.sub(r".*[\\/]", "", path).replace(".frag", "")


def show_preset(preset, pname, solo):
    """Writes a copy of the preset that runs as a show with short solos; returns its path."""
    src = io.open(os.path.join(ROOT, "Presets", preset + ".xml"), encoding="latin-1", newline="").read()
    head = re.search(r"<configuration\b[^>]*>", src)
    if not head:
        raise SystemExit("%s: no <configuration>" % preset)
    tag = re.sub(r'ConfigurationName="[^"]*"', 'ConfigurationName="%s"' % pname, head.group(0))
    tag = re.sub(r'timeTextureSoloMin="\d+"', 'timeTextureSoloMin="%d"' % solo[0], tag)
    tag = re.sub(r'timeTextureSoloMax="\d+"', 'timeTextureSoloMax="%d"' % solo[1], tag)
    if "hidden=" not in tag:
        tag = tag.replace("<configuration", '<configuration hidden="true"', 1)
    src = src[:head.start()] + tag + src[head.end():]

    def scene(m):
        t = re.sub(r'minTimeSolo="\d+"', 'minTimeSolo="%d"' % solo[0], m.group(0))
        return re.sub(r'maxTimeSolo="\d+"', 'maxTimeSolo="%d"' % solo[1], t)

    src = re.sub(r"<TextureShader\b[^>]*>", scene, src)
    path = os.path.join(ROOT, "Presets", pname + ".xml")
    io.open(path, "w", encoding="latin-1", newline="").write(src)
    return path


def looped(path, secs, work):
    """The wav looped to the run's length (44.1 kHz stereo, as the screening's music)."""
    out = os.path.join(work, "loop_%s_%d.wav" % (os.path.splitext(os.path.basename(path))[0], secs))
    if not os.path.exists(out):
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-stream_loop", "-1", "-i", path, "-t", str(secs), "-ac", "2",
                        "-ar", "44100", "-c:a", "pcm_s16le", out], check=True)
    return out


def export(preset, run, minutes, solo, seed, work, music=""):
    """Runs the show; returns (video, log text)."""
    pname = "JumpShow%02d" % run
    path = show_preset(preset, pname, solo)
    secs = int(minutes * 60)
    wav = looped(music, secs, work) if music else js.music(secs, work)
    video = os.path.join(work, "show%02d.mp4" % run)
    ini = os.path.join(work, "show%02d.ini" % run)
    io.open(ini, "w").write("")
    env = dict(os.environ, KALEIDO_SETTINGS=ini, KALEIDO_NO_ACTIVATE="1", KALEIDO_MAX_RUNTIME_SECS="5400",
               KALEIDO_SEED=str(seed), KALEIDO_FADE_LOG="1", KALEIDO_NP_FAKE="none|none@999999")
    env.pop("KALEIDO_MOD", None)  # the modulation as the preset and the settings' default have it
    knob = os.path.join(work, "show%02d.knob" % run)
    if os.path.exists(knob):
        os.remove(knob)
    env["KALEIDO_KNOB_LOG"] = knob  # a line per frame and shader drawn: the frames a transition really ran
    try:
        r = subprocess.run([os.path.join(REL, "Kaleidoscope.exe"), "-c", pname, "-e", wav, "-g", "640x360", "-p",
                            str(FPS), "-d", video, "-t", "0"], cwd=REL, env=env, capture_output=True, text=True,
                           encoding="utf-8", errors="replace", timeout=5400)
        log = (r.stdout or "") + (r.stderr or "")
    finally:
        os.remove(path)
    io.open(os.path.join(work, "show%02d.log" % run), "w", encoding="utf-8").write(log)
    return video, log


def profile(video):
    """The clip frame by frame without holding it: (d, m) -- the normalised structure change of each frame against
    the one before (d[i]: frame i + 1 against frame i) and each frame's mean colour."""
    p = subprocess.Popen(["ffmpeg", "-v", "error", "-i", video, "-vf", "scale=%d:%d" % (W, H), "-f", "rawvideo",
                          "-pix_fmt", "rgb24", "-"], stdout=subprocess.PIPE)
    size = W * H * 3
    d, m, last = [], [], None
    while True:
        raw = p.stdout.read(size * 120)
        if not raw:
            break
        f = np.frombuffer(raw[:len(raw) // size * size], np.uint8).reshape(-1, H, W, 3).astype(np.float32)
        m.append(f.mean(axis=(1, 2)))
        g = f @ np.array([0.299, 0.587, 0.114], np.float32)
        g = (g - g.mean(axis=(1, 2), keepdims=True)) / np.maximum(g.std(axis=(1, 2), keepdims=True), 2.0)
        if last is not None:
            g = np.concatenate([last, g])
        d.append(np.abs(g[1:] - g[:-1]).mean(axis=(1, 2)))
        last = g[-1:]
    p.wait()
    return np.concatenate(d), np.concatenate(m)


def against(x, i, floor):
    """x[i] against the median of the 30 values around it."""
    lo, hi = max(0, i - 15), min(len(x), i + 16)
    nb = np.concatenate([x[lo:i], x[i + 1:hi]])
    return x[i] / max(float(np.median(nb)), floor) if len(nb) >= 5 else 0.0


def drawn(knob):
    """From the run's knob log (KALEIDO_KNOB_LOG: a line per frame for every shader drawn): the runs of frames each
    transition was drawn, in the order they began -- [(name, first second, seconds)].  A frame ends when a shader
    comes a second time."""
    frame, seen, runs = 0, set(), []
    last = {}
    for line in io.open(knob, encoding="utf-8", errors="replace"):
        name = line.split(" ", 1)[0]
        if name in seen:
            frame += 1
            seen = set()
        seen.add(name)
        if "Transitions" not in name:
            continue
        r = last.get(name)
        if r is not None and r[2] >= frame - 1:
            r[2] = frame
        else:
            r = [base(name), frame, frame]
            last[name] = r
            runs.append(r)
    return [(n, a / FPS, (b - a + 1) / FPS) for n, a, b in sorted(runs, key=lambda r: r[1])]


def phase(t, fades):
    """Where the time lies: (phase, seconds into it, index of the fade or -1)."""
    near = NEAR / FPS
    for k, (at, dur, _b, _tr) in enumerate(fades):
        if abs(t - at) <= near:
            return "start", t - at, k
        if abs(t - (at + dur)) <= near:
            return "end", t - (at + dur), k
        if at < t < at + dur:
            return "fade", t - at, k
        if at + dur < t <= at + dur + AFTER:
            return "after", t - (at + dur), k
    return "solo", 0.0, -1


def measure(video, log, run, work):
    """The clip's hits and its fades; returns (fade rows, hit rows, the mean of all fades around start and end)."""
    fades = [(float(m.group(4)), float(m.group(3)), base(m.group(1)), base(m.group(2)))
             for m in (FADE.match(line) for line in log.splitlines()) if m]
    # The frames each transition was really drawn (the knob log), where there is one: a fade held at its start for
    # a model that is still loading (RenderPipeline: the scheduler's clocks are shifted while the worker loads) runs
    # longer than its FADE line says, and its end lies that much later.
    knob = os.path.join(work, "show%02d.knob" % run)
    if os.path.exists(knob):
        runs = drawn(knob)
        if len(runs) == len(fades) and all(r[0] == f[3] for r, f in zip(runs, fades)):
            late = [(r[2] - f[1], f[2]) for r, f in zip(runs, fades) if r[2] - f[1] > 0.1]
            fades = [(r[1], r[2], f[2], f[3]) for r, f in zip(runs, fades)]
            for extra, name in late:
                print("the fade to %s ran %.2f s longer than its FADE line says" % (name, extra))
        else:
            print("knob log: %d transition runs against %d FADE lines -- the FADE lines' times are used" % (
                len(runs), len(fades)))
    d, m = profile(video)
    s = np.abs(np.diff(m, axis=0)).sum(axis=1)          # s[i]: frame i + 1 against frame i, as d[i]
    alt = np.zeros(len(m))
    alt[1:-1] = (np.abs(m[1:-1] - m[:-2]).sum(axis=1) + np.abs(m[1:-1] - m[2:]).sum(axis=1)
                 - np.abs(m[:-2] - m[2:]).sum(axis=1)) / 2
    hits, strips = [], 0
    for i in range(int(2.0 * FPS), len(d) - 15):          # the first two seconds are the show's own start
        t = (i + 1) / FPS
        found = []
        if d[i] > FLOOR:
            r = against(d, i, 0.01)
            if r > FACTOR:
                found.append(("jump", r))
        if s[i] > LEVEL:
            r = against(s, i, 0.3)
            if r > FACTOR:
                found.append(("level", r))
        if alt[i + 1] > FLICK:
            found.append(("flick", alt[i + 1]))
        for kind, r in found:
            ph, into, k = phase(t, fades)
            going = fades[k - 1][2] if k > 0 else "?"
            coming, tr = (fades[k][2], fades[k][3]) if k >= 0 else ("", "")
            if k < 0:                                      # in a solo: the scene of the last fade before
                before = [f for f in fades if f[0] + f[1] < t]
                going = before[-1][2] if before else "?"
            hits.append((run, kind, round(t, 3), round(float(r), 1), ph, round(into, 2), going, coming, tr))
            # A strip of the four frames around a jump or a flicker frame (a level step is a number, not a picture;
            # at most STRIPS a run).  Sought by time: with select='between(n, ...)' ffmpeg decoded the clip from its
            # start for every strip -- 159 strips of a 20-minute clip took longer than its export.
            if kind != "level" and strips < STRIPS:
                strips += 1
                strip = os.path.join(work, "hit_%02d_%06d_%s.png" % (run, i + 1, kind))
                subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", "%.3f" % ((i - 1) / FPS), "-i", video, "-vf",
                                "scale=480:270,tile=4x1", "-frames:v", "1", strip])
    rows = []
    for k, (at, dur, b, tr) in enumerate(fades):
        mine = [h for h in hits if h[4] != "solo" and h[7] == b and at - 0.2 <= h[2] <= at + dur + AFTER]
        rows.append((run, at, dur, fades[k - 1][2] if k else "?", b, tr,
                     " ".join("%s:%s%+.2f" % (h[1], h[4], h[5]) for h in mine)))
    # the mean of all fades: each frame's change against its neighbourhood, around the first and the last frame
    mean = {}
    for key, x, floor in (("d", d, 0.01), ("s", s, 0.3)):
        for edge in ("start", "end"):
            acc = []
            for at, dur, _b, _tr in fades:
                c = int(round((at if edge == "start" else at + dur) * FPS)) - 1
                if c - SPAN - 15 < 0 or c + SPAN + 16 > len(x):
                    continue
                acc.append([against(x, c + j, floor) for j in range(-SPAN, SPAN + 1)])
            mean[(key, edge)] = (np.array(acc), len(acc))
    return rows, hits, mean


def report(work):
    """Prints what fades.tsv and hits.tsv hold."""
    fades = [l.rstrip("\n").split("\t") for l in io.open(os.path.join(work, "fades.tsv"), encoding="utf-8")
             if l.strip()]
    hits = [l.rstrip("\n").split("\t") for l in io.open(os.path.join(work, "hits.tsv"), encoding="utf-8")
            if l.strip()]
    print("%d fades measured, %d with a hit at or in them" % (len(fades), sum(1 for f in fades if f[6])))
    by = {}
    for h in hits:
        by[(h[1], h[4])] = by.get((h[1], h[4]), 0) + 1
    print("hits by kind and phase: " + ", ".join("%s/%s %d" % (k[0], k[1], n) for k, n in sorted(by.items())))
    print("%-4s %-6s %9s %7s %-6s %6s  %s" % ("run", "kind", "at", "ratio", "phase", "into", "going -> coming via"))
    for h in hits:
        if h[4] == "solo" and h[1] == "level":
            continue
        print("%-4s %-6s %9s %7s %-6s %6s  %s -> %s via %s" % tuple(h))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("preset")
    ap.add_argument("--minutes", type=float, default=20.0)
    ap.add_argument("--solo", default="5,9", help="the scenes' solo, shortest and longest seconds")
    ap.add_argument("--run", type=int, default=0, help="number of the run (its preset copy, video and rows)")
    ap.add_argument("--seed", type=int, default=-1, help="the show's seed (default: 5 + the run's number)")
    ap.add_argument("--report", action="store_true")
    ap.add_argument("--remeasure", action="store_true", help="measure the run's kept video again, no export")
    ap.add_argument("--music", default="", help="a wav to play instead of the screening's tracks (looped)")
    a = ap.parse_args()
    work = os.path.join(ROOT, ".screen", "jumps", "Show" + a.preset)
    os.makedirs(work, exist_ok=True)
    if a.report:
        report(work)
        return
    solo = [int(x) for x in a.solo.split(",")]
    if a.remeasure:
        video = os.path.join(work, "show%02d.mp4" % a.run)
        log = io.open(os.path.join(work, "show%02d.log" % a.run), encoding="utf-8").read()
    else:
        video, log = export(a.preset, a.run, a.minutes, solo, a.seed if a.seed >= 0 else 5 + a.run, work,
                            a.music)
    if not os.path.exists(video):
        raise SystemExit("no video (see %s)" % os.path.join(work, "show%02d.log" % a.run))
    rows, hits, mean = measure(video, log, a.run, work)
    for name, new in (("fades.tsv", rows), ("hits.tsv", hits)):
        path = os.path.join(work, name)
        old = [l for l in io.open(path, encoding="utf-8")] if os.path.exists(path) else []
        old = [l for l in old if l.split("\t")[0] != str(a.run)]   # this run's rows are replaced
        io.open(path, "w", encoding="utf-8").write(
            "".join(old) + "".join("\t".join(str(x) for x in r) + "\n" for r in new))
    print("run %d: %d fades, %d hits (%d at or in a fade, level steps in a solo not counted)" % (
        a.run, len(rows), len(hits), sum(1 for h in hits if h[4] != "solo")), flush=True)
    for key, title in (("d", "structure"), ("s", "level")):
        for edge in ("start", "end"):
            acc, n = mean[(key, edge)]
            if not n:
                continue
            print("%s around the fades' %s (%d fades; each frame against its neighbourhood, frames %+d..%+d):" % (
                title, edge, n, -SPAN, SPAN))
            print("  mean   " + " ".join("%5.2f" % v for v in acc.mean(axis=0)))
            print("  median " + " ".join("%5.2f" % v for v in np.median(acc, axis=0)))
            print("  max    " + " ".join("%5.1f" % v for v in acc.max(axis=0)))
    report(work)


if __name__ == "__main__":
    main()
