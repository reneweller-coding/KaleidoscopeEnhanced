# -*- coding: utf-8 -*-
r"""Screen the whole scene catalogue by MEASURING it instead of watching it.

Watching 831 scenes is hopeless -- the scheduler picks at random, so seeing
them all by chance takes several times the catalogue's length and still leaves
gaps.  This walks the catalogue deterministically, records it, and reduces
every scene's window to a handful of numbers.  What comes out is a ranked list
of scenes that show nothing, hold still, or strobe.

    python Tools/screen.py                       # the whole catalogue
    python Tools/screen.py --preset SpaceAmbient # only that preset's scenes
    python Tools/screen.py --scenes A,B,C        # only these, one chunk
    python Tools/screen.py --report              # re-rank what was measured
    python Tools/screen.py --resume              # continue an interrupted run

Everything lands in `.screen/` (gitignored): the chunk configs, the render
logs, `metrics_NN.json` per chunk and `metrics.json` for the whole run.

WHY IT LOOKS LIKE THIS -- every rule below cost a wasted run to find:

* The recorder writes its MP4 only AFTER the app exits, with its own ffmpeg.
  Waiting for the file's size to settle measures a file that does not exist
  yet, so we wait for it to APPEAR first.  And a chunk that measured nothing
  keeps its recording: "0 windows" is a symptom, not a licence to delete.
* Without KALEIDO_SEED the scenes re-roll their parameters every run and the
  same shader measures 0.015 or 0.036 depending on the throw.  Pinned here,
  because a screening that cannot be repeated cannot be compared.
* The screening WAV's loud/quiet edge is a frame difference of its own and
  reports every audio-reactive scene as a strobe.  The edge is ramped AND the
  frames around it are dropped from the strobe statistic.
* `luma_med` is the median over PIXELS.  For a starfield that is legitimately
  0.0, so darkness alone is useless as a criterion -- what matters is whether
  there is any STRUCTURE (spatial_std) and any MOTION.
"""
import argparse, atexit, io, json, math, os, re, struct, subprocess, sys, threading, time, wave

import numpy as np

from private_settings import PrivateSettings

# The windows a screening starts run on a private copy of the settings (KALEIDO_SETTINGS): the adaptive resolution
# writes its result into the file, and the user's own file must stay exactly as it is.
_PS = None


def settings_env(env, slot=0):
    """env plus KALEIDO_SETTINGS on a fresh copy of the user's settings (removed when the run ends); one per slot, so
    windows side by side (--jobs) never write one file."""
    global _PS
    if _PS is None:
        _PS = PrivateSettings("screen")
        atexit.register(_PS.close)
    env["KALEIDO_SETTINGS"] = _PS.path(slot)
    return env

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WORK = os.path.join(ROOT, ".screen")
RELEASE = os.path.join(ROOT, "Release")
# The folder the app runs from (its exe, its scene-cost.json); KALEIDO_SCREEN_DIR points at another build.
APP_DIR = os.environ.get("KALEIDO_SCREEN_DIR", RELEASE)
# KALEIDO_NP_FAKE for every run: a scripted media session that never names a track (see render()).
NP_QUIET = "none|none@999999"
# The screening renders as a video export (Kaleidoscope.exe -e) on the frame clock, as fast as the GPU allows: the
# measurement below looks at 160 x 90 at 5 fps, and the scene cost is the GPU time of each frame at the size a show
# runs at.  Until 16.10.2026 it was a real-time recording (-x): 1430 scenes x 8 s = more than three hours of waiting.
EXPORT_SIZE, EXPORT_FPS = "1920x1080", 15
KOMPLETT = os.path.join(ROOT, "Presets", "Komplett.xml")

# Analysis raster.  160x90 is small on purpose: it is a structure measure, not
# a screenshot, and one ffmpeg decode per chunk beats thousands of PNG files.
FPS, W, H = 5.0, 160, 90
GUARD_IN, GUARD_OUT = 2.0, 0.3        # skip the fade in/out of each window

# Thresholds.  The first set flagged 92 of 185 scenes and was useless; these
# flag about one in twelve, and roughly two thirds of those are real.
LEER_LUMA, LEER_STD = 0.030, 0.038    # both, or a dark space scene trips it
STARR_MOTION = 0.0025
BLITZ_STROBE = 12.0


# ---------------------------------------------------------------- config ----
BLOCK = re.compile(r"[ \t]*<(TextureShader|CombineShader|TransitionShader)\b[^>]*>.*?</\1>[ \t]*\n", re.S)
NAME  = re.compile(r'file="[^"]*[\\/](\w+)\.frag"')


def read_master():
    """Scene blocks from Komplett.xml, plus the two neutral overlays.

    A review harness must not paint anything over the scene being judged, so
    FxPlain is the only overlay and Crossfade the only transition.
    """
    src = io.open(KOMPLETT, encoding="utf-8").read()
    scenes, plain, cross = [], None, None
    for m in BLOCK.finditer(src):
        tag, blk = m.group(1), m.group(0)
        nm = NAME.search(blk.split(">", 1)[0])
        nm = nm.group(1) if nm else "?"
        if tag == "TextureShader":
            scenes.append((nm, blk))
        elif nm == "FxPlain":
            plain = blk
        elif nm == "Crossfade":
            cross = blk
    if not plain or not cross:
        sys.exit("FxPlain/Crossfade nicht in Komplett.xml gefunden")
    return scenes, plain, cross


def preset_names(preset):
    """Scene stems a generated preset contains (so --preset mirrors the show)."""
    p = os.path.join(ROOT, "Presets", preset + ".xml")
    if not os.path.exists(p):
        sys.exit("Preset nicht gefunden: " + p)
    src = io.open(p, encoding="utf-8", errors="replace").read()
    return {m.group(1) for m in NAME.finditer(src)}


