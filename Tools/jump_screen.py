# -*- coding: utf-8 -*-
r"""Screen a preset's scenes for jumps: frames in which the picture's structure changes much more than around them.

FlatTorusUnfold (02.12.2026, docs/engine-internals.md (73)) cut its whole picture every few seconds -- its torus'
wall swept through the camera -- and nothing in the toolbox looked for that: the catalogue screening (screen.py)
samples 5 frames a second, too coarse for a one-frame cut.  This runs the scenes on the review bench (a preset whose
name starts with "Test" walks its scenes alphabetically, SceneScheduler::ReviewSoloSecs each) as video exports at full
frame rate, finds each scene's window from the scheduler's FADE lines, and counts the frames whose change against the
previous one is more than FACTOR times the median of the 30 around it.  Each frame is normalised to zero mean and unit
deviation first, so a light pulse (a kick's flash, a swell) does not count -- a change of the shapes does.

The modulation (Modulation.h) is on as in a show (KALEIDO_MOD, default 1): the screening checks it too.

    python Tools/jump_screen.py Ambient                 # every scene of the preset, 30 to a chunk
    python Tools/jump_screen.py Ambient --scenes A,B    # only these
    python Tools/jump_screen.py Rest --scenes @list.txt # the names from a file (comma- or line-separated)
    python Tools/jump_screen.py Ambient --mod 0         # without the modulation
    python Tools/jump_screen.py --report Ambient        # rank what was measured
    python Tools/jump_screen.py Check --scenes A,B --keep   # keep the videos (.screen/jumps/Check/TestJump00.mp4)
    python Tools/jump_screen.py SpaceA --scenes ... --first-chunk 50   # a second run beside the first (its chunk
                                                    # presets are TestJump50, 51 ...; the first run's TestJump00 ...)

Everything lands in .screen/jumps/<preset>/: the chunk presets' videos and logs, jumps.tsv (scene, jump frames,
largest jump against its neighbourhood, seconds measured, where, the first times, stepping), and a strip of the frames
around each scene's largest jump.

A run of one scene (--scenes A) has no FADE lines: a scene alone on the bench keeps running, its solo starts over
every 25 s and nothing fades (until 02.12.2026 it cross-faded into itself and was rolled anew at the end of that fade,
a jump frame every 25.87 s that the windows between the fades never showed).  Its window is the whole clip.

Stepping (the last column): a picture that moves in regular steps -- a ring read by whole samples every 80 ms, a grid
that snaps -- raises the neighbourhood's median along with the steps, so the jump rule above never fires on it (the 16
melody-ring scenes of 02.12.2026: PianoRollWaterfall moved a sample every 80 ms and counted 0 jumps).  Its frame
changes alternate between a step and nothing instead: J = mean |d(t+1) - d(t)| / mean d(t) is about 1 or more for
that and 0.1..0.4 for a continuous motion.  Only where the picture moves at all (mean d above STEP_FLOOR).

    python Tools/jump_screen.py --report Ambient --steps   # rank by stepping instead

Flicker (the column after it): the frames whose mean colour is unlike both neighbours' while those two agree (by more
than FLICK levels, the three channels summed).  A picture that has collapsed to one colour and changes it from frame
to frame is invisible to both rules above -- normalised, an empty frame is all noise, and so is its neighbourhood
(ChainLabTunnel reading another lab's stale start texture, 02.12.2026: 0.2 jumps a second, 40 flicker frames in 24 s).

    python Tools/jump_screen.py --report Labs --flicker    # rank by flicker

Tiles (the last column): the frames in which one tile of the frame (8 x 6 of them) is unlike both its neighbours in
time by more than TILE_FLICK levels while the whole frame is not -- a small thing that blinks, pops in for a frame or
changes colour from frame to frame.  The measures above take the whole frame; a dot of a hundredth of it that
flickers moves none of them (Vortex' dots changed colour frame by frame, the old NebulaShipyard's welding light came and
went: found by this column on 03.12.2026).  A tile counts only if it blinks in place: where one of its eight
neighbours blinks in the frame before or after, a bright thing is passing through, and that is motion.  Things that
fly more than a tile a frame still count (HyperlaneJunction's debris is on screen for a frame or two each): read
the strip (tile_<scene>.png, the tile outlined).

    python Tools/jump_screen.py --report Full --tiles      # rank by flickering tiles

Shimmer (the column after the tiles, since 04.12.2026): the median change over two frames against the median change
from one frame to the next, where the picture moves at all (SHIM_FLOOR).  A picture that moves smoothly changes
about twice as much over two frames as over one; a fine pattern that moves faster than its own grain -- grid lines
below the pixel, particles that cross more than their size between two frames -- is a new picture every frame, and
the ratio falls toward 1 (PlasmaVortexGrid's 220 x 120 unfiltered grid lines: 1.01; OrbitalDrop's streaks at 60
units a second: 1.19).  None of the measures above sees it: no frame is unlike its neighbours more than the next.

    python Tools/jump_screen.py --report Full --shimmer    # rank by shimmer, the lowest first (under SHIM_BAD)

--events plays the piece of Tools/make_event_wav.py instead of real music: a loop of 18.75 s with a drop, a kick
alone, a stop of the music with its slam-back, a change of key and section and a breakdown -- shorter than a scene's
window, so every scene meets every event; and the presets get a short photo cycle (a fade of eight seconds or more), so every window holds
a change of photo.  With real music a scene meets what its twenty seconds happen to hold (the host's two steps of
light at every stop and drop had passed every bench for that reason, docs/engine-internals.md (89)).

    python Tools/jump_screen.py Events --events --scenes @.screen/jumps/lists/komplett.txt

The app's own continuity watch (Source/ContinuityWatch.h) runs along in every chunk (KALEIDO_WATCH=log): its line
per scene (WATCH scene=... jumps=... flat=... flicker=...) stands in the chunk's log, to hold against this tool's.

The bench's presets are no calm ones: the conditioner lets the spectrum rise three times as fast as in a preset with
a fade floor (AudioConditioner: 22 against 7 a second), so a scene that takes its light from the spectrum flickers
more here than in Ambient or SpaceAmbient.  --calm gives the chunk presets a fade floor (timeSceneFadeMin: the bench
itself still fades in 0.8 s) and so the calm presets' audio:

    python Tools/jump_screen.py CalmSpace --calm --scenes @spaceambient.txt

The labs (a labActs( lab or a chain lab) walk through hundreds of classes, so 25 s of one shows a handful.  The
ordinary runs leave them out (by their source, not their name: until 02.12.2026 a name with "Lab" in it was left out,
and with it ten scenes such as BismuthLabyrinth and LabradoriteSchiller); --labs measures them, every class of every
slot held once (lab_runs) and each lab walking freely as well:

    python Tools/jump_screen.py Labs --labs                      # all labs
    python Tools/jump_screen.py LabsB --labs --scenes ChainLab2D,BismuthLabyrinth --first-chunk 50
                                                    # these labs (and any ordinary scene named beside them)

The overlays (Komplett's CombineShaders) are measured with --fx: one chunk each, a fixed base scene (--fx-base) under
the overlay instead of the neutral FxPlain; the rows are named FX_<overlay>.  Until 04.12.2026 no overlay had been on
the bench at all:

    python Tools/jump_screen.py FxEv --fx all --events --first-chunk 300
    python Tools/jump_screen.py FxEvB --fx FxWater,FxPulse --fx-base AuroraTubeFlight --events

The transitions are measured with --trans: one chunk each, two scenes (--trans-scenes) taking turns every seven to
eight seconds through that transition only; the whole clip is the window, so the fades are judged with the scenes;
the rows are named TR_<transition>:

    python Tools/jump_screen.py TransEv --trans all --events --first-chunk 400
"""
import argparse
import io
import os
import re
import subprocess
import sys

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REL = os.path.join(ROOT, "Release")
KOMPLETT = os.path.join(ROOT, "Presets", "Komplett.xml")
SOLO = 25.0                       # SceneScheduler::ReviewSoloSecs
W, H, FPS = 320, 180, 30
FACTOR, FLOOR = 5.0, 0.12         # a jump: > FACTOR x the neighbourhood's median and > FLOOR (normalised units)
SD_MIN = 3.0                      # ... and one of its two frames with more spatial deviation than this (8 bit): the
                                  # frames are measured against their own deviation, and in a frame faded to nearly black
                                  # the codec's noise is all there is (OstracodLightTrains between its phrases, 0.13 at a
                                  # keyframe; SteppedLeaderRace's leaders fading out, 0.23 at a deviation of 2; 04.12.2026)
