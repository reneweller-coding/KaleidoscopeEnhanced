# -*- coding: utf-8 -*-
"""Every class of the 2D chain lab, alone and in motion: does its picture jump or flicker?

    python Tools/chain_sweep.py OUTDIR [STAGES] [PRESET] [SECONDS]

STAGES is any of A B C D P (default all).  Per stage the app exports one video (KALEIDO_ACT_SWEEP: the acts run through
the stage's classes, SECONDS each, 8 unless given; the nested pieces need 45 to come round once), and every frame step is measured in 16 x 9 tiles.  A step far above its
surroundings counts as a jump; the table lists the classes with the most of them and with the liveliest tiles, and
OUTDIR keeps the videos, the logs and one sheet per stage."""
import io, os, re, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
import numpy as np

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
REL = os.path.join(ROOT, "Release")
W, H, FPS = 160, 90, 30
HOLD = float(sys.argv[4]) if len(sys.argv) > 4 else 8.0

def preset_file(name, src_preset):
    """A preset with the lab's entry of one preset alone, held for the whole export."""
    src = io.open(os.path.join(ROOT, "Presets", src_preset + ".xml"), encoding="utf-8").read()
    allp = io.open(os.path.join(ROOT, "Presets", "Komplett.xml"), encoding="utf-8").read()
    fx = re.search(r"[ \t]*<CombineShader\b[^>]*[\\/]FxPlain\.frag\"[^>]*>.*?</CombineShader>", allp, re.S).group(0)
    lab = re.search(r"[ \t]*<TextureShader\b[^>]*[\\/]ChainLab2D\.frag\"[^>]*>.*?</TextureShader>", src, re.S).group(0)
    lab = re.sub(r'minTimeSolo="\d+" maxTimeSolo="\d+"', 'minTimeSolo="2000" maxTimeSolo="2100"', lab)
    head = re.search(r"<configuration[^>]*>", src).group(0).replace('hidden="true"', "")
    head = re.sub(r'ConfigurationName="[^"]*"', 'ConfigurationName="%s" hidden="true"' % name, head)
    path = os.path.join(ROOT, "Presets", name + ".xml")
    io.open(path, "w", encoding="utf-8").write('<?xml version="1.0" encoding="utf-8" ?>\n%s\n%s\n%s\n</configuration>\n' % (head, lab, fx))
    return path

def export(out, st, count, src_preset):
    """Runs the export of one stage; returns the video and the worlds [(second, class)]."""
    name = "_sweep_%s" % st
    base = os.path.join(out, name)
    secs = count * HOLD + 4
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-stream_loop", "-1", "-i", os.path.join(ROOT, "Tools", "review128.wav"),
                    "-t", "%g" % secs, base + ".wav"], check=True)
    io.open(base + ".ini", "w").write("")
    env = dict(os.environ, KALEIDO_SETTINGS=base + ".ini", KALEIDO_NO_ACTIVATE="1", KALEIDO_SEED="7", KALEIDO_ACT_SWEEP="%s%g" % (st, HOLD),
               KALEIDO_MAX_RUNTIME_SECS="1500", KALEIDO_NP_FAKE="none|none@999999")
    xml = preset_file(name, src_preset)
    try:
        r = subprocess.run([os.path.join(REL, "Kaleidoscope.exe"), "-c", name, "-e", base + ".wav", "-g", "480x270", "-p", str(FPS),
                            "-d", base + ".mp4", "-t", "0"], cwd=REL, env=env, capture_output=True, timeout=1200)
    finally:
        os.remove(xml)
    log = (r.stdout + r.stderr).decode("utf-8", "replace")
    io.open(base + ".txt", "w", encoding="utf-8").write(log)
    if re.search(r"error C\d+", log):
        raise SystemExit("shader error, see %s.txt" % base)
    worlds = [(float(t), c.split(" (second")[0]) for c, t in re.findall(r"^ACT \S+ world [^:]*: (.*), t=([\d.]+)", log, re.M)]
    return base + ".mp4", worlds

def steps(video):
    """Per frame step the change of every tile, (n, 9, 16)."""
    p = subprocess.Popen(["ffmpeg", "-v", "error", "-i", video, "-vf", "scale=%d:%d:flags=area" % (W, H), "-f", "rawvideo", "-pix_fmt",
                          "rgb24", "-"], stdout=subprocess.PIPE)
    prev, rows = None, []
    while True:
        b = p.stdout.read(W * H * 3)
        if len(b) < W * H * 3:
            return np.array(rows)
        a = np.frombuffer(b, np.uint8).reshape(H, W, 3).astype(np.float32)
        if prev is not None:
            rows.append(np.abs(a - prev).mean(2).reshape(9, 10, 16, 10).mean((1, 3)))
        prev = a

def stage(args):
    out, st, count, src_preset = args
    video, worlds = export(out, st, count, src_preset)
    d = steps(video)
    around = np.stack([np.roll(d, k, 0) for k in (-3, -2, -1, 1, 2, 3)])
    med = np.median(around, 0)
    jump = (d > 12.0) & (d > 2.2 * (med + 0.6))
    rows = []
    for i, (t, c) in enumerate(worlds[:count]):
        a, b = int((t + 1.6) * FPS), int((worlds[i + 1][0] - 0.2 if i + 1 < len(worlds) else t + HOLD - 0.4) * FPS)
        if b - a < 30 or b > len(d):
            continue
        s, j = d[a:b], jump[a:b]
        rows.append((int(j.sum()), float(np.where(j, s, 0).max()), float(np.quantile(s.reshape(len(s), -1).max(1), 0.9)), float(s.mean()), c, t))
    sheet = os.path.join(out, "_sweep_%s.jpg" % st)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", "5", "-i", video, "-vf", "fps=1/%.4f,scale=240:135,tile=9x%d" % (
        (worlds[-1][0] - worlds[0][0]) / max(len(worlds) - 1, 1), (len(rows) + 8) // 9), "-frames:v", "1", sheet], check=True)
    return st, rows

def main():
    out = os.path.abspath(sys.argv[1])
    os.makedirs(out)
    stages = sys.argv[2] if len(sys.argv) > 2 else "ABCDP"
    src_preset = sys.argv[3] if len(sys.argv) > 3 else "Komplett"
    lab = io.open(os.path.join(ROOT, "Scene2D", "ChainLab2D.frag"), encoding="utf-8").read()
    knob = {"P": "pieceP"}
    count = {s: len(re.search(r"// @chainclasses %s (.*)" % knob.get(s, "chain%sP" % s), lab).group(1).split("|")) - 1 for s in stages}
    with ThreadPoolExecutor(2) as pool:
        for st, rows in pool.map(stage, [(out, s, count[s], src_preset) for s in stages]):
            print("stage %s: %d of %d classes seen, %d with jumps" % (st, len(rows), count[st], sum(r[0] > 0 for r in rows)))
            for n, top, lively, mean, c, t in sorted(rows, reverse=True):
                if n > 0 or lively > 24.0:
                    print("  %3d tile jumps, strongest %5.1f, lively %5.1f, mean step %5.2f  %s (t=%.0f)" % (n, top, lively, mean, c, t))

if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    main()