FX_REF = "TunnelPlain"          # the catalogue's 2D reference scene


def write_fx_config(scenes, cross):
    """One config: a single fixed scene, every overlay, walked by KALEIDO_FX_SWEEP.

    Measuring an overlay needs the CONTENT underneath held still, otherwise a
    scene cut is indistinguishable from the overlay doing something.  Hence one
    reference scene for all of them -- the same one the catalogue images use, so
    the numbers and the pictures talk about the same thing.
    """
    src = io.open(KOMPLETT, encoding="utf-8").read()
    ref, fx = None, []
    for m in BLOCK.finditer(src):
        tag, blk = m.group(1), m.group(0)
        nm = NAME.search(blk.split(">", 1)[0])
        nm = nm.group(1) if nm else "?"
        if tag == "TextureShader" and nm == FX_REF and ref is None:
            ref = blk
        elif tag == "CombineShader":
            fx.append(blk)
    if ref is None:
        sys.exit("Referenzszene %s nicht in Komplett.xml" % FX_REF)
    xml = ('<?xml version="1.0" encoding="utf-8" ?>\n'
           '<configuration ImageDirectory="..\\\\Images" '
           'ConfigurationName="TestZZScreenFx" hidden="true" >\n\n'
           + ref + "\n" + "".join(fx) + cross + "</configuration>\n")
    io.open(os.path.join(ROOT, "Presets", "ZZScreenFx.xml"), "w",
            encoding="utf-8").write(xml)
    return [("ZZScreenFx", len(fx))]


def review_order(part):
    """The order the ENGINE will walk these in (review mode).

    Not the config order: SceneScheduler sorts the flat scenes first and the
    3D ones after, alphabetically inside each block, so a reviewer compares
    like with like.  Knowing the order is what lets the sacrificial entries
    below land where they are needed.
    """
    def key(item):
        name, blk = item
        head = blk.split(">", 1)[0]
        block = 1 if "Scene3D" in head or "scene3d" in head else 0
        return (block, name.lower())
    return sorted(part, key=key)


def write_chunks(scenes, plain, cross, per_chunk):
    """One review config per chunk.  The "Test" name prefix is what flips the
    engine into review mode, so the prefix is not cosmetic.

    Each chunk gets its first and last scene entered TWICE.  measure() drops
    the first and last window of every recording -- the first catches the app
    still coming up, the last runs past the end of the sweep where the
    scheduler takes back over -- and without the duplicates that would silently
    cost two real scenes per chunk.  With them, the sacrificial windows are
    copies and every scene still gets measured.
    """
    names = []
    for i in range(0, len(scenes), per_chunk):
        part = scenes[i:i + per_chunk]
        order = review_order(part)
        # Bei EINER Szene gibt es keine zwei verschiedenen Nachbarn -- dann
        # muss sie selbst beide Opferfenster stellen, sonst bleibt nach dem
        # Verwerfen der Raender gar nichts uebrig.  Genau dieser Fall ist die
        # Einzelpruefung, also der haeufigste Folgeschritt ueberhaupt, und er
        # hat stillschweigend 0 Fenster geliefert.
        first = order[0][1] if len(order) >= 2 else part[0][1]
        last = order[-1][1] if len(order) >= 2 else part[0][1]
        entries = [first] + [b for _, b in part] + [last]
        n = i // per_chunk + 1
        cfg = "ZZScreen%02d" % n
        xml = ('<?xml version="1.0" encoding="utf-8" ?>\n'
               '<configuration ImageDirectory="..\\\\Images" '
               'ConfigurationName="Test%s" hidden="true" >\n\n' % cfg
               + "".join(entries) + "\n" + plain + cross
               + "</configuration>\n")
        io.open(os.path.join(ROOT, "Presets", cfg + ".xml"), "w",
                encoding="utf-8").write(xml)
        names.append((cfg, len(entries)))
    return names


WAV_VERSION = 2   # 1 = Drone (keine Tonhoehe), 2 = Akkordbett + Lead + Bass + Drums


def write_wav(path, secs, cycle=8.0):
    """Loud/quiet cycle so every scene is seen in BOTH conditions.

    VERSION 2 IST MUSIK: ein C-Dur-Akkordbett (I-V-vi-IV), eine Lead-Melodie
    eine Oktave darueber, eine Basslinie und Drums bei 128 BPM -- gebaut aus
    Tools/make_structure_wav.py.  Die laute Haelfte hat alles, die leise nur
    Bett und Lead bei -12 dB, so dass eine TONHOEHE in beiden Haelften da ist.
    Version 1 war eine 55/82,5-Hz-Drone, die unter dem Tonhoehenbereich der
    Engine (60..1200 Hz) lag: eine Szene, die die
    Melodie schreibt, mass damit "leer".

    The edges are raised cosines: a hard switch is itself a frame difference
    and made every audio-reactive scene look like a strobe.

    KNOWN BLIND SPOT: the drone sits at 55 / 82.5 Hz, and the engine maps
    dominant pitch over 60..1200 Hz -- so this WAV has NO usable pitch, and a
    pitch-driven scene draws its pen at the bottom edge or lifts it.
    One that writes the melody measured "empty" (luma 0.000, std 0.033) in
    every screening for that reason alone; with Tools/review128.wav it writes a full glowing
    line mid-stave (std 0.078).  Confirm a pitch scene with real music before
    touching it.
    """
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import make_structure_wav as M
    sr = M.SR
    n = int(sr * secs)
    full = np.zeros(n + int(sr * M.BAR) + 1)
    soft = np.zeros_like(full)
    bars = int(secs / M.BAR) + 1
    for b in range(bars):
        bt = b * M.BAR
        M.add(soft, M.chord_bed(b, M.BAR, 0.16), bt)
        M.add(soft, M.lead(b, M.BAR, 0.20), bt)
        M.add(full, M.bass_line(b, M.BAR, 1.0), bt)
        for q in range(4):
            M.add(full, M.kick(), bt + q * M.SPB, 0.9)
            if q in (1, 3):
                M.add(full, M.snare(), bt + q * M.SPB, 0.55)
        for h in range(8):
            M.add(full, M.hat(), bt + h * M.SPB / 2, 0.18)
    t = np.arange(n) / sr
    ph = np.mod(t, cycle)
    half, ramp = cycle / 2.0, 0.35
    loud = np.where(ph < half, 1.0, 0.0)
    rise = ph < ramp
    loud[rise] = 0.5 * (1 - np.cos(np.pi * ph[rise] / ramp))
    fall = (ph > half - ramp) & (ph < half)
    loud[fall] = 0.5 * (1 + np.cos(np.pi * (ph[fall] - half + ramp) / ramp))
    sig = soft[:n] * (0.25 + 0.75 * loud) + full[:n] * loud
    sig = sig / (np.max(np.abs(sig)) + 1e-9) * 0.85
    w = wave.open(path, "wb")
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr)
    w.writeframes((sig * 32767).astype("<i2").tobytes()); w.close()