STEP_FLOOR = 0.02                 # stepping is judged only where the mean frame change is above this
SHIM_FLOOR = 0.05                 # shimmer (d2 / d1) is judged only where the median frame change is above this
SHIM_BAD = 1.2                    # and reported under this (smooth motion: about 2; a new picture every frame: 1)
FLICK = 15.0                      # flicker: a frame's mean colour this far (R + G + B, 8 bit) from both neighbours
FLAT, FLAT_FLOOR = 0.35, 4.0      # a flat frame: its spatial deviation under FLAT x the median of the second around it
                                  # (and that median above FLAT_FLOOR, 8 bit) -- the eye inside a wall, a frame of fog
TILE_W, TILE_H, TILE_FLICK = 8, 6, 12.0   # tiles across and down; a tile flickers: its mean this far (8 bit) from
                                  # both neighbours in time while the whole frame's is not half as far
EVENTS = False                    # --events: the piece with every event in it, and a short photo cycle
GUARD_IN, GUARD_OUT = 3.0, 0.5    # seconds left out after a scene's fade (a 3D scene may still be loading on the
                                  # bench's 0.8-s fade) and before the next one
BLOCK = re.compile(r"[ \t]*<(TextureShader|CombineShader|TransitionShader)\b[^>]*>.*?</\1>[ \t]*\n", re.S)
NAME = re.compile(r'file="[^"]*[\\/](\w+)\.frag"')
FADE = re.compile(r"^FADE (\S+) via \S+: ([0-9.]+) s .* at ([0-9.]+) s")
STOP = re.compile(r"^BREAK: stop detected \(t=([0-9.]+)s\)")
SLAM = re.compile(r"^BREAK: slam-back after ([0-9.]+)s \(t=([0-9.]+)s\)")
LABWALK = re.compile(r"\blab(?:Walk|Acts)\s*\(\s*seedP[^;]*?ivec4\s*\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+|LabRooms)\s*\)")
LABROOMS = 11                            # labact_lib.glsl: the rooms of a lab that plays in acts
STAGE = re.compile(r"pickStage\(\s*chain([A-D])P\s*,\s*(\d+)\s*\)")
COPY = re.compile(r"[\\/]f[\\/]([^\\/]+)[\\/][^\\/]+$")   # a lab run's copy: .../f/<run>/<lab>.frag


OVERLAYS = {}  # Komplett's overlay blocks by name (blocks() fills it; --fx)
TRANSITIONS = {}  # Komplett's transition blocks by name (blocks() fills it; --trans)
TURNS = False  # --trans: the scenes take turns every seven to eight seconds (run_chunk())
FADE_FLOOR = 0.0  # --trans: the chunk's fade floor (timeSceneFadeMin): the transition's minFade, at least 2 s.
# Without it the fast music asks for fades of 1.2 s, and the bench -- a frame against the thirty around it -- counts
# the start of every fade, the plain Crossfade's too (13 jumps against 2-3 with the floor; 04.12.2026).  A side
# effect: a preset with a fade floor counts as calm (RenderPipeline: calmPreset), so the audio is conditioned as in
# a calm preset.


ENTRY = 0  # --entry: which of a shader's entries is shown


def blocks():
    """Komplett's scene blocks by name, and its neutral overlay and transition (and every overlay in OVERLAYS).

    A shader may have several entries, a scene of 3D models one for each model: ENTRY says which one stands for it, and
    a shader with fewer entries is left out."""
    src = io.open(KOMPLETT, encoding="utf-8").read()
    scenes, plain, cross, count = {}, None, None, {}
    for m in BLOCK.finditer(src):
        tag, blk = m.group(1), m.group(0)
        nm = NAME.search(blk.split(">", 1)[0])
        nm = nm.group(1) if nm else "?"
        if tag == "TextureShader":
            count[nm] = count.get(nm, -1) + 1
            if count[nm] == ENTRY:
                scenes[nm] = blk
        elif tag == "CombineShader":
            OVERLAYS.setdefault(nm, blk)
            if nm == "FxPlain":
                plain = blk
        if tag == "TransitionShader":
            TRANSITIONS.setdefault(nm, blk)
        if tag == "TransitionShader" and nm == "Crossfade":
            cross = blk
    return scenes, plain, cross


def preset_scenes(preset):
    """The scene names a generated preset shows (its lab variants and Scene3D entries included)."""
    src = io.open(os.path.join(ROOT, "Presets", preset + ".xml"), encoding="utf-8", errors="replace").read()
    out = []
    for m in re.finditer(r"<TextureShader\b[^>]*>", src):
        nm = NAME.search(m.group(0))
        if nm and nm.group(1) not in out:
            out.append(nm.group(1))
    return out


def lab_kind(name):
    """A lab's vocabulary from its source: ("lab", classes of each slot), ("chain", {stage: classes}) or None."""
    path = os.path.join(ROOT, "Scene2D", name + ".frag")
    if not os.path.exists(path):
        return None
    src = io.open(path, encoding="utf-8", errors="replace").read()
    m = LABWALK.search(src)
    if m:
        return "lab", [LABROOMS if x == "LabRooms" else int(x) for x in m.groups()]
    st = dict(STAGE.findall(src))
    if len(st) == 4:
        return "chain", {s: int(n) for s, n in st.items()}
    return None


def lab_runs(scenes, work):
    """The labs' pinned runs: run i holds every slot (stage) on its class i modulo the slot's count, so the largest
    count of runs shows every class of every slot once.  Each run is the lab's own source copied into a folder of its
    own (work/f/<run>/<lab>.frag: a chain lab finds its pass shaders by the file's name), so the bench's FADE lines tell
    the runs apart.  A lab's variants are pinned as well (labPinV, another one each run).  A chain lab's classes are
    frozen the way a liked roll is (lines 'const float chainAP = ...' in the copy, read by EffectShader::
    parseChainSource; they also keep the lab before from carrying its chain over), the knobs held on the same values,
    and its walk is off (morphP 0).  The sub-variant inside a class is chosen where the engine's rule "one opening,
    half as often" (EffectShader::resetChainWalk) keeps the class; a second opening in the same run still moves."""
    out = {}
    for nm in sorted(scenes):
        kind = lab_kind(nm)
        if not kind:
            continue
        stem = os.path.join(ROOT, "Scene2D", nm)
        src = io.open(stem + ".frag", encoding="utf-8", errors="replace").read()
        runs = []
        if kind[0] == "lab":
            n = kind[1]
            for i in range(max(n)):
                pins = "".join('    <expr name="labPin%s" formula="%d"/>\n' % (s, i % k + 1)
                               for s, k in zip("ABCD", n) if k)
                pins += '    <expr name="labPinV" formula="%d"/>\n' % (1 + (i * 37 + 11) % 100)
                runs.append((src, pins, {}))
        else:
            n = kind[1]
            for i in range(max(n.values())):
                vals = {}
                for s in "ABCD":
                    for j in range(40):
                        v = (i % n[s] + 0.1 + 0.8 * (((i + j) * 0.618034) % 1.0)) / n[s]
                        if (v * 9173.13) % 1.0 >= 0.5:
                            break
                    vals["chain%sP" % s] = v
                vals["morphP"] = 0.0
                vals["pieceP"] = 0.0           # the pieces of the 2D lab have their own check (Tools/chain_sweep.py)
                frozen = "".join("const float %s = %.5f;\n" % (k, v) for k, v in vals.items() if k not in ("morphP", "pieceP"))
                runs.append((src.rstrip("\n") + "\n" + frozen, "", vals))
        for i, (text, pins, vals) in enumerate(runs):
            tag = "%s_%03d" % (nm, i)
            d = os.path.join(work, "f", tag)
            os.makedirs(d, exist_ok=True)
            io.open(os.path.join(d, nm + ".frag"), "w", encoding="utf-8", newline="\n").write(text)
            rel = os.path.relpath(os.path.join(d, nm + ".frag"), ROOT).replace("/", "\\").replace("\\", "\\\\")
            blk = re.sub(r'file="[^"]*"', 'file="..\\\\%s"' % rel, scenes[nm], count=1)
            for k, v in vals.items():
                blk = re.sub(r'<float name="%s"[^>]*>' % k, '<float name="%s" minValue="%.5f" maxValue="%.5f">' % (k, v, v),
                             blk)
            blk = blk.replace("</TextureShader>", pins + "  </TextureShader>")
            out[tag] = blk
    return out


LEAD = 0.0                        # seconds of silence before the music (--music-lead)


def music(seconds, work):
    """A wav of real music at least this long (the score-cued tracks of .screen/music, one after the other)."""
    if EVENTS:
        path = os.path.join(work, "events_%d.wav" % int(seconds))
        if not os.path.exists(path):
            subprocess.run([sys.executable, os.path.join(ROOT, "Tools", "make_event_wav.py"), path, str(seconds)],
                           check=True, stdout=subprocess.DEVNULL)
        return path
    path = os.path.join(work, "music_%d%s.wav" % (int(seconds), "_lead%g" % LEAD if LEAD > 0 else ""))
    if os.path.exists(path):
        return path
    tracks = [os.path.join(ROOT, ".screen", "music", t) for t in
              ("prodigy_breathe.wav", "dmt.wav", "ironic.wav", "daftpunk_atw.wav", "astrix_mel.wav",
               "thunderstruck.wav", "infected_kadafi.wav")]
    tracks = [t for t in tracks if os.path.exists(t)]
    lst = os.path.join(work, "music.txt")
    io.open(lst, "w").write("".join("file '%s'\n" % t.replace("\\", "/") for t in tracks * 3))
    # --music-lead: the music starts that much later, so every scene meets it that much earlier (a run under load
    # started its first scene 5 s early and so walked its labs differently: to repeat it)
    lead = ["-af", "adelay=%d:all=1" % int(LEAD * 1000)] if LEAD > 0 else []
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", lst] + lead + [
                    "-t", str(seconds), "-ac", "2", "-ar", "44100", "-c:a", "pcm_s16le", path], check=True)
    return path


def frames(path):
    """The clip as grey frames, each normalised to zero mean and unit deviation."""
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-vf", "scale=%d:%d,format=gray" % (W, H), "-f",
                          "rawvideo", "-"], capture_output=True).stdout
    f = np.frombuffer(raw, np.uint8).reshape(-1, H, W).astype(np.float32)
    m = f.mean(axis=(1, 2), keepdims=True)
    s = f.std(axis=(1, 2), keepdims=True)
    return (f - m) / np.maximum(s, 2.0)


def colour_stats(path):
    """The clip's mean colour per frame (R, G, B, 8 bit) and each frame's spatial deviation (grey, 8 bit)."""
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-vf", "scale=64:36", "-f", "rawvideo", "-pix_fmt",
                          "rgb24", "-"], capture_output=True).stdout
    f = np.frombuffer(raw, np.uint8).reshape(-1, 36, 64, 3).astype(np.float32)
    return f.mean(axis=(1, 2)), f.mean(axis=3).std(axis=(1, 2))


def colour_means(path):
    """The clip's mean colour per frame (R, G, B, 8 bit)."""
    return colour_stats(path)[0]


CALM = False                      # --calm: the chunk presets carry a fade floor (the calm presets' audio)
UNIFORMS = False                  # --uniforms: the app's audio uniforms per frame beside each chunk's log