# ---------------------------------------------------------------- render ----
def newest_recording():
    d = os.path.join(RELEASE, "recordings")
    if not os.path.isdir(d):
        return None
    subs = sorted(x for x in os.listdir(d) if x.startswith("rec_"))
    return os.path.join(d, subs[-1]) if subs else None


def wait_for_video(folder, timeout=1500):
    """Wait for the MP4 to APPEAR, then for its size to settle.

    The recorder hands off to a separate ffmpeg after the app exits.  Checking
    only for a stable size measures a file that is not there yet -- two chunks
    once returned 0 windows that way, and the driver then deleted them.
    """
    last, stable, t0 = -1, 0, time.time()
    while time.time() - t0 < timeout:
        vid = None
        for cand in ("kaleidoscope.mp4", "video.mp4"):
            p = os.path.join(folder, cand)
            if os.path.exists(p):
                vid = p
                break
        if vid:
            n = os.path.getsize(vid)
            if n > 1_000_000 and n == last:
                stable += 1
                # A stable size is NOT enough.  `video.mp4` is the raw
                # intermediate the app writes while it runs; if the run was
                # interrupted it never gets its moov atom and ffmpeg cannot
                # read a single frame -- which then looks like "0 windows",
                # i.e. like a scene fault instead of a truncated file.
                if stable >= 2 and decodable(vid):
                    return vid
            else:
                stable = 0
            last = n
        time.sleep(5)
    return None


def decodable(vid):
    """True if ffmpeg can read at least one frame out of `vid`."""
    p = subprocess.run(["ffmpeg", "-v", "error", "-threads", "4", "-i", vid, "-frames:v", "1",
                        "-f", "rawvideo", "-"], capture_output=True)
    return len(p.stdout) > 0


def render(cfg, wav, log_path, hold, seed, kind="scene", time_start=0, extra_env=None, cost=True, tag=None, slot=0):
    """One chunk as a video export; returns the video's path (None if there is none).  cost: KALEIDO_COST_LOG (only
    for a run alone -- windows side by side share the GPU and inflate each other's times); tag names the video."""
    # Die Engine liest KALEIDO_SCENE_SWEEP mit qEnvironmentVariableIntValue:
    # "12.0" ergibt dort 0 und der Sweep laeuft schlicht nicht an -- die
    # Aufnahme sieht dann wie ein normaler Lauf aus und liefert null Fenster.
    var = "KALEIDO_FX_SWEEP" if kind == "fx" else "KALEIDO_SCENE_SWEEP"
    # KALEIDO_SOLO_SECS = Haltezeit: sceneProgress laeuft dann ueber das
    # Fenster, nicht ueber die Review-Spanne von 25 s -- sonst sieht das
    # Screening von einer inszenierten Szene (Assembly) nie das Ende.
    env = dict(os.environ, KALEIDO_SEED=str(seed),
               KALEIDO_TIME_START=str(int(time_start)),
               KALEIDO_SOLO_SECS=str(int(round(hold))))
    # The machine's media session stays out (20.11.2026, B2): the app asks the system what it is playing
    # (NowPlaying) and weaves the title, lyrics and artist into the picture -- a measurement run while the user played
    # something read up to 0.19 apart from the same run without.  A scripted session that never names a track keeps
    # the real one from being asked.
    env.setdefault("KALEIDO_NP_FAKE", NP_QUIET)
    if extra_env:
        env.update(extra_env)
    env[var] = str(int(round(hold)))
    if cost:
        env["KALEIDO_COST_LOG"] = "1"
    settings_env(env, slot)
    with io.open(log_path, "w", encoding="utf-8", errors="replace") as fh:
        # BELOW_NORMAL_PRIORITY_CLASS (0x4000): a screening run is a batch job
        # on a machine someone is using, so it yields to the foreground.
        # The dead man's switch: even if THIS script is killed, the window
        # it starts ends itself instead of rendering for ever -- once the WAV
        # it renders has run out, plus two minutes.  (A fixed 240 s cut every
        # chunk of 112 scenes off after 28 of them, 16.10.2026.)
        try:
            w = wave.open(wav)
            secs = w.getnframes() / float(w.getframerate())
            w.close()
        except (OSError, wave.Error):
            secs = 1200.0
        env["KALEIDO_MAX_RUNTIME_SECS"] = str(int(secs + 120))
        env["KALEIDO_NO_ACTIVATE"] = "1"
        below = 0x00004000 if os.name == "nt" else 0
        vid = os.path.join(WORK, "%s.mp4" % (tag or cfg))
        if os.path.exists(vid):
            os.remove(vid)
        subprocess.run([os.path.join(APP_DIR, "Kaleidoscope.exe"),
                        "-c", "Test" + cfg, "-e", wav, "-g", EXPORT_SIZE, "-p", str(EXPORT_FPS), "-d", vid,
                        "-j", "nofade", "-t", "0"],
                       cwd=APP_DIR, env=env, stdout=fh, stderr=subprocess.STDOUT,
                       creationflags=below)
    return vid if os.path.exists(vid) else None


# --------------------------------------------------------------- measure ----
SWEEP = re.compile(r"^\[(?:sweep|fxsweep)\]\s+\d+/\d+\s+t=([\d.]+)s\s+(\S+)", re.M)


def windows_from_log(log_path):
    txt = io.open(log_path, encoding="utf-8", errors="ignore").read()
    ev = [(float(m.group(1)), m.group(2)) for m in SWEEP.finditer(txt)]
    # Sweep retries repeat a name within a few seconds; a catalogue entry that
    # merely uses the same shader again is a window of its own.
    out = []
    for t0, n in ev:
        if out and out[-1][1] == n and (t0 - out[-1][0]) < 4.0:
            continue
        out.append((t0, n))
    return out


def decode(vid):
    p = subprocess.run(["ffmpeg", "-v", "error", "-threads", "4", "-i", vid, "-vf",
                        "fps=%g,scale=%d:%d" % (FPS, W, H), "-pix_fmt", "rgb24",
                        "-f", "rawvideo", "-"], capture_output=True)
    b = np.frombuffer(p.stdout, np.uint8)
    n = b.size // (W * H * 3)
    if n == 0:
        return None, 0
    fr = b[:n*W*H*3].reshape(n, H, W, 3).astype(np.float32) / 255.0
    return fr @ np.array([0.299, 0.587, 0.114], np.float32), n


# A video export (-e) runs on the frame clock: the video's time IS the log's time, and a scene shows 0.2 .. 1.35 s
# after its [sweep] line (measured 17.10.2026, 60 fps).  With the guards below, 0.2 starts every window after the cut
# and ends it before the next one.  Estimated instead, the offset of one recording came out 2.8 s (the screening
# WAV's loud/quiet edge recurs every 4 s, in step with the 8-s windows, and scores nearly as high as the cuts) -- and
# every window of it held the first 1.6 s of the next scene, a cut that read as BLITZ.
EXPORT_OFFSET = 0.2


def time_offset(luma, ev, nfr):
    """Video and app clocks drift; scene cuts are motion spikes, so the offset
    that lands the cuts on the spikes is the offset.  Only for a real-time recording -- an export knows its offset
    (EXPORT_OFFSET)."""
    d = np.abs(np.diff(luma, axis=0)).mean(axis=(1, 2))
    best, score = 0.0, -1.0
    for off in np.arange(-3.0, 3.01, 0.2):
        idx = [int(round((t + off) * FPS)) for t, _ in ev[1:]]
        idx = [i for i in idx if 1 <= i < len(d)]
        s = float(np.mean(d[idx])) if idx else -1.0
        if s > score:
            score, best = s, off
    return best


def measure(vid, log_path, hold, cycle=8.0):
    ev = windows_from_log(log_path)
    if not ev:
        return []
    luma, nfr = decode(vid)
    if luma is None:
        return []
    exported = "[export]" in io.open(log_path, encoding="utf-8", errors="ignore").read()
    off = EXPORT_OFFSET if exported else time_offset(luma, ev, nfr)
    rows = []
    for k, (t0, name) in enumerate(ev):
        # The FIRST window catches the app still coming up (the fade in from
        # black, the first shader compiles), and the LAST one runs past the end
        # of the sweep -- after the last forced scene the scheduler takes over
        # again and shows whatever it likes.  Both measure something other than
        # the scene they are labelled with.  With 110 scenes per chunk that is
        # 2 % of the windows; with four it was half of them, which is how the
        # effect was found.
        if k == 0 or k == len(ev) - 1:
            continue
        t1 = ev[k+1][0]
        a = max(0, int(round((t0 + off + GUARD_IN) * FPS)))
        b = min(nfr, int(round((t1 + off - GUARD_OUT) * FPS)))
        if b - a < 4:
            continue
        L = luma[a:b]
        dif = np.abs(np.diff(L, axis=0)).mean(axis=(1, 2))
        # Drop the frames straddling the audio edge: that step is a frame
        # difference of its own and would report every reactive scene as BLITZ.
        tm = ((np.arange(a, b-1) + 0.5) / FPS) - off
        edge = np.abs(np.mod(tm, cycle/2.0) - cycle/4.0) > (cycle/4.0 - 0.6)
        safe = dif[~edge] if (~edge).any() else dif
        tt = (np.arange(a, b) / FPS) - off
        hot = np.mod(tt, cycle) < (cycle / 2.0)
        hq = (float(L[hot].mean()) / max(float(L[~hot].mean()), 1e-4)) \
             if hot.any() and (~hot).any() else 1.0
        # ARC: Netto-Veraenderung ueber das Fenster geteilt durch den
        # zurueckgelegten Weg.  Eine Szene, die sich dreht und wieder ankommt,
        # wo sie war, hat viel Bewegung und wenig Bogen; eine, die irgendwo
        # HINgeht, hat beides.  Das ist die Kennzahl fuer "braucht diese Szene
        # eine Dramaturgie" -- ohne sie waere das Gestaltung nach Gefuehl.
        path = float(np.abs(np.diff(L, axis=0)).mean()) * max(1, len(L) - 1)
        net  = float(np.abs(L[-1] - L[0]).mean())
        arc  = net / path if path > 1e-6 else 0.0
        # RESTLESSNESS (17.10.2026, Tools/sync_scene_measures.py): motion on 5 x 5 blocks (32 x 18) -- a snowfall or a
        # starfield sparkles in every pixel and averages to a still surface there, a strobe or a fast flight does
        # not -- and the edge strength of the 160 x 90 frame, where single flakes and stars are gone too.
        nb, hb, wb = L.shape[0], L.shape[1] // 5, L.shape[2] // 5
        C = L[:, :hb * 5, :wb * 5].reshape(nb, hb, 5, wb, 5).mean(axis=(2, 4))
        cdif = np.abs(np.diff(C, axis=0)).mean(axis=(1, 2))
        csafe = cdif[~edge] if (~edge).any() else cdif
        grad = (np.abs(np.diff(L, axis=2)).mean(axis=(1, 2)) + np.abs(np.diff(L, axis=1)).mean(axis=(1, 2)))
        rows.append(dict(
            name=name, t0=float(t0), arc=round(arc, 4),
            luma_med=float(np.median(L)),
            luma_min=float(L.mean(axis=(1, 2)).min()),
            luma_max=float(L.mean(axis=(1, 2)).max()),
            motion_med=float(np.median(safe)),
            motion_coarse=float(np.median(csafe)),
            detail_mid=float(np.median(grad)),
            strobe=float(safe.max() / max(np.median(safe), 1e-4)),
            spatial_std=float(np.median(L.std(axis=(1, 2)))),
            clip_hi=float((L > 0.97).mean()),
            hot_vs_quiet=float(hq),
            frames=int(b - a)))
    return rows