def chunk_secs(n):
    """The length of a chunk's video for n scenes (the bench starts with a scene of its own choice: one window more).

    With the event piece the scheduler's clock stands at every stop of the music (video_time()): 3 % more video for
    the same scenes.
    """
    return SOLO * (n + 2) * (1.03 if EVENTS else 1.0) + 3


def run_chunk(k, names, scenes, plain, cross, work, mod):
    """Exports one chunk on the review bench; returns (video, log text)."""
    # --trans: a name without "Test", so the app does not take the chunk for its review bench (Configuration.cpp:
    # setReviewMode) -- the review bench fades in 0.8 s and skips every floor, a show fades a transition at least as
    # long as its minFade
    pname = ("BenchTr%02d" if TURNS else "TestJump%02d") % k
    preset = os.path.join(ROOT, "Presets", pname + ".xml")
    body = "".join(scenes[n] for n in names)
    if EVENTS:
        # Every scene its whole 25 s: the review walk shows a scene for the solo its entry rolled (20..90 s by
        # default) over the music's timing scale, capped at 25 s -- with the event piece 250 of the first 810 windows
        # were shorter than the piece's loop of 18.75 s and so had not met every event.
        body = re.sub(r' (?:min|max)TimeSolo="[^"]*"', "", body)
        body = body.replace("<TextureShader ", '<TextureShader minTimeSolo="150" maxTimeSolo="151" ')
    if TURNS:
        body = re.sub(r' (?:min|max)TimeSolo="[^"]*"', "", body)
        body = body.replace("<TextureShader ", '<TextureShader minTimeSolo="7" maxTimeSolo="8" ')
    body += plain + cross
    io.open(preset, "w", encoding="utf-8").write(
        '<?xml version="1.0" encoding="utf-8" ?>\n<configuration ImageDirectory="..\\\\Images" ConfigurationName="%s"'
        ' hidden="true"%s%s >\n%s</configuration>\n'
        % (pname, ' timeSceneFadeMin="10"' if CALM else (' timeSceneFadeMin="%g"' % FADE_FLOOR if FADE_FLOOR > 0 else ""),
           # --events: a photo for five to six seconds and a cross-fade of twenty, both over the music's timing scale
           # (up to 2.6): a fade of eight seconds or more in every window.  That is the fastest a show has (its
           # presets ask for 20 to 80 s); with the three to four seconds asked for until 03.12.2026 the fade took one
           # second, and a scene that draws its lines from the photo's brightness (FingerprintRidgesFromPhoto) raced
           # as it never does in a show.
           ' timeTextureSoloMin="5" timeTextureSoloMax="6" timeTextureInterpolationMin="20"'
           ' timeTextureInterpolationMax="21"' if EVENTS else "", body))
    secs = chunk_secs(len(names))
    wav = music(secs, work)
    video = os.path.join(work, "%s.mp4" % pname)
    ini = os.path.join(work, "%s.ini" % pname)
    io.open(ini, "w").write("")
    env = dict(os.environ, KALEIDO_SETTINGS=ini, KALEIDO_NO_ACTIVATE="1", KALEIDO_MAX_RUNTIME_SECS="3000",
               KALEIDO_SEED="5", KALEIDO_FADE_LOG="1", KALEIDO_MOD=str(mod), KALEIDO_NP_FAKE="none|none@999999",
               KALEIDO_WATCH="log")
    if UNIFORMS:
        # what the shaders got, frame by frame (EffectShader::flushUniformLog; Tools/uniform_steps.py reads it)
        env["KALEIDO_UNIFORM_LOG"] = os.path.join(work, "%s.uniforms.csv" % pname)
    try:
        r = subprocess.run([os.path.join(REL, os.environ.get("KALEIDO_EXE", "Kaleidoscope.exe")), "-c", pname, "-e", wav, "-g", "640x360", "-p",
                            str(FPS), "-d", video, "-t", "0"], cwd=REL, env=env, capture_output=True, text=True,
                           encoding="utf-8", errors="replace", timeout=3600)
        log = (r.stdout or "") + (r.stderr or "")
    finally:
        os.remove(preset)
    io.open(os.path.join(work, "%s.log" % pname), "w", encoding="utf-8").write(log)
    return video, log


def holds(log):
    """The stops of the music in a chunk's log: (start, seconds held) on the video's clock, in order."""
    out, begun = [], None
    for line in log.splitlines():
        m = STOP.match(line)
        if m:
            if begun is not None:
                out.append((begun, 3.0))          # it ran past three seconds: the analyser lets go without a line
            begun = float(m.group(1))
            continue
        m = SLAM.match(line)
        if m:
            out.append((float(m.group(2)) - float(m.group(1)), float(m.group(1))))
            begun = None
    if begun is not None:
        out.append((begun, 3.0))
    return sorted(out)


def video_time(e, stops):
    """The video's time of a moment on the scheduler's clock.

    At a stop of the music the host holds the picture: the frame time the scheduler gets is cut by 95 %
    (RenderPipeline::applyTransportModifiers), so its clock -- the FADE lines' -- falls behind the video's by 0.95 of
    every stop.  With real music that is a second in a chunk at most; with the event piece (a stop in every turn of
    18.75 s) it is 21 s by the end of a chunk, a whole scene.  Held against the app's own watch lines, which carry
    the video's time: within 0.05 s at 31 fades of 32 (0.3 s at one that began inside a stop).
    """
    lost = 0.0
    for t, x in stops:
        e0 = t - lost                             # the scheduler's clock where this hold begins
        if e <= e0:
            break
        if e < e0 + 0.05 * x:
            return t + (e - e0) / 0.05            # inside the hold
        lost += 0.95 * x
    return e + lost


def windows(log, total):
    """(scene, start, end) per scene on screen, from the FADE lines, on the video's clock (video_time())."""
    fades = []
    for line in log.splitlines():
        m = FADE.match(line)
        if m:
            fades.append((m.group(1), float(m.group(3)), float(m.group(2))))
    stops = holds(log)
    out = []
    for i, (name, at, dur) in enumerate(fades):
        a = video_time(at + dur, stops) + GUARD_IN
        b = (video_time(fades[i + 1][1], stops) if i + 1 < len(fades) else total) - GUARD_OUT
        run = COPY.search(name)
        if b - a > 3.0:
            out.append((run.group(1) if run else re.sub(r".*[\\/]", "", name).replace(".frag", ""), a, b))
    return out


def tile_means(path):
    """The clip's mean grey level per tile and frame (frames x TILE_H x TILE_W, 8 bit)."""
    w, h = 12 * TILE_W, 9 * TILE_H
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-vf", "scale=%d:%d,format=gray" % (w, h), "-f",
                          "rawvideo", "-"], capture_output=True).stdout
    f = np.frombuffer(raw, np.uint8).reshape(-1, TILE_H, 9, TILE_W, 12).astype(np.float32)
    return f.mean(axis=(2, 4))


def window_events(log, wins):
    """--events: per window the drops and the stops of the music the analyser found in it, from the chunk's log."""
    drops = [float(x) for x in re.findall(r"^DROP #\d+ .*t=([0-9.]+)s\)", log, re.M)]
    stops = [float(x) for x in re.findall(r"^BREAK: stop detected \(t=([0-9.]+)s\)", log, re.M)]
    return [(name, sum(1 for x in drops if a <= x <= b), sum(1 for x in stops if a <= x <= b)) for name, a, b in wins]


def strip_at(video, i, path):
    """Eight frames of the clip from three before frame i, side by side (seeking, not decoding the clip up to it)."""
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", "%.3f" % max(0.0, (i - 3) / FPS), "-i", video, "-vf",
                    "scale=240:135,tile=8x1", "-frames:v", "1", path])


def chunk_stats(video):
    """A chunk's per-frame measures: the change from frame to frame, the mean colour, the spatial deviation, how far
    a frame is from both its neighbours, and the tiles' means."""
    f = frames(video)
    d = np.abs(f[1:] - f[:-1]).mean(axis=(1, 2))
    d2 = np.abs(f[2:] - f[:-2]).mean(axis=(1, 2))         # the change over two frames (shimmer, judge())
    m, sd = colour_stats(video)
    # how far a frame is from both neighbours beyond what those two differ by
    alt = np.zeros(len(m))
    alt[1:-1] = (np.abs(m[1:-1] - m[:-2]).sum(axis=1) + np.abs(m[1:-1] - m[2:]).sum(axis=1)
                 - np.abs(m[:-2] - m[2:]).sum(axis=1)) / 2
    return {"d": d, "d2": d2, "m": m, "sd": sd, "alt": alt, "tiles": tile_means(video)}


def measure(video, wins, work, stops=()):
    """Reads a chunk's video, keeps its measures and judges them (judge())."""
    st = chunk_stats(video)
    # The chunk's per-frame measures, kept before they are judged (the video goes unless --keep): a finding can be
    # read again -- or the thresholds changed -- without rendering the scenes anew (--rejudge), and a run that is
    # stopped keeps them.  Small: some 30 000 frames x 6 numbers and the tiles.
    np.savez_compressed(os.path.join(work, "stats_%s.npz" % (wins[0][0] if wins else "none")), d=st["d"], d2=st["d2"],
                        m=st["m"],
                        sd=st["sd"], alt=st["alt"], tiles=st["tiles"].astype(np.float16),
                        names=np.array([w[0] for w in wins]), a=np.array([w[1] for w in wins]),
                        b=np.array([w[2] for w in wins]), fps=FPS,
                        stops=np.array(list(stops), dtype=np.float64).reshape(-1, 2))
    return judge(st, wins, work, stops, video)