# ---------------------------------------------------------------- report ----
def flags(rows):
    out = []
    leer = [r for r in rows if r["luma_med"] < LEER_LUMA and r["spatial_std"] < LEER_STD]
    if leer:
        out.append("LEER %.3f (%d/%d)" % (min(r["spatial_std"] for r in leer),
                                          len(leer), len(rows)))
    mo = min(r["motion_med"] for r in rows)
    st = max(r["strobe"] for r in rows)
    if mo < STARR_MOTION: out.append("STARR %.4f" % mo)
    if st > BLITZ_STROBE: out.append("BLITZ %.1f" % st)
    return out


def report(rows):
    per = {}
    for r in rows:
        per.setdefault(r["name"], []).append(r)
    if not rows:
        print("\nKeine Fenster gemessen -- siehe die Logs unter .screen/.")
        return []
    sds = sorted(r["spatial_std"] for r in rows)
    q10 = sds[len(sds)//10]
    marked = [(n, flags(v)) for n, v in per.items()]
    marked = sorted(((n, f) for n, f in marked if f), key=lambda x: x[0].lower())
    print("\n%d Szenen gemessen (%d Fenster), %d auffaellig"
          % (len(per), len(rows), len(marked)))
    print("Katalog: spatial_std Median %.4f, 10-%%-Quantil %.4f"
          % (sds[len(sds)//2], q10))
    print("  (luma_med ist der Median ueber die PIXEL -- bei Sternenfeldern zu"
          " Recht 0, deshalb zaehlt Struktur, nicht Dunkelheit)\n")
    try:
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
        from scene_traits import traits
    except Exception:
        traits = lambda n: {}
    for n, f in marked:
        t = traits(n)
        tag = "".join("  [%s]" % k for k in ("staged", "pitch") if t.get(k))
        print("  %-38s %s%s" % (n, " | ".join(f), tag))
    if marked:
        print("\n  Das sind VERDACHTSFAELLE, keine Befunde.  Jede Szene wuerfelt")
        print("  ihre Parameter pro Auftritt neu, und die Spanne ist gross:")
        print("  FuturisticCityFlight misst bei gleicher Uhr und gleicher")
        print("  Konfiguration je nach Seed 0.0062 bis 0.0837 -- Faktor 13.")
        print("  Ein einzelner Messwert ist damit kein Urteil.  Nachpruefen:")
        print("      python Tools/screen.py --confirm")
    return marked


def measure_scenes(names, hold, seed=1, time_start=0, extra_env=None):
    """Die genannten Szenen einmal rendern und messen; Zeilen wie measure()."""
    scenes, plain, cross = read_master()
    keep = set(names)
    scenes = [s for s in scenes if s[0] in keep]
    if not scenes:
        return []
    cfg, count = write_chunks(scenes, plain, cross, len(scenes))[0]
    need = int(count * hold + 30)
    wav = os.path.join(WORK, "screen%d_%d.wav" % (WAV_VERSION, need))
    if not os.path.exists(wav):
        write_wav(wav, need)
    log = os.path.join(WORK, "%s.log" % cfg)
    vid = render(cfg, wav, log, hold, seed, "scene", time_start, extra_env)
    rows = measure(vid, log, hold) if vid else []
    if vid and rows:
        os.remove(vid)
    p = os.path.join(ROOT, "Presets", cfg + ".xml")
    if os.path.exists(p):
        os.remove(p)
    for r in rows:
        r["seed"] = seed
    return rows


def confirm(names, hold, seeds=(1, 2, 3), time_start=0):
    """Misst die genannten Szenen mehrfach und gibt den Median zurueck.

    Der eine Messwert aus einem Katalogdurchlauf ist eine STICHPROBE aus der
    Parameterverteilung der Szene, nicht ihr Wert.  Gemessen an
    FuturisticCityFlight: gleiche Uhr, gleiche Nachbarn, nur ein anderer Seed
    -- 0.0062, 0.0292, 0.0694, 0.0837.  Wer auf einen einzelnen Wert hin einen
    Shader anfasst, repariert womoeglich eine Ziehung statt eines Fehlers.
    """
    per = {}
    for seed in seeds:
        for r in measure_scenes(names, hold, seed, time_start):
            per.setdefault(r["name"], []).append(r["spatial_std"])
    print("\n%-38s %8s %8s %8s" % ("Szene", "min", "Median", "max"))
    for n in sorted(per):
        v = sorted(per[n])
        med = v[len(v) // 2]
        mark = "  <-- wirklich leer" if med < LEER_STD else ""
        print("%-38s %8.4f %8.4f %8.4f%s" % (n, v[0], med, v[-1], mark))
    return per


# -------------------------------------------------------------- baseline ----
# A versioned snapshot of what every scene measured when it was known good, so
# a shader edit that quietly guts a scene is caught at the next screening
# instead of months later on a catalogue image.  Two of the four real defects
# in the 31.08. round were earlier fixes of mine that had treated a symptom and
# left the cause; both would have shown up here as a collapse in structure.
BASELINE = os.path.join(ROOT, "docs", "scene-baseline.json")

# What counts as a regression.  This number was wrong twice, and both
# corrections are worth keeping.
#
# The first estimate (2.0) came from comparing two short runs of a handful of
# scenes.  Re-measured against a full catalogue re-run with the same seed, the
# ratio between two clean runs is centred on 1 (median 0.98 for structure, 0.95
# for motion -- so the method is unbiased) but its TAIL is wide, and the tail is
# what a threshold sees.  Measured false-alarm rates over 615 scenes:
#
#     structure   2x -> 4.1 %    3x -> 1.1 %    4x -> 0.8 %
#     motion      2x -> 8.8 %    3x -> 3.7 %    5x -> 1.1 %
#
# So the two need DIFFERENT thresholds.  Motion is intrinsically noisier: it
# depends on where in the loud/quiet audio cycle the window happens to land and
# on the scene's own phase at that moment, while structure is a property of the
# frame.  One shared number would either drown the report in motion noise or go
# blind to structure collapses.
#
# The real defects this tool exists for were factor 20 to 70, so both thresholds
# have ample room above the noise.
REGRESS_STD    = 3.0
REGRESS_MOTION = 5.0


def aggregate(rows):
    """One row per scene: the worst case over its windows, which is what a
    reviewer cares about ("does this scene EVER show something?")."""
    per = {}
    for r in rows:
        per.setdefault(r["name"], []).append(r)
    out = {}
    for n, v in per.items():
        # Je Seed der Bestwert ueber die Fenster; ueber die Seeds dann
        # min/Median/max.  Der eine Wert eines Katalogdurchlaufs ist eine
        # STICHPROBE aus der Parameterverteilung der Szene (Faktor 13 bei
        # FuturisticCityFlight), keine Eigenschaft -- erst die Verteilung
        # sagt, wo ein Rueckgang anfaengt.
        by_seed = {}
        for x in v:
            by_seed.setdefault(x.get("seed", 1), []).append(x)
        stds = sorted(max(x["spatial_std"] for x in w) for w in by_seed.values())
        mots = sorted(max(x["motion_med"] for x in w) for w in by_seed.values())
        out[n] = dict(
            std=round(stds[len(stds) // 2], 5),
            std_min=round(stds[0], 5), std_max=round(stds[-1], 5),
            motion=round(mots[len(mots) // 2], 5),
            motion_min=round(mots[0], 5),
            strobe=round(max(x["strobe"] for x in v), 2),
            luma=round(max(x["luma_max"] for x in v), 4),
            seeds=len(by_seed), n=len(v))
    return out


def save_baseline(rows):
    agg = aggregate(rows)
    os.makedirs(os.path.dirname(BASELINE), exist_ok=True)
    json.dump(dict(scenes=agg, wav_version=WAV_VERSION, note=(
        "Je Szene Median/min/max ueber die Seeds (Bestwert ueber die Fenster je "
        "Seed), aus Tools/screen.py --seeds N. Ein Rueckgang zaehlt erst unter "
        "dem aufgezeichneten Minimum. Aktualisieren in ZWEI Schritten: "
        "python Tools/screen.py --seeds 3   und dann   python Tools/screen.py --save-baseline"),
    ), io.open(BASELINE, "w", encoding="utf-8"), indent=1, sort_keys=True)
    print("Basislinie: %d Szenen -> %s" % (len(agg), BASELINE))


def check_baseline(rows):
    if not os.path.exists(BASELINE):
        print("Keine Basislinie -- erst  python Tools/screen.py --save-baseline")
        return 0
    bj = json.load(io.open(BASELINE, encoding="utf-8"))
    base = bj["scenes"]
    if bj.get("wav_version", 1) != WAV_VERSION:
        print("\nBasislinie stammt von WAV-Version %d, gemessen wurde mit %d -- "
              "nicht vergleichbar. Neu aufnehmen: python Tools/screen.py --seeds 3, "
              "danach python Tools/screen.py --save-baseline" % (bj.get("wav_version", 1), WAV_VERSION))
        return 0
    now = aggregate(rows)
    worse, neu, gone = [], [], []
    for n, cur in sorted(now.items()):
        if n not in base:
            neu.append(n)
            continue
        b = base[n]
        for key, label, fac in (("std", "Struktur", REGRESS_STD),
                                ("motion", "Bewegung", REGRESS_MOTION)):
            # Gegen das MINIMUM der Verteilung, wo es eines gibt: was in der
            # Basislinie selbst schon einmal so tief lag, ist kein Einbruch.
            ref = b.get(key + "_min", b[key])
            if ref > 1e-5 and cur[key] * fac < ref:
                worse.append((n, label, ref, cur[key]))
    gone = sorted(set(base) - set(now))
    print("\nGegen die Basislinie: %d Szenen geprueft" % len(now))
    if worse:
        print("  EINGEBROCHEN (Struktur > %.0fx, Bewegung > %.0fx):"
              % (REGRESS_STD, REGRESS_MOTION))
        for n, label, a, b_ in worse:
            print("    %-38s %-9s %.5f -> %.5f" % (n, label, a, b_))
    if neu:
        print("  neu, noch nicht in der Basislinie: %s" % ", ".join(neu[:8])
              + (" ..." if len(neu) > 8 else ""))
    if gone:
        print("  diesmal nicht gemessen: %d Szenen" % len(gone))
    if not worse:
        print("  keine Einbrueche.")
    return 1 if worse else 0


def report_fx(rows):
    """An overlay is judged against the pass-through, not against a threshold.

    Two questions, and neither is answered by the scene report: does this FX
    CHANGE anything (a silent overlay measures like FxPlain -- 43 silent FX and
    transitions were once found in one pass), and does it leave anything TO
    see (an FX that flattens the frame is as bad as one that does nothing).
    """
    per = {r["name"]: r for r in rows}
    base = per.get("FxPlain")
    if base is None:
        print("\nFxPlain fehlt in der Messung -- ohne Referenz kein FX-Urteil.")
        return []
    sds = sorted(r["spatial_std"] for r in rows)
    med = sds[len(sds)//2]
    quiet, flat = [], []
    for n, r in sorted(per.items()):
        if n == "FxPlain":
            continue
        d = (abs(r["luma_med"] - base["luma_med"]) / max(base["luma_med"], 1e-4)
             + abs(r["spatial_std"] - base["spatial_std"]) / max(base["spatial_std"], 1e-4))
        if d < 0.06:
            quiet.append((n, d))
        if r["spatial_std"] < 0.25 * med:
            # CAVEAT: the analysis raster is 160x90.  An overlay that tiles the
            # frame into many small copies (FxSphere at nrCopies=8) averages
            # away at that size and measures flat while looking fine at full
            # resolution -- its catalogue image scores sd 41.  Treat this as a
            # candidate to LOOK at, never as a verdict.
            flat.append((n, r["spatial_std"]))
    print("\n%d Overlays gegen FxPlain (luma %.3f, sd %.4f), Median sd %.4f"
          % (len(per) - 1, base["luma_med"], base["spatial_std"], med))
    if quiet:
        print("  STUMM (kaum vom Durchreicher zu unterscheiden):")
        for n, d in quiet:
            print("    %-28s Abstand %.3f" % (n, d))
    else:
        print("  keine stummen Overlays.")
    if flat:
        print("  PLATT (unter einem Viertel des Medians) -- ANSEHEN, kein Urteil:")
        print("    (hochfrequente Kachel-Overlays mitteln sich im 160x90-Raster weg)")
        for n, v in flat:
            print("    %-28s sd %.4f" % (n, v))
    return quiet + flat


# ------------------------------------------------------------------ main ----
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--kind", choices=("scene", "fx"), default="scene",
                    help="Szenen messen oder die Overlays ueber einer festen Szene")
    ap.add_argument("--preset", help="nur die Szenen dieses Presets")
    ap.add_argument("--scenes", help="Komma-Liste von Szenennamen")
    ap.add_argument("--chunk", type=int, default=110, help="Szenen je Aufnahme")
    ap.add_argument("--hold", type=int, default=8, help="Sekunden je Szene (ganzzahlig)")
    ap.add_argument("--seed", type=int, default=1, help="KALEIDO_SEED")
    ap.add_argument("--seeds", type=int, default=1,
                    help="jeden Chunk mit N Seeds (seed..seed+N-1) rendern und "
                         "die Verteilung je Szene festhalten -- die Basis fuer "
                         "eine Basislinie, die Streuung von Einbruch trennt")
    ap.add_argument("--jobs", type=int, default=1,
                    help="so viele Aufnahmen gleichzeitig rendern und auswerten (die GPU-Kosten misst "
                         "nur --jobs 1, nebeneinander verfaelschen sich die Zeiten)")
    ap.add_argument("--time-start", type=int, default=0, dest="time_start",
                    help="die Programmuhr vorstellen (Sekunden).  Seit 17.10.2026 sehen Szenen, FX und "
                         "Uebergaenge ihre Uhren relativ zur Aktivierung: das prueft nur noch, was "
                         "an der Programmuhr selbst haengt (Tageszyklus, Fotowechsel, Simulationen)"),
    ap.add_argument("--report", action="store_true", help="nur neu auswerten")
    ap.add_argument("--confirm", action="store_true",
                    help="die auffaelligen Szenen der letzten Messung mit drei "
                         "Seeds nachmessen und den Median zeigen -- ein "
                         "einzelner Wert ist wegen der gewuerfelten Parameter "
                         "kein Urteil")
    ap.add_argument("--resume", action="store_true", help="fertige Chunks ueberspringen")
    ap.add_argument("--save-baseline", action="store_true",
                    help="die letzte Messung als docs/scene-baseline.json festschreiben")
    ap.add_argument("--check", action="store_true",
                    help="letzte Messung gegen die Basislinie pruefen (Exit 1 bei Einbruch)")
    a = ap.parse_args()

    os.makedirs(WORK, exist_ok=True)
    merged = os.path.join(WORK, "metrics.json")

    if a.report or a.save_baseline or a.check or a.confirm:
        if not os.path.exists(merged):
            sys.exit("Noch nichts gemessen -- erst ohne diese Flags laufen lassen.")
        rows = json.load(io.open(merged, encoding="utf-8"))
        if a.report:        (report_fx if a.kind == "fx" else report)(rows)
        if a.save_baseline: save_baseline(rows)
        if a.check:         return check_baseline(rows)
        if a.confirm:
            per = {}
            for r in rows:
                per.setdefault(r["name"], []).append(r)
            names = [n for n, v in per.items() if flags(v)]
            if a.scenes:
                names = [x.strip() for x in a.scenes.split(",") if x.strip()]
            if not names:
                print("Nichts nachzupruefen.")
                return 0
            print("%d Szene(n) mit drei Seeds nachmessen ..." % len(names))
            confirm(names, a.hold, time_start=a.time_start)
        return 0

    scenes, plain, cross = read_master()
    if a.preset:
        keep = preset_names(a.preset)
        scenes = [s for s in scenes if s[0] in keep]
    if a.scenes:
        keep = {x.strip() for x in a.scenes.split(",") if x.strip()}
        scenes = [s for s in scenes if s[0] in keep]
        missing = keep - {s[0] for s in scenes}
        if missing:
            print("nicht im Katalog:", ", ".join(sorted(missing)))
    if not scenes:
        sys.exit("Keine Szenen ausgewaehlt.")

    if a.kind == "fx":
        chunks = write_fx_config(scenes, cross)
        per = chunks[0][1]
    else:
        per = len(scenes) if a.scenes else a.chunk
        chunks = write_chunks(scenes, plain, cross, per)
    print("%d Szenen -> %d Aufnahme(n) a %d, %.0f s Haltezeit, Seed %d"
          % (len(scenes), len(chunks), per, a.hold, a.seed))

    # Offline (-x) laeuft die Engine, bis die WAV zu Ende ist -- NICHT, bis der
    # Sweep fertig ist.  Eine einzelne Szene gegen die 15-Minuten-WAV des
    # Katalog-Laufs zu pruefen kostete deshalb 15 Minuten fuer 24 Sekunden
    # Material.  Ein File je Laenge macht die Einzelpruefung, also den
    # dokumentierten Folgeschritt zu jeder Auffaelligkeit, wieder billig.
    need = int(max(c[1] for c in chunks) * a.hold + 30)
    wav = os.path.join(WORK, "screen%d_%d.wav" % (WAV_VERSION, need))
    if not os.path.exists(wav) or os.path.getsize(wav) < need * 44100 * 2 * 0.9:
        print("Screening-WAV bauen (%d s) ..." % need)
        write_wav(wav, need)

    allrows, costs = [], {}
    # Every chunk and seed is a job of its own -- its own video, log and settings copy -- and up to --jobs run side by
    # side: one renders while another measures (the measurement is CPU, some 45 s of every 100 s a chunk took), and
    # the seeds of a baseline need no GPU time at all.  The scene cost (KALEIDO_COST_LOG) only with --jobs 1: windows
    # side by side share the GPU and inflate each other's times.
    todo, by_cfg = [], {}
    for cfg, count in chunks:
        mpath = os.path.join(WORK, "metrics_%s.json" % cfg[-2:])
        if a.resume and os.path.exists(mpath):
            allrows += json.load(io.open(mpath, encoding="utf-8"))
            print("  %s: uebersprungen (schon gemessen)" % cfg)
            continue
        by_cfg[cfg] = []
        for si in range(max(1, a.seeds)):
            todo.append((cfg, count, a.seed + si))
    alone = a.jobs <= 1
    lock = threading.Lock()
    t_all = time.time()

    def job(item, slot):
        cfg, count, seed = item
        tag = cfg if a.seeds <= 1 else "%s_s%d" % (cfg, seed)
        log = os.path.join(WORK, "%s.log" % tag)
        t_render = time.time()
        with lock:
            print("  %s: rendern (%d Szenen, Seed %d, %.0f min Video) ..."
                  % (tag, count, seed, (count * a.hold + 40) / 60.0), flush=True)
        vid = render(cfg, wav, log, a.hold, seed, a.kind, a.time_start, cost=alone, tag=tag, slot=slot)
        part_cost = None
        cp = os.path.join(APP_DIR, "scene-cost.json")
        if alone and os.path.exists(cp):
            # The app writes scene-cost.json into its working directory and overwrites it per chunk: fold it into the
            # total before the next render clobbers it.
            try:
                part_cost = json.load(io.open(cp, encoding="utf-8"))
            except ValueError:
                pass
            os.remove(cp)
        if not vid:
            with lock:
                print("  %s: KEIN Video -- uebersprungen (Log: %s)" % (tag, log), flush=True)
            return cfg, [], part_cost
        part = measure(vid, log, a.hold)
        for r in part:
            r["seed"] = seed
        if part:
            os.remove(vid)
        with lock:
            if part:
                print("  %s: %d Fenster in %.1f min" % (tag, len(part), (time.time() - t_render) / 60.0), flush=True)
            else:
                print("  %s: 0 Fenster -- Video BLEIBT: %s" % (tag, vid), flush=True)
        return cfg, part, part_cost

    import concurrent.futures
    with concurrent.futures.ThreadPoolExecutor(max(1, a.jobs)) as pool:
        futures = [pool.submit(job, item, k % max(1, a.jobs)) for k, item in enumerate(todo)]
        for f in futures:
            cfg, part, part_cost = f.result()
            by_cfg[cfg] += part
            if part_cost:
                costs.update(part_cost)
    for cfg, rows in by_cfg.items():
        if rows:
            json.dump(rows, io.open(os.path.join(WORK, "metrics_%s.json" % cfg[-2:]), "w", encoding="utf-8"),
                      indent=1)
        allrows += rows
    print("  alle Aufnahmen in %.1f min" % ((time.time() - t_all) / 60.0))

    for cfg, _ in chunks:
        p = os.path.join(ROOT, "Presets", cfg + ".xml")
        if os.path.exists(p):
            os.remove(p)

    if costs:
        cf = os.path.join(WORK, "scene-cost.json")
        json.dump(costs, io.open(cf, "w", encoding="utf-8"), indent=1, sort_keys=True)
        print("Kosten: %d Szenen -> %s" % (len(costs), cf))
    json.dump(allrows, io.open(merged, "w", encoding="utf-8"), indent=1)
    (report_fx if a.kind == "fx" else report)(allrows)
    print("\nMesswerte: %s" % merged)
    # A full run is exactly when a regression would show, so check by default.
    # A partial run (--scenes/--preset) only compares what it measured.
    rc = check_baseline(allrows) if os.path.exists(BASELINE) else 0
    return rc


if __name__ == "__main__":
    sys.exit(main())