def judge(st, wins, work, stops=(), video=None):
    """Per window: the jump frames, the largest against its neighbourhood, and a strip around it (with the video).

    stops: the music's stops in the chunk (holds()).  The host holds the picture there -- its motion eases out
    within a tenth of a second and in again as fast (RenderPipeline::applyTransportModifiers).  That is no jump.
    A held frame is judged among held frames only, a free one among free ones.  The frames of the ease (a third of
    a second round each end of the hold: the log gives the stop to a tenth of a second) are judged against the free
    frames on their moving side -- before the hold where it sets in, after it where it lets go: a picture that
    slows down never changes more from frame to frame than it did while it moved, so the ease itself counts
    nothing, and a real jump at a stop still does.  (Until 03.12.2026 a window that began or ended at a stop counted
    the easing frames against a neighbourhood of standing ones: BismuthHyperLabyrinth, BottleWallTunnel and
    BakerHorseshoeFold in three chunks at the same second, BeatLattice and BioluminescentBreakingWave at another.)
    """
    d, m, sd, alt = st["d"], st["m"], st["sd"], st["alt"]
    sdv = np.asarray(sd, np.float32) if len(sd) else np.full(len(d) + 1, 255.0, np.float32)
    tm = st["tiles"].astype(np.float32)
    FREE, HELD, EASE_IN, EASE_OUT = 0, 1, 2, 3
    regime = np.zeros(len(d), np.int8)
    for t0, x in stops:
        e0, e1 = int((t0 - 0.1) * FPS), int((t0 + 0.25) * FPS)
        r0, r1 = int((t0 + x - 0.1) * FPS), int((t0 + x + 0.25) * FPS)
        regime[max(e1, 0):max(r0, 0)] = HELD
        regime[max(e0, 0):e1] = EASE_IN
        regime[max(r0, 0):r1] = EASE_OUT
    talt = np.zeros_like(tm)
    talt[1:-1] = (np.abs(tm[1:-1] - tm[:-2]) + np.abs(tm[1:-1] - tm[2:]) - np.abs(tm[:-2] - tm[2:])) / 2
    whole = tm.mean(axis=(1, 2))
    walt = np.zeros(len(whole))
    walt[1:-1] = (np.abs(whole[1:-1] - whole[:-2]) + np.abs(whole[1:-1] - whole[2:])
                  - np.abs(whole[:-2] - whole[2:])) / 2
    # a tile blinks in place: over the threshold, the whole frame not, and none of its eight neighbours half as far
    # in the frame before or after (a thing that passes lights the next tile then)
    hot = talt > 0.5 * TILE_FLICK
    pad = np.pad(hot, ((0, 0), (1, 1), (1, 1)))
    beside = np.zeros_like(hot)
    for dy in range(3):
        for dx in range(3):
            if dy != 1 or dx != 1:
                beside |= pad[:, dy:dy + hot.shape[1], dx:dx + hot.shape[2]]
    passing = np.zeros_like(hot)
    passing[1:-1] = beside[:-2] | beside[2:]
    tblink = (talt > TILE_FLICK) & (walt[:, None, None] < 0.5 * TILE_FLICK) & ~passing
    rows = []
    for name, a, b in wins:
        i0, i1 = int(a * FPS), min(int(b * FPS), len(d))
        jumps, worst, at, times = 0, 0.0, -1, []
        for i in range(i0, i1):
            if regime[i] == EASE_IN:             # against the picture as it moved before the hold
                lo, hi = max(i0, i - 30), i
                nb = d[lo:hi][regime[lo:hi] == FREE]
            elif regime[i] == EASE_OUT:          # ... and as it moves after it
                lo, hi = i + 1, min(i1, i + 31)
                nb = d[lo:hi][regime[lo:hi] == FREE]
            else:
                lo, hi = max(i0, i - 15), min(i1, i + 16)
                use = regime[lo:hi] == regime[i]
                use[i - lo] = False
                nb = d[lo:hi][use]
            if len(nb) < 5:
                continue
            med = float(np.median(nb))
            ratio = d[i] / max(med, 0.01)
            if d[i] > FLOOR and ratio > FACTOR and max(sdv[i], sdv[min(i + 1, len(sdv) - 1)]) > SD_MIN:
                jumps += 1
                if len(times) < 6:
                    times.append("%.1f" % ((i + 1) / FPS - a))
                if ratio > worst:
                    worst, at = ratio, i
        if at >= 0 and video:
            strip = os.path.join(work, "jump_%s.png" % name)
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", video, "-vf",
                            "select='between(n,%d,%d)',scale=320:180,tile=4x1" % (at - 1, at + 2), "-frames:v", "1",
                            strip])
        seg = d[i0:i1]
        steps = float(np.abs(np.diff(seg)).mean() / seg.mean()) if len(seg) > 2 and seg.mean() > STEP_FLOOR else 0.0
        flick = int((alt[i0 + 1:min(i1, len(alt))] > FLICK).sum())
        # flat frames: the picture collapses to almost one colour for a few frames and comes back (the eye passing
        # through a wall: SierpinskiOctahedronAbyss, MandelboxHyperCubeMetamaterial, TextureCrystalLatticeFlight --
        # until 03.12.2026 found only where the jump before or after it happened to be counted)
        # Counted where the collapse is abrupt (a neighbour within two frames has twice the deviation) and the frame
        # keeps its light (40 % of the neighbourhood's): a scene that fades to black between its events
        # (SteppedLeaderRace) or goes into a veil over half a second is none.
        flat, light, first_flat = 0, m.sum(axis=1), -1
        for i in range(i0, min(i1, len(sd))):
            lo, hi = max(i0, i - 30), min(i1, i + 31)
            med = float(np.median(sd[lo:hi]))
            if (med > FLAT_FLOOR and sd[i] < FLAT * med and light[i] > 0.4 * float(np.median(light[lo:hi]))
                    and float(sd[max(i0, i - 2):min(i1, i + 3)].max()) > 2.0 * sd[i]):
                flat += 1
                if first_flat < 0:
                    first_flat = i
        # strips of eight frames around the first flat frame and the worst flicker frame, as for the jumps
        if first_flat >= 0 and video:
            strip_at(video, first_flat, os.path.join(work, "flat_%s.png" % name))
        if flick >= 3 and video:
            w = i0 + 1 + int(np.argmax(alt[i0 + 1:min(i1, len(alt))]))
            strip_at(video, w, os.path.join(work, "flick_%s.png" % name))
        # tiles: a tile unlike both its neighbours in time, the whole frame not (a small thing that blinks or pops)
        j0, j1 = i0 + 1, min(i1, len(talt) - 1)
        tflick = 0
        if j1 > j0:
            seg = talt[j0:j1]
            hit = tblink[j0:j1]
            tflick = int(hit.any(axis=(1, 2)).sum())
            if tflick >= 3 and video:
                k = np.unravel_index(int(np.argmax(np.where(hit, seg, 0.0))), seg.shape)
                x, y = int(k[2]) * 640 // TILE_W, int(k[1]) * 360 // TILE_H
                subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", "%.3f" % max(0.0, (j0 + int(k[0]) - 3) / FPS),
                                "-i", video, "-vf", "drawbox=x=%d:y=%d:w=%d:h=%d:color=red@0.9:t=2,scale=320:180,"
                                "tile=8x1" % (x, y, 640 // TILE_W, 360 // TILE_H), "-frames:v", "1",
                                os.path.join(work, "tile_%s.png" % name)])
        # Shimmer: a picture that moves smoothly changes about twice as much over two frames as over one; a fine
        # pattern that moves faster than its own grain (lines below the pixel, a grid that aliases) is a new picture
        # every frame, and the change over two frames is hardly larger (PlasmaVortexGrid: 1.06, 04.12.2026).
        shim = ""
        if "d2" in st and i1 - i0 > 10:
            md1 = float(np.median(d[i0:i1]))
            if md1 > SHIM_FLOOR:
                shim = round(float(np.median(st["d2"][i0:max(i0 + 1, i1 - 1)])) / md1, 2)
        rows.append((name, jumps, round(worst, 1), round(b - a, 1), round(at / FPS, 2) if at >= 0 else -1,
                     " ".join(times), round(steps, 2), flick, flat, tflick, shim))
    return rows


def merge_rows(rows):
    """A scene the bench showed twice: one row (the jumps summed, the worst kept)."""
    merged = {}
    for r in rows:
        m = merged.get(r[0])
        shims = [x for x in ((m[10] if m is not None else ""), r[10]) if x != ""]
        merged[r[0]] = r if m is None else (r[0], m[1] + r[1], max(m[2], r[2]), round(m[3] + r[3], 1),
                                            m[4] if m[2] >= r[2] else r[4], (m[5] + " " + r[5]).strip(),
                                            max(m[6], r[6]), m[7] + r[7], m[8] + r[8], m[9] + r[9],
                                            min(shims) if shims else "")
    return list(merged.values())


def rejudge(work, tsv):
    """--rejudge: every chunk's rows again from its kept measures (stats_*.npz) and its log -- after a change of the
    thresholds or of the windows, without rendering.  The strips stay as they are (they need the video); the old
    rows go to jumps_before_rejudge.tsv."""
    import glob
    out = []
    for lf in sorted(glob.glob(os.path.join(work, "TestJump*.log"))):
        log = io.open(lf, encoding="utf-8", errors="replace").read()
        named = windows(log, 1e9)                # (the measures are filed under the first window's scene)
        first = named[0][0] if named else None
        path = os.path.join(work, "stats_%s.npz" % first)
        if first is None or not os.path.exists(path):
            print("%s: no measures kept (%s)" % (os.path.basename(lf), first), flush=True)
            continue
        z = np.load(path)
        st = {k: z[k] for k in ("d", "d2", "m", "sd", "alt", "tiles") if k in z.files}   # (d2 since 04.12.2026)
        wins = windows(log, (len(st["d"]) + 1) / FPS)
        shown = set(str(n) for n in z["names"])
        wins = [w for w in wins if w[0] in shown] if shown else wins
        out += merge_rows(judge(st, wins, work, holds(log)))
    if os.path.exists(tsv):
        os.replace(tsv, os.path.join(work, "jumps_before_rejudge.tsv"))
    seen = set()
    with io.open(tsv, "w", encoding="utf-8") as o:
        for r in out:
            if r[0] not in seen:                 # (a scene a second chunk showed again at its end: the first counts)
                seen.add(r[0])
                o.write("\t".join(str(x) for x in r) + "\n")
    print("%d rows judged again from %s" % (len(seen), work), flush=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("preset")
    ap.add_argument("--scenes", default="")
    ap.add_argument("--entry", type=int, default=0, help="the shaders' n-th entry in Komplett instead of the first (a scene "
                    "of 3D models has one a model); a run name of its own for each")
    ap.add_argument("--chunk", type=int, default=30)
    ap.add_argument("--first-chunk", type=int, default=0, help="number of the first chunk preset (parallel runs)")
    ap.add_argument("--only-chunk", type=int, default=-1,
                    help="run only this chunk of the list (0-based; to repeat one in its own company of scenes)")
    ap.add_argument("--mod", default="1")
    ap.add_argument("--report", action="store_true")
    ap.add_argument("--keep", action="store_true", help="keep the chunk videos")
    ap.add_argument("--rejudge", action="store_true",
                    help="the rows again from the kept measures and logs (no rendering), then the report")
    ap.add_argument("--steps", action="store_true", help="report: rank by stepping")
    ap.add_argument("--flicker", action="store_true", help="report: rank by flicker frames")
    ap.add_argument("--flat", action="store_true", help="report: the scenes with flat frames (the eye in a wall)")
    ap.add_argument("--tiles", action="store_true", help="report: rank by flickering tiles (small things that blink)")
    ap.add_argument("--shimmer", action="store_true",
                    help="report: rank by shimmer (the change over two frames against one: a fine pattern that aliases)")
    ap.add_argument("--events", action="store_true",
                    help="the piece with every event in it (Tools/make_event_wav.py) and a short photo cycle")
    ap.add_argument("--music-lead", type=float, default=0.0, help="seconds of silence before the music")
    ap.add_argument("--labs", action="store_true", help="the labs, every class held once (lab_runs) and walking")
    ap.add_argument("--no-pins", action="store_true", help="with --labs: only the labs walking, no pinned runs")
    ap.add_argument("--calm", action="store_true", help="the chunk presets carry a fade floor: a calm preset's audio")
    ap.add_argument("--fx", default="", help="the overlays, one chunk each over --fx-base: 'all' or names")
    ap.add_argument("--fx-base", default="AuroraTubeFlight", help="with --fx: the scene under the overlay")
    ap.add_argument("--trans", default="", help="the transitions, one chunk each: 'all' or names")
    ap.add_argument("--trans-scenes", default="AuroraTubeFlight,LiquidLightShow",
                    help="with --trans: the two scenes that take turns")
    ap.add_argument("--uniforms", action="store_true",
                    help="keep the audio uniforms of every frame per chunk (TestJumpNN.uniforms.csv, some 15 MB each)")
    a = ap.parse_args()
    global LEAD, CALM, EVENTS, UNIFORMS, ENTRY
    ENTRY = a.entry
    UNIFORMS = a.uniforms
    LEAD = a.music_lead
    CALM = a.calm
    EVENTS = a.events
    work = os.path.join(ROOT, ".screen", "jumps", a.preset)
    os.makedirs(work, exist_ok=True)
    tsv = os.path.join(work, "jumps.tsv")
    if a.rejudge:
        rejudge(work, tsv)
    elif a.trans and not a.report:
        global TURNS
        TURNS = True
        scenes, plain, cross = blocks()
        pair = [n.strip() for n in a.trans_scenes.split(",") if n.strip() in scenes][:2]
        tr = sorted(n for n in TRANSITIONS if n != "Crossfade") if a.trans == "all" else \
            [n.strip() for n in a.trans.split(",") if n.strip() in TRANSITIONS]
        done = set()
        if os.path.exists(tsv):
            done = {l.split("\t")[0] for l in io.open(tsv, encoding="utf-8") if l.strip()}
        todo = [n for n in tr if "TR_" + n not in done]
        print("%d transitions between %s, %d measured before, %d to go" % (len(tr), "/".join(pair), len(tr) - len(todo),
                                                                        len(todo)), flush=True)
        global FADE_FLOOR
        for k, n in enumerate(todo):
            mf = re.search(r'minFade="([0-9.]+)"', TRANSITIONS[n])
            FADE_FLOOR = max(float(mf.group(1)) if mf else 0.0, 2.0)
            video, log = run_chunk(a.first_chunk + k, pair, scenes, plain, TRANSITIONS[n], work, a.mod)
            if not os.path.exists(video):
                print("%s: no video" % n, flush=True)
                continue
            total = chunk_secs(len(pair))
            fades = sum(1 for line in log.splitlines() if FADE.match(line))
            rows = merge_rows(measure(video, [("TR_" + n, GUARD_IN, total - GUARD_OUT)], work, holds(log)))
            with io.open(tsv, "a", encoding="utf-8") as o:
                for r in rows:
                    o.write("\t".join(str(x) for x in r) + "\n")
            if not a.keep:
                os.remove(video)
            print("%s: %d fades, %s" % (n, fades, " ".join(str(x) for x in rows[0][1:4]) if rows else "no window"),
                  flush=True)
    elif a.fx and not a.report:
        scenes, plain, cross = blocks()
        fx = sorted(n for n in OVERLAYS if n != "FxPlain") if a.fx == "all" else \
            [n.strip() for n in a.fx.split(",") if n.strip() in OVERLAYS]
        done = set()
        if os.path.exists(tsv):
            done = {l.split("\t")[0] for l in io.open(tsv, encoding="utf-8") if l.strip()}
        todo = [n for n in fx if "FX_" + n not in done]
        print("%d overlays over %s, %d measured before, %d to go" % (len(fx), a.fx_base, len(fx) - len(todo),
                                                                    len(todo)), flush=True)
        for k, n in enumerate(todo):
            video, log = run_chunk(a.first_chunk + k, [a.fx_base], scenes, OVERLAYS[n], cross, work, a.mod)
            if not os.path.exists(video):
                print("%s: no video" % n, flush=True)
                continue
            total = chunk_secs(1)
            wins = [w for w in windows(log, total) if w[0] == a.fx_base]
            if not any(FADE.match(line) for line in log.splitlines()):
                wins = [(a.fx_base, GUARD_IN, total - GUARD_OUT)]
            # the window under the overlay's name, so every overlay keeps its own measures and strips (named by the
            # base scene, each chunk overwrote the last one's)
            wins = [("FX_" + n, w0, w1) for _, w0, w1 in wins]
            rows = merge_rows(measure(video, wins, work, holds(log)))
            with io.open(tsv, "a", encoding="utf-8") as o:
                for r in rows:
                    o.write("\t".join(str(x) for x in r) + "\n")
            if not a.keep:
                os.remove(video)
            print("%s: %s" % (n, " ".join(str(x) for x in rows[0][1:4]) if rows else "no window"), flush=True)
    elif not a.report:
        scenes, plain, cross = blocks()
        spec = io.open(a.scenes[1:], encoding="utf-8").read() if a.scenes.startswith("@") else a.scenes
        names = [n.strip() for n in re.split(r"[,\s]+", spec) if n.strip()] if spec else ([] if a.labs else preset_scenes(a.preset))
        if a.labs:
            labs = [n for n in (names if spec else scenes) if n in scenes and lab_kind(n)]
            runs = {} if a.no_pins else lab_runs({n: scenes[n] for n in labs}, work)
            scenes.update(runs)
            names = sorted(set(labs) | set(runs) | {n for n in names if spec and n in scenes})
        else:
            names = sorted(n for n in names if n in scenes and not lab_kind(n))
        done = set()
        if os.path.exists(tsv):
            done = {l.split("\t")[0] for l in io.open(tsv, encoding="utf-8") if l.strip()}
        todo = [n for n in names if n not in done]
        print("%d scenes, %d measured before, %d to go" % (len(names), len(done), len(todo)), flush=True)
        for k in range(0, len(todo), a.chunk):
            if a.only_chunk >= 0 and k // a.chunk != a.only_chunk:
                continue
            part = todo[k:k + a.chunk]
            video, log = run_chunk(a.first_chunk + k // a.chunk, part, scenes, plain, cross, work, a.mod)
            if not os.path.exists(video):
                print("chunk %d: no video" % (k // a.chunk), flush=True)
                continue
            total = chunk_secs(len(part))
            wins = [w for w in windows(log, total) if w[0] in part]
            if len(part) == 1 and not any(FADE.match(line) for line in log.splitlines()):
                # one scene alone never fades: the scheduler lets it run on and starts its solo over (docs/
                # engine-internals.md (83)).  The whole clip is its window, the bench's 25-s marks included.
                wins = [(part[0], GUARD_IN, total - GUARD_OUT)]
            rows = merge_rows(measure(video, wins, work, holds(log)))
            merged = {r[0] for r in rows}
            missing = [n for n in part if n not in merged]
            if missing:
                print("chunk %d: not on screen long enough: %s" % (k // a.chunk, ",".join(missing)), flush=True)
            with io.open(tsv, "a", encoding="utf-8") as o:
                for r in rows:
                    o.write("\t".join(str(x) for x in r) + "\n")
            if not a.keep:
                os.remove(video)
            print("chunk %d: %d scenes, %d with jumps" % (k // a.chunk, len(rows), sum(1 for r in rows if r[1])),
                  flush=True)
            if EVENTS:
                ev = window_events(log, wins)
                bare = [n for n, dr, st in ev if dr == 0 or st == 0]
                print("chunk %d: %d drops and %d stops in %d windows%s" % (
                    k // a.chunk, sum(e[1] for e in ev), sum(e[2] for e in ev), len(ev),
                    "; without a drop or a stop: " + ",".join(bare) if bare else ""), flush=True)
    rows = [l.rstrip("\n").split("\t") for l in io.open(tsv, encoding="utf-8") if l.strip()]
    rows = [r + [""] * (11 - len(r)) for r in rows]  # rows from before the stepping, flicker, flat, tile, shimmer columns

    def shm(r):
        return float(r[10]) if r[10] not in ("", None) else 9.0

    if a.shimmer:
        rows.sort(key=shm)
        print("%-36s %7s %6s %6s %6s" % ("scene", "d2/d1", "jumps", "flick", "tiles"))
        for r in rows[:60]:
            if shm(r) >= SHIM_BAD:
                break
            print("%-36s %7s %6s %6s %6s" % (r[0], r[10], r[1], r[7], r[9]))
        print("%d scenes measured, %d with a shimmer measure, %d under %.2f"
              % (len(rows), sum(1 for r in rows if r[10] != ""), sum(1 for r in rows if shm(r) < SHIM_BAD), SHIM_BAD))
        return

    def til(r):
        return int(r[9] or 0)

    def stp(r):
        return float(r[6] or 0)

    def flk(r):
        return int(r[7] or 0)

    def flt(r):
        return int(r[8] or 0)

    if a.tiles:
        rows.sort(key=lambda r: -til(r))
        print("%-36s %6s %6s %6s %6s" % ("scene", "tiles", "jumps", "flick", "flat"))
        for r in rows[:80]:
            if til(r) < 3:
                break
            print("%-36s %6s %6s %6s %6s" % (r[0], r[9], r[1], r[7], r[8]))
        print("%d scenes measured, %d with a flickering tile (3 frames or more)"
              % (len(rows), sum(1 for r in rows if til(r) >= 3)))
        return
    if a.flat:
        rows.sort(key=lambda r: -flt(r))
        print("%-36s %6s %6s %6s" % ("scene", "flat", "jumps", "flick"))
        for r in rows[:60]:
            if flt(r) < 1:
                break
            print("%-36s %6s %6s %6s" % (r[0], r[8], r[1], r[7]))
        print("%d scenes measured, %d with a flat frame" % (len(rows), sum(1 for r in rows if flt(r))))
        return
    if a.flicker:
        rows.sort(key=lambda r: -flk(r))
    elif a.steps:
        rows.sort(key=lambda r: -stp(r))
    else:
        rows.sort(key=lambda r: (-int(r[1]), -float(r[2])))
    print("%-36s %6s %8s %6s %8s %6s %6s  %s" % ("scene", "jumps", "worst x", "secs", "at", "steps", "flick",
                                                 "seconds into the window"))
    for r in rows[:60]:
        if (flk(r) < 3) if a.flicker else ((stp(r) < 0.6) if a.steps else (int(r[1]) == 0)):
            break
        print("%-36s %6s %8s %6s %8s %6s %6s  %s" % (r[0], r[1], r[2], r[3], r[4], r[6], r[7], r[5]))
    print("%d scenes measured, %d with a jump, %d stepping (J >= 0.6), %d flickering (3 frames or more), "
          "%d with a flat frame, %d with a flickering tile (3 frames or more)"
          % (len(rows), sum(1 for r in rows if int(r[1])), sum(1 for r in rows if stp(r) >= 0.6),
             sum(1 for r in rows if flk(r) >= 3), sum(1 for r in rows if flt(r)), sum(1 for r in rows if til(r) >= 3)))


if __name__ == "__main__":
    main()
