# -*- coding: utf-8 -*-
"""Regenerate the genre presets from Komplett.xml.

Komplett.xml is the master list: every scene and FX entry lives there with
its mood tags, formulas and parameter ranges.  This tool filters that master
by mood into the genre configurations, so adding a scene to Komplett (with
moods) and re-running this script is all it takes to roll it out everywhere.

    python Tools/make_genre_configs.py          (run from the repo root)

Genres. SCENES of the genre presets are chosen by rated fit
(Tools/preset_fit.tsv, see select_by_fit below): at least 400 distinct scenes
each, best fit first, dull ones last. The mood rules below still pick the FX
overlays and transitions, and the scenes nobody has rated yet:
    Ambient      calm or dreamy, never aggressive -- music without a beat
    Downtempo    calm, dreamy or bright, never aggressive -- the slow beat:
                 chillout, trip-hop, lounge
    SpaceAmbient the hand-curated `space` tag: ships, worlds, deep sky --
                 long scene times and long crossfades (see TIMING)
    Cinematic    calm, bright or dreamy, never aggressive or psychedelic --
                 classical, film music, piano: landscapes, architecture,
                 painting, slow flights; long scenes and long fades
    Club         aggressive, or bright without calm
    Electronic   aggressive, energetic, bright or psychedelic, never calm --
                 by its own rating column the synthetic look: grids,
                 lasers, neon, spectra, data, tunnels, hard geometry
    Psytrance    psychedelic, aggressive or energetic, never calm -- the
                 driving psychedelic look: tunnels, fractal flights,
                 kaleidoscopes, hard patterns
    Psychedelic  psychedelic
    Noir         dark
    Kaleidoscopes  nothing but real kaleidoscopes, for calm music as for driving:
                 only what its own rating column names (CHOSEN_ONLY)
    Allround     everything, every model variant

Komplett.xml itself stays hidden: it is the master, not a show.
"""
import re, os, sys

os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
sys.path.insert(0, "Tools")
import ship_stories

SRC = "Presets/Komplett.xml"
# Relative to the executable's working directory (bin/), exactly like the
# shader paths ("..\\\\Scene2D\\\\X.frag").  The bundled photo library lives in
# Images/ beside Presets/; a user who wants their own pictures sets
# imageDirectory in kaleidoscope_settings.ini instead of editing generated
# files, which this script would overwrite on its next run.
IMAGE_DIR = "..\\\\Images"

# Every rule takes (moods, head): the mood set, and the entry's opening tag.
# Most only need the moods, but "loads a real 3D model" is a property of the
# tag (geom="mesh") and no mood can stand in for it.
def rule_ambient(m, h):     return ("calm" in m or "dreamy" in m) and "aggressive" not in m
def rule_club(m, h):        return "aggressive" in m or ("bright" in m and "calm" not in m)
def rule_electronic(m, h):  return bool(m & {"aggressive", "energetic", "bright", "psychedelic"}) and "calm" not in m
def rule_noir(m, h):        return "dark" in m
def rule_psychedelic(m, h): return "psychedelic" in m
def rule_cinematic(m, h):   return (("calm" in m or "bright" in m or "dreamy" in m)
                                    and "aggressive" not in m and "psychedelic" not in m)
def rule_downtempo(m, h):   return bool(m & {"calm", "dreamy", "bright"}) and "aggressive" not in m
def rule_psytrance(m, h):   return bool(m & {"psychedelic", "aggressive", "energetic"}) and "calm" not in m
def rule_all(m, h):         return True
# The kaleidoscopes' overlays and transitions; its scenes are named one by one (CHOSEN_ONLY).  Soft ones and those along
# the motif: a wipe or a block cuts a star in two.
def rule_kaleido(m, h):     return bool(m & {"calm", "dreamy"}) and "aggressive" not in m
# Preset-only tag, curated by hand in Komplett.xml: cosmic subject AND a
# slow character.  Deliberately NOT derived from calm/dreamy -- plenty of
# calm scenes are not space, and a few space ones (a black hole) are not
# calm but belong in the mood anyway -- as long as they are not aggressive.
# Not aggressive (14.09.2026): 59 of 257 space entries were -- a gamma-ray
# burst, a planetary collision, a racing flight -- and a calm space preset
# is exactly where they do not fit.
def rule_space(m, h):       return "space" in m and "aggressive" not in m

# Preset-wide timing overrides (seconds): solo min/max, crossfade min/max.
# Absent = the engine's own 20..90 s scene / 15 s fade baseline.
# These four numbers are the PHOTO pacing -- background-image solo min/max and
# cross-fade min/max, in seconds. They are NOT the scene times: those live on
# the individual entries (minTimeSolo/maxTimeSolo). An earlier revision set
# the review bench (TestAlle, retired 18.10.2026) to (8, 9, 1, 2) here in
# the belief it was stating the scene time in the file -- what it actually did was rotate the background photograph every
# 8-9 s with a snappy 1-2 s fade, downbeat-quantised like the scene changes
# and at nearly their period, so the photo swap drifted onto the seconds right
# AFTER each scene change. The scene's palette and the exposure both follow
# the photograph, so every such swap read as the fresh scene abruptly changing
# brightness -- reported three times before the cause was this line.
TIMING = {
    "SpaceAmbient": (55, 150, 22, 45),
    # Long photo stretches under long scenes: a picture is part of the mood here.
    "Cinematic": (50, 140, 20, 40),
    # The photo is what lies in the chamber: it stays long enough to be seen turning, and the next one melts in.
    "Kaleidoscopes": (45, 120, 14, 28),
}

# Floor on every natural scene fade (seconds), written as timeSceneFadeMin.
# With a beat in the music the scheduler clamps fades to four beats (2 s at
# 120 BPM), which is right for a club preset and wrong for a calm one: the
# user found transitions "very, very fast" in Ambient and SpaceAmbient
# (14.09.2026). A preset with a floor also never hard-cuts on a drop.
# Raised for the slowest genres on 22.10.2026 ("slowly and flowing", user):
# Ambient 5 -> 8, SpaceAmbient 6 -> 10, Downtempo 4 -> 6 -- with a beat in the
# music every fade there sat on the floor (the scene plan run on the 128-BPM
# structure track: median 5.0 s in Ambient).  The floor holds for the FX
# overlays too (SceneScheduler::tickFx), which faded in four beats before.
SCENE_FADE_MIN = {
    "Ambient": 8,
    "SpaceAmbient": 10,
    "Cinematic": 6,
    "Downtempo": 6,
    "Kaleidoscopes": 5,
}

# The light on the music's events per genre (docs/engine-internals.md (90)), written as drumLight, dropFlash and
# stopDim: how much of the drum envelopes the shaders' light gets (1: as the scenes are written), how strong the drop
# and the flashback that comes with it are, and how far the picture dims at a stop of the music (1: a quarter).
# The calm genres pulse half as much and know neither a flashback nor a dim -- what the detector takes for a drop in
# an ambient piece is a swell.  The genres not named keep 1 / 1 / 1.  The user's ini key drumLight multiplies the
# first for every preset.
EVENT_LIGHT = {
    "Ambient": (0.5, 0.0, 0.0),
    "SpaceAmbient": (0.5, 0.0, 0.0),
    "Cinematic": (0.6, 0.5, 0.5),
    "Downtempo": (0.7, 0.5, 0.5),
    "Noir": (0.8, 1.0, 1.0),
    "Kaleidoscopes": (0.8, 0.5, 0.5),
}

# The modulation's character per genre (Modulation.h, docs/engine-internals.md (74)), written as modAmount and modRate:
# how much of their range the scenes' free knobs and constants move (1 normal; up to 2) and how fast the modulators
# run (1 normal).  The calm genres move little and slowly, the wild ones more and faster; Cinematic keeps the photo
# recognisable.  (The user asked for it on 02.12.2026: "modulation like in a synthesiser, also of the shaders'
# constants, wherever it makes sense -- and always continuous".)  Komplett and Allround keep 1 / 1.
MODULATION = {
    "Ambient": (0.7, 0.55),
    "SpaceAmbient": (0.75, 0.5),
    "Downtempo": (0.85, 0.7),
    "Cinematic": (0.6, 0.6),
    "Noir": (0.7, 0.7),
    "Electronic": (1.1, 1.2),
    "Club": (1.1, 1.3),
    "Psychedelic": (1.4, 1.1),
    "Psytrance": (1.25, 1.4),
    "Kaleidoscopes": (0.8, 0.7),
}

# (name, scene rule, hidden [, FX/transition rule])
# SpaceAmbient selects its SCENES by the curated `space` tag, but no FX or
# transition carries that tag -- filtering overlays by it would leave the
# preset with FxPlain and Crossfade alone.  Its overlays therefore use the
# ambient rule: calm or dreamy, never aggressive.
CHAIN_LABS = ("ChainLab2D", "ChainLab3D", "ChainLabTunnel", "ChainSlice3D")
# ---- Long walking lab stays (16.10.2026) ------------------------------------
# "Visualisations that run for hours, better days, without the same scenes
# coming back" (user, 16.10.2026).  The hand-made scenes run out -- some 400 per
# preset, each back two or three times a day -- the chain labs never do, but
# they were one entry among 400 and got about one percent of the time.  Each
# genre preset therefore gives its walking labs a share of the screen time
# (LAB_SHARE, written as labShare: the scheduler's lab clock calls a lab when
# the labs are behind, never two in a row -- values chosen by the user) and
# replaces its lab entries by genre variants (LAB_FLAVOURS): the lab files with
# the genre's knob ranges.  The walk keeps to an entry's ranges
# (ChainLab::resetWalk()), and the classes are sorted calm .. wild, so a
# range is a character: Ambient walks the calm three fifths, Club the wild
# half, Cinematic stays with the photo and the relief look.  Every variant walks
# (morphP 0.5..1) and stays LAB_STAY seconds; their probabilities only weigh
# the variants against each other (which lab, when the clock calls one).
# The presets whose music is EDM ask for the second build-up signal of 27.11.2026 (buildUp="new", read by
# Configuration.cpp and handed to the analyser by the GLwidget): on the 17 EDM builds of the score-cued demos it
# separates builds from grooves with an AUC of 0.92 against 0.53, on crescendos (Cinematic, Ritual) it is worse --
# so the other presets keep the old signal (the user's decision of 27.11.2026).
BUILD_UP_NEW = {"Club", "Electronic", "Psytrance", "Psychedelic"}
LAB_SHARE = {"Psychedelic": 0.50, "SpaceAmbient": 0.40, "Club": 0.40, "Allround": 0.35, "Ambient": 0.35,
             "Noir": 0.25, "Electronic": 0.30, "Psytrance": 0.45, "Downtempo": 0.30, "Cinematic": 0.15,
             "Kaleidoscopes": 0.20}
# 23.12.2026, the user: nine minutes of one lab are too long, three of an electronic one as well.  A visit now lasts a
# few minutes, with acts of 30 to 55 seconds in it (ChainLab::stepActs()), so it still shows two to five kinds of
# picture; the labs' share of the evening stays the same, they come more often instead.
LAB_STAY = {"Ambient": (120, 270), "SpaceAmbient": (120, 270), "Club": (60, 150), "Psychedelic": (90, 210),
            "Noir": (90, 210), "Allround": (90, 210), "Electronic": (60, 150), "Psytrance": (60, 150),
            "Downtempo": (90, 210), "Cinematic": (90, 210), "Kaleidoscopes": (90, 210)}
# The characters: knob ranges as fractions of the energy-sorted class lists
# (chainAP..chainDP the 2D chain, spaceP/coreP/bodyP the 3D world, styleP the
# look: photo | relief | contour lines | flow | glowing edges) and of the plain
# knobs (speedP flow speed, paletteP photo colours .. colour field, glowP the
# afterglow from 0.15 up, detailP texture sharpness).  A knob an entry does not
# have is skipped.
CALM = {"chainAP": ("0", "0.6"), "chainBP": ("0", "0.65"), "chainCP": ("0", "0.6"), "chainDP": ("0", "0.6"),
        "spaceP": ("0", "0.7"), "coreP": ("0", "0.65"), "bodyP": ("0", "0.7"),
        "styleP": ("0", "0.8"), "speedP": ("0", "0.4"), "glowP": ("0.2", "1")}
WILD = {"chainAP": ("0.35", "1"), "chainBP": ("0.3", "1"), "chainCP": ("0.3", "1"), "chainDP": ("0.35", "1"),
        "spaceP": ("0.3", "1"), "coreP": ("0.35", "1"),
        "styleP": ("0.4", "1"), "speedP": ("0.5", "1"), "glowP": ("-0.6", "0.5"), "paletteP": ("0.3", "1")}
FULL = {}
COLOUR = {"paletteP": ("0.35", "1"), "glowP": ("0", "1")}
SPACE = {"chainAP": ("0", "0.75"), "chainDP": ("0", "0.7"), "styleP": ("0", "0.8"), "speedP": ("0", "0.35"),
         "glowP": ("0", "1")}
NOIR = {"styleP": ("0", "0.6"), "paletteP": ("0", "0.35"), "speedP": ("0", "0.6"), "glowP": ("-0.6", "0.6")}
# The photograph stays recognisable (Cinematic) -- photo and relief look,
# photo colours, sharp texture, and the classes before the openings (the
# tunnel-like chainAP classes sit in its upper third, chainCP spiral and
# tunnel at its end); no tunnel lab.
PHOTO = {"chainAP": ("0", "0.7"), "chainCP": ("0", "0.85"), "chainDP": ("0", "0.7"), "styleP": ("0", "0.4"),
         "paletteP": ("0", "0.35"), "detailP": ("0.5", "1"), "speedP": ("0", "0.5"), "glowP": ("-0.6", "0.4")}
# (lab, probability, ranges, extra mood tag, colour grade)
# The tunnel is a kind of picture of the 2D lab since 23.12.2026 (EffectShader's TunnelKind), so the tunnel lab is no
# entry of its own here any more; its weight went to the 2D lab.  Komplett keeps it for the editor and the tools.
LAB_FLAVOURS = {
    "Ambient": [("ChainLab2D", 0.85, CALM, "calm", ""),
                ("ChainLab3D", 0.4, CALM, "calm", ""), ("ChainSlice3D", 0.25, CALM, "calm", "")],
    "SpaceAmbient": [("ChainLab3D", 0.6, SPACE, "calm", ""), ("ChainSlice3D", 0.45, SPACE, "calm", ""),
                     ("ChainLab2D", 0.5, dict(CALM, speedP=("0", "0.35")), "calm", "")],
    "Club": [("ChainLab2D", 0.95, WILD, "aggressive", ""),
             ("ChainLab3D", 0.4, WILD, "aggressive", ""), ("ChainSlice3D", 0.25, WILD, "aggressive", "")],
    # Electronic: the wild half, its flow quick and its colours past the photo's own.
    "Electronic": [("ChainLab2D", 0.95, dict(WILD, paletteP=("0.4", "1")), "energetic", ""),
                   ("ChainLab3D", 0.4, WILD, "energetic", ""),
                   ("ChainSlice3D", 0.3, WILD, "energetic", "")],
    "Psychedelic": [("ChainLab2D", 0.8, COLOUR, "", ""), ("ChainLab2D", 0.4, WILD, "aggressive", ""),
                    ("ChainLab3D", 0.4, COLOUR, "", ""),
                    ("ChainSlice3D", 0.35, COLOUR, "", "")],
    "Noir": [("ChainLab2D", 0.85, NOIR, "dark", "fade,grey,sepia"),
             ("ChainLab3D", 0.4, NOIR, "dark", "fade,grey,sepia")],
    "Cinematic": [("ChainLab2D", 0.6, PHOTO, "calm", ""), ("ChainLab3D", 0.35, PHOTO, "calm", "")],
    # Psytrance: the wild half in full colour.
    "Psytrance": [("ChainLab2D", 1.0, dict(WILD, paletteP=("0.35", "1")), "", ""),
                  ("ChainLab3D", 0.4, WILD, "", ""), ("ChainSlice3D", 0.3, WILD, "", "")],
    # Downtempo: the calm classes, but colourful and flowing.
    "Downtempo": [("ChainLab2D", 0.8, dict(CALM, paletteP=("0.2", "1")), "calm", ""),
                  ("ChainLab3D", 0.4, CALM, "calm", ""),
                  ("ChainSlice3D", 0.25, CALM, "calm", "")],
    # Kaleidoscopes: the 2D lab alone, all of its worlds real kaleidoscopes (mirrorP) and the photo's own colours in them.
    "Kaleidoscopes": [("ChainLab2D", 1.0, {"mirrorP": ("1", "1"), "styleP": ("0", "0.4"), "paletteP": ("0", "0.35"),
                                            "detailP": ("0.5", "1"), "speedP": ("0", "0.6"), "glowP": ("-0.6", "0.4")},
                       "", "")],
    "Allround": [("ChainLab2D", 0.85, FULL, "", ""),
                 ("ChainLab3D", 0.4, FULL, "", ""), ("ChainSlice3D", 0.35, FULL, "", "")],
}

GENRES = [
    ("Ambient",     rule_ambient,     False),
    ("Downtempo",   rule_downtempo,   False),
    ("SpaceAmbient", rule_space,      False, rule_ambient),
    ("Cinematic",   rule_cinematic,   False),
    ("Club",        rule_club,        False),
    ("Electronic",  rule_electronic,  False),
    ("Psytrance",   rule_psytrance,   False),
    ("Psychedelic", rule_psychedelic, False),
    ("Noir",        rule_noir,        False),
    ("Kaleidoscopes", rule_kaleido,   False),
    ("Allround",    rule_all,         False),
]

src = open(SRC, encoding="utf-8").read()

# Whole entry blocks (open tag .. matching close tag): scenes, FX overlays
# and scene transitions alike.
BLOCK = re.compile(
    r"[ \t]*<(TextureShader|CombineShader|TransitionShader)\b[^>]*>.*?</\1>[ \t]*\n",
    re.S)
blocks = []
for m in BLOCK.finditer(src):
    tag = m.group(1)
    head = m.group(0).split(">", 1)[0]
    mm = re.search(r'mood="([^"]*)"', head)
    moods = set(t.strip() for t in mm.group(1).split(",")) if mm else set()
    fm = re.search(r'file="[^"]*[\\/](\w+)\.(?:frag)"', head)
    name = fm.group(1) if fm else "?"
    blocks.append((tag, name, moods, m.group(0), head))

scenes = [b for b in blocks if b[0] == "TextureShader"]
fx     = [b for b in blocks if b[0] == "CombineShader"]
trans  = [b for b in blocks if b[0] == "TransitionShader"]
# The entries the ships' stories alone call (Tools/ship_stories.py): no scene of the ordinary show, and none of a
# preset that tells no stories.
told   = [b for b in scenes if 'story="' in b[4] and 'probability="0"' in b[4]]
scenes = [b for b in scenes if b not in told]
print("master: %d scenes and %d for stories alone, %d fx, %d transitions" % (len(scenes), len(told), len(fx), len(trans)))

def lab_flavour(genre, lab, prob, ranges, mood_tag, grade):
    """One genre variant of a chain lab (LAB_FLAVOURS): the master entry with the variant's knob ranges, always
    walking, staying LAB_STAY[genre] seconds -- as a block tuple like the parsed ones."""
    base = [b for b in scenes if b[1] == lab]
    if not base:
        sys.exit("make_genre_configs: %s is not in %s" % (lab, SRC))
    blk = base[0][3].rstrip("\n")
    for knob, (lo, hi) in dict(ranges, morphP=("0.5", "1")).items():
        blk = re.sub(r'(<float name="%s") minValue="[^"]*" maxValue="[^"]*"' % knob,
                     r'\1 minValue="%s" maxValue="%s"' % (lo, hi), blk)
    head = blk.split(">", 1)[0]
    new_head = re.sub(r'probability="[^"]*"', 'probability="%.3g"' % prob, head, count=1)
    moods = set(base[0][2])
    if mood_tag and mood_tag not in moods:
        new_head = re.sub(r'mood="', 'mood="%s,' % mood_tag, new_head, count=1)
        moods.add(mood_tag)
    attrs = ('grade="%s" ' % grade if grade else "") + 'minTimeSolo="%d" maxTimeSolo="%d" ' % LAB_STAY[genre]
    new_head = new_head.replace("<TextureShader ", "<TextureShader " + attrs, 1)
    return ("TextureShader", lab, moods, new_head + blk[len(head):] + "\n", new_head)

# A knob named in a variant must exist on some lab (a typo would silently leave the range open).
_lab_knobs = set(re.findall(r'<float name="(\w+)"', "".join(b[3] for b in scenes if b[1] in CHAIN_LABS)))
for _genre, _variants in LAB_FLAVOURS.items():
    for _v in _variants:
        _bad = set(_v[2]) - _lab_knobs
        if _bad or _v[0] not in CHAIN_LABS:
            sys.exit("make_genre_configs: LAB_FLAVOURS[%s] names %s" % (_genre, sorted(_bad) or _v[0]))

# The two untagged workhorses must survive every mood filter: FxPlain is the
# resident pass-through overlay, Crossfade the fallback transition — a genre
# preset without either would break the 90%-Plain calibration (or fall back
# to the engine's built-in warning path).
ALWAYS = {"FxPlain", "Crossfade"}

# ---- Transitions along the motif (23.12.2026) ---------------------------------
# The Motif*.frag transitions cut both pictures along their own outlines (Source/FrameParts.h): leaves, stones, hulls
# come loose one by one and land as parts of the next picture.  Their preset-only tag `motif` lets them into every
# genre, whatever its mood rule says, because what they look like comes from the pictures; the calm genres still ask
# the measured profile (SOFT_GENRES).
EVERYWHERE = {"motif"}

# ---- Soft transitions in the calm genres (22.10.2026) -----------------------
# "With Ambient the transitions should not come suddenly but slowly and
# flowing" (user, 22.10.2026).  The fade floors (SCENE_FADE_MIN) make every
# fade long; these rules take out what stays abrupt at any length.  Measured
# (Tools/transition_profile.tsv, PresetEditor --transprofile): a transition
# that does 80 % of its change in less than SOFT_CORE of the fade (Luminance:
# a quarter), one that flashes brighter than both ends by more than SOFT_FLASH
# (PolaroidDevelopSquare: 44), one whose own clock flickers more than
# SOFT_FLICK (PenroseMorph: 1.3), one with a single step over SOFT_PEAK of its
# change.  Judged on the mid-transition frames of all 110 (d = 0.4): the
# preset-only tags in Komplett.xml, `wipe` (a geometric front sweeping
# across: blinds, doors, iris, clock, page) and `blocky` (tiles, pixels,
# stripes, shards, glitch).  Cinematic keeps the wipes -- the iris and the
# wipe are film's own -- and drops the blocks.
SOFT_GENRES = {"Ambient": {"wipe", "blocky"}, "SpaceAmbient": {"wipe", "blocky"}, "Downtempo": {"wipe", "blocky"},
               "Cinematic": {"blocky"}, "Kaleidoscopes": {"wipe", "blocky"}}
# 10.11.2026: the measurement's outgoing scene is a real still photo now (Engine/ProfileStill.frag; until then
# Blit.frag gave one flat colour, so nothing a transition does to the old picture was seen).  The clock-driven
# change is measured on the whole frame since, about 1.27 times the old numbers: SOFT_FLICK 1.0 -> 1.25, which keeps
# the same transitions out (PenroseMorph 1.30, Tesseract4DRotation 1.49, HyperspaceStreak 1.34) and adds PoincareSpin
# (2.12; it spins the OLD picture, which the flat colour hid).  The other three limits stand.
SOFT_CORE, SOFT_FLASH, SOFT_FLICK, SOFT_PEAK = 0.45, 30.0, 1.25, 0.10
PROFILE_FILE = "Tools/transition_profile.tsv"

def load_profile():
    """The measured transition profile: {name: {core, peak, flick, flash}}."""
    prof = {}
    for line in open(PROFILE_FILE, encoding="utf-8"):
        p = line.rstrip("\n").split("\t")
        if line.startswith("#") or p[0] == "name" or len(p) < 6:
            continue
        prof[p[0]] = {"core": float(p[2]), "peak": float(p[3]), "flick": float(p[4]), "flash": float(p[5])}
    return prof

PROFILE = load_profile()
_unmeasured = sorted(b[1] for b in trans if b[1] not in PROFILE)
if _unmeasured:
    sys.exit("make_genre_configs: %s not in %s -- measure it (PresetEditor --transprofile)"
             % (", ".join(_unmeasured), PROFILE_FILE))

# ---- Geometric transitions in the driving genres (23.10.2026) ----------------
# `wipe` and `blocky` are preset-only tags (see above): they keep a transition OUT of the calm genres, but no mood rule
# took them IN anywhere else, so a transition with only these tags (the doors, shutters, tile flips, page turns, 29 of
# 210) ran in Allround alone.  The geometric fronts and blocks are the driving genres' own transitions (Club,
# Electronic, Psytrance); Cinematic keeps the wipes ("the iris and the wipe are film's own"), still subject to the
# measured softness.  A transition tagged calm and blocky or wipe is taken as well: its slowness is a speed, not a
# reason to keep it out of the genres that like hard geometry.
GEOMETRIC_GENRES = {"Club": {"wipe", "blocky"}, "Electronic": {"wipe", "blocky"}, "Psytrance": {"wipe", "blocky"},
                    "Cinematic": {"wipe"}}

# ---- Transitions that are a discontinuity by design (04.12.2026) --------------
# Datamosh shifts stripes of the picture sideways, other stripes every frame; GlitchPixelSort covers bands with
# grain that change from frame to frame.  Their effect IS the jump (71 and 9 jumps in 100 s on the transitions bench
# with the event piece), and "nowhere unsteady, nowhere flickering" holds for every preset (user, 03.12.2026; taken
# out with the user's consent on 04.12.2026).  They stay in Komplett.xml, the master, with their shaders -- a
# hand-made preset may list them -- and go into no generated show.
NOT_IN_SHOWS = {"Datamosh", "GlitchPixelSort"}

def geometric_ok(genre, b):
    """Whether a transition is let into a genre by its geometric tag alone."""
    return bool(b[2] & GEOMETRIC_GENRES.get(genre, set()))

def soft_enough(genre, b):
    """Whether a transition may run in a genre: always outside SOFT_GENRES, else by the tags and the profile."""
    tags = SOFT_GENRES.get(genre)
    if tags is None or b[1] in ALWAYS:
        return True
    m = PROFILE[b[1]]
    return (not (b[2] & tags) and m["core"] >= SOFT_CORE and m["flash"] <= SOFT_FLASH and m["flick"] <= SOFT_FLICK
            and m["peak"] <= SOFT_PEAK)

# ---- Scene choice by rated fit (29.09.2026) -------------------------------
# The mood rules alone left Club with 372 scenes, Psychedelic with 331 and
# SpaceAmbient with 114 -- and "every preset at least 400 different scenes"
# was the brief. Tools/preset_fit.tsv holds a hand rating of every scene
# (contact sheet of the three catalogue frames + header + measured luma,
# saturation, motion): fit 0..10 per genre preset and a genre-free
# "interest" 0..10 (how spectacular and filmic it is -- slow staged
# object scenes and near-black frames rate low).
#
# Per genre: rank = fit + INTEREST_WEIGHT * (interest - 5) (+ a second
# genre for SpaceAmbient, whose fillers should at least be ambient). Every
# scene ranked >= RANK_TAKE goes in; the rest by rank until MIN_SCENES
# DISTINCT scenes are reached, skipping dull ones (interest <= DULL) as long
# as anything else is left -- a near-black scene with a good fit on paper
# is still a near-black scene. The counts below are distinct shaders, not
# entries: a mesh family registers one entry per model (ShipFlyby 29), so
# at most MAX_VARIANTS of its entries are carried, spread over its models,
# or one family would crowd out everything else.
#
# A scene missing from the table (added after the rating) falls back to
# the mood rule of its genre until someone rates it.
FIT_FILE = "Tools/preset_fit.tsv"
FIT_COLUMN = {"Ambient": "ambient", "SpaceAmbient": "space", "Club": "club",
              "Noir": "noir", "Psychedelic": "psychedelic", "Electronic": "electronic",
              "Psytrance": "psytrance", "Cinematic": "cinematic", "Downtempo": "downtempo",
              "Kaleidoscopes": "kaleidoscopes"}
# A preset whose scenes are named one by one: a scene without a number in its column is not in it, whatever its moods say, it is
# not filled up to MIN_SCENES, and no other scene finds its home there.
CHOSEN_ONLY = {"Kaleidoscopes"}
# The overlays of a preset, where the mood rule is not asked: over an exact star every overlay that moves or cuts the picture is one too
# many, so the kaleidoscopes run plain.
OVERLAYS = {"Kaleidoscopes": {"FxPlain"}}
# How often the overlay with the mirrors comes (its probability; the master's is a middle value): often where ships and full
# pictures meet driving or dreaming music, hardly where the photo has to stay what it is.
MIRROR_OVERLAY = {"Psychedelic": 0.035, "SpaceAmbient": 0.03, "Psytrance": 0.03, "Club": 0.025, "Electronic": 0.02,
                  "Ambient": 0.015, "Downtempo": 0.02, "Cinematic": 0.006, "Noir": 0.006, "Allround": 0.02}
MIN_SCENES = 400
RANK_TAKE = 6.0
FIT_FLOOR = 3          # never fill with a scene rated below this, even short of MIN_SCENES
# A scene with an interest at or below DULL is in no genre preset (Allround keeps it).  2 until 10.11.2026, 3 since:
# with 2475 scenes a quarter were rated 4 or less and every genre showed them as often as its best (the plan walks
# through all scenes before one returns), Noir to 43 %.  The 185 scenes rated 3 are flat, murky or nearly empty
# in all three catalogue frames (looked at as contact sheets); setting DULL back to 2 brings them back.
DULL = 3
INTEREST_WEIGHT = 0.15
SECOND_FIT = {"SpaceAmbient": ("ambient", 0.4)}
# Colour grade per preset: a scene that is in the preset only as filler (its fit
# for the genre at or below the limit -- typically a colourful scene in Noir,
# which must reach MIN_SCENES) wears one of these looks there, rolled per
# activation and applied by Present.frag (EffectShader::setGradeModes).
GRADE = {"Noir": (5, "fade,grey,sepia")}
MAX_VARIANTS = 6

# ---- Space journeys (23.12.2026) ----------------------------------------------
# Three to five space scenes in a row with the same ship (Source/VoyagePlanner.h; the entries' attribute `voyage` names
# the stage and the ship).  Six variants of each scene, spread over the family, would hold a scene of one ship and the
# next of another: for the ships chosen here every entry of a genre's journey scenes is carried, the rest fills up to
# MAX_VARIANTS as before.  A ship qualifies when the genre holds a way out, a leap and a far place for it; those with
# the most scenes come first, turned by genre so that not every preset travels with the same eight.
VOYAGE_SHIPS = 8
VOYAGE_SHIPS_BY = {"SpaceAmbient": 18, "Cinematic": 12}
# How often a journey begins, in percent of the scene rolls (attribute `voyages`; absent: 5).
VOYAGES = {"SpaceAmbient": 12, "Cinematic": 8, "Ambient": 6}
# How many visits to a laboratory become a journey of one photo through three to five of them (Source/LabJourney.h,
# attribute `labJourneys`; absent: 0.25; with the rest between two journeys about one visit in five).
LAB_JOURNEYS = {"Psychedelic": 0.4}

def voyage_of(b):
    """The stages and ships of one scene entry: [(stage, ship)]."""
    m = re.search(r'voyage="([^"]*)"', b[4])
    return [(p.split(":")[0].split("@")[0], p.split(":")[1]) for p in m.group(1).split(",")] if m else []

def voyage_ships(genre, chosen):
    """The ships that travel in one genre, given its scenes."""
    has = {}
    for b in scenes:
        if b[1] in chosen:
            for stage, ship in voyage_of(b):
                has.setdefault(ship, []).append((stage, b[1]))
    any_ship = {s for s, _ in has.pop("*", [])}
    good = []
    for ship, legs in has.items():
        stages = {s for s, _ in legs}
        far = {f for s, f in legs if s == "far"}
        if ("depart" in stages | any_ship or "way" in stages | any_ship) and "far" in stages \
                and ("jump" in stages or len(far) > 1) and len({f for _, f in legs}) >= 3:
            good.append(("jump" not in stages, -len({f for _, f in legs}), ship))
    good = [g[2] for g in sorted(good)]
    n = VOYAGE_SHIPS_BY.get(genre, VOYAGE_SHIPS)
    turn = sum(map(ord, genre)) % max(len(good), 1) if len(good) > n else 0
    return set((good[turn:] + good[:turn])[:n])

# ---- The ships' stories (25.12.2026) ------------------------------------------
# In these presets a journey is a chapter: a ship's next one goes on where her last one ended (Source/VoyagePlanner.h).
# They hold the scenes for it -- a dock left and a dock reached, trouble, a drifting hull, a yard.  Their ordinary show
# is chosen as ever; the entries a story needs beyond it come on top with probability 0, which nothing rolls: those a
# story alone calls (Tools/ship_stories.py) and those that MAX_VARIANTS left out.  So every scene keeps its share and
# its time.  The other presets -- few ship scenes, single journeys -- have no such entry, and the attribute `story` is
# left out of theirs.  A ship qualifies when the preset can tell at least five of the seven chapters of her; those with
# the most come first, then those that travel in it anyway (their scenes are all there).  Noir takes more than travel
# there: no liner has a story in it, and of its eight only two pairs could ever meet.
STORIES = ("SpaceAmbient", "Cinematic", "Ambient", "Noir", "Allround")
STORY_SHIPS_BY = {**VOYAGE_SHIPS_BY, "Noir": 12}

# ---- The long route (26.12.2026) ------------------------------------------------
# Half an hour with one freighter, once in some hours (Source/VoyagePlanner.h, the entries' attribute `route`).  These
# presets hold her ten scenes and the scenes that show no ship; they carry every entry of the route.  The others -- the
# driving ones, whose scenes stay too short for a tale of that length -- have the scenes singly and no attribute.
LONG_ROUTE = ("SpaceAmbient", "Cinematic", "Ambient", "Noir", "Allround")

def on_route(b, genre):
    """Whether an entry belongs to the long route in this genre."""
    return genre in LONG_ROUTE and ' route="' in b[4]

def story_of(b):
    """What a scene entry is in a story: its attribute `story`, else its place in a journey."""
    return ship_stories.attribute(b[3], "story") or ship_stories.attribute(b[3], "voyage")

def tells(b, ships):
    """Whether an entry shows one of the ships in a story (a meeting: two of them)."""
    return any(set(ship.split("+")) <= ships for _, ship in ship_stories.parts(story_of(b)))

def story_ships(genre, chosen, travelling):
    """The ships that have a story in one genre, given its scenes and the ships that travel in it (voyage_ships())."""
    fleet = ship_stories.fleet_of((b[1], story_of(b)) for b in scenes + told if b[1] in chosen)
    good = sorted(fleet, key=lambda ship: (-len(fleet[ship]), ship not in travelling, ship))
    return set(good[:STORY_SHIPS_BY.get(genre, VOYAGE_SHIPS)])

def uncast(b):
    """An entry that nothing rolls: the same scene with probability 0, for the stories alone."""
    zero = lambda text: re.sub(r'probability="[^"]*"', 'probability="0"', text, count=1)
    return b[:3] + (zero(b[3]), zero(b[4]))

def as_told(b, genre):
    """An entry's text for one genre: with stories the attribute `story` takes the place of `voyage`; without it goes."""
    blk = b[3] if genre in LONG_ROUTE else re.sub(r' route="[^"]*"', "", b[3], count=1)
    if not ship_stories.attribute(blk, "story"):
        return blk
    if genre not in STORIES:
        return re.sub(r' story="[^"]*"', "", blk, count=1)
    return re.sub(r' story="', ' voyage="', re.sub(r' voyage="[^"]*"', "", blk, count=1), count=1)

# ---- Screen time by show value (16.10.2026) ---------------------------------
# With the no-repeat memory the probability roll and the taste hardly change how
# often a scene comes (simulated: p >= 0.7 against p <= 0.25 3.2:1 without the
# memory, 1.6:1 with it), so a rating has to act on how LONG a scene stays --
# the one lever that turns it into screen time without bringing scenes back
# sooner.  Each scene of a genre preset gets its solo time from its show value
# v = interest + SOLO_FIT * (fit - 7): the mean doubles every SOLO_DOUBLING
# points, scaled per preset so that the mean over its entries stays the old
# default's 55 s (20..90 s) -- the same number of changes an hour; the range is
# SOLO_SPREAD around that mean.  The labs keep LAB_STAY, an entry with its own
# minTimeSolo keeps it; the scheduler stretches the stay by the learned taste.
SOLO_GENRES = set(FIT_COLUMN) | {"Allround"}
SOLO_MEAN = 55.0
# Per preset where the mean differs: Cinematic lets a scene breathe like a shot in a film.
SOLO_MEAN_BY = {"Cinematic": 80.0, "Kaleidoscopes": 75.0}
# The least mean stay where every scene was picked by hand: each of them gets the time to turn.
SOLO_LEAST = {"Kaleidoscopes": 40.0}
SOLO_DOUBLING = 1.6
SOLO_FIT = 0.5
SOLO_SPREAD = (0.55, 1.45)
SOLO_LIMITS = (14.0, 160.0)

fit = {}
if os.path.exists(FIT_FILE):
    lines = open(FIT_FILE, encoding="utf-8").read().splitlines()
    head = lines[0].split("\t")
    for ln in lines[1:]:
        if ln.strip():
            v = ln.split("\t")
            fit[v[0]] = {head[i]: int(v[i]) for i in range(1, min(len(head), len(v))) if v[i].strip()}

# What the viewer told the app (Tools/apply_taste.py writes the file from kaleidoscope_settings.ini): steps on one
# genre's fit, or on the interest for a taste learnt in Allround; "ban" takes the scene out of that genre.
TASTE_FILE = "Tools/user_taste.tsv"
if os.path.exists(TASTE_FILE):
    for ln in open(TASTE_FILE, encoding="utf-8").read().splitlines()[1:]:
        v = ln.split("	")
        if len(v) < 3 or v[0] not in fit or v[1] not in fit[v[0]]:
            continue
        if v[2] == "ban":
            fit[v[0]][v[1]] = 1 if v[1] == "interest" else 0
        else:
            fit[v[0]][v[1]] = max(0, min(10, fit[v[0]][v[1]] + int(v[2])))

# Near-duplicates (20.11.2026, plan B5; the user's decision: they may leave the genre presets and stay in Allround).
# Tools/scene_redundant.tsv holds the groups of scenes that show the same picture -- found by
# Tools/scene_similarity.py (dup_group in Tools/scene_neighbours.tsv) and confirmed on contact sheets; a distance alone
# is a suspect, not a verdict.  In each genre preset the two best of a group stay (interest, then the genre's fit),
# the others go to Allround only.  A pair therefore never loses a member; only groups of three or more do.
REDUNDANT_FILE = "Tools/scene_redundant.tsv"
REDUNDANT_KEEP = 2
REDUNDANT = {}
if os.path.exists(REDUNDANT_FILE):
    for ln in open(REDUNDANT_FILE, encoding="utf-8").read().splitlines()[1:]:
        v = ln.split("\t")
        if len(v) >= 2 and v[0] and not v[0].startswith("#"):
            REDUNDANT.setdefault(v[1], set()).add(v[0])

# Scenes that run in a few presets only (25.12.2026): Tools/scene_limits.tsv holds a row per such scene, its name and the
# presets it may run in, comma-separated (written by Tools/remove_scenes.py --limit; no file, no limits).  Every other
# generated preset leaves the scene out whatever its ratings and moods say -- Allround as well, if it is not named --
# and the scene's home (below) is chosen among the presets it may run in.
LIMIT_FILE = "Tools/scene_limits.tsv"
LIMITS = {}
if os.path.exists(LIMIT_FILE):
    for ln in open(LIMIT_FILE, encoding="utf-8").read().splitlines()[1:]:
        v = ln.split("\t")
        if len(v) >= 2 and v[0] and not v[0].startswith("#"):
            LIMITS[v[0]] = {g.strip() for g in v[1].split(",")}

def may_run(genre, s):
    """Whether scene s may run in a preset at all (Tools/scene_limits.tsv)."""
    return s not in LIMITS or genre in LIMITS[s]

# Every scene has a home (22.10.2026): taking the best of each genre up to MIN_SCENES left 536 of 1815 scenes in no
# genre preset at all -- scenes rated middling everywhere, shown only by Allround.  A scene that is not dull now also
# goes into the genre it fits best, if it fits it at least HOME_MIN; where several genres tie, into the (at most
# HOME_MAX) where it stands out most from that genre's mean.  Its solo time stays short (see solo_times()), so a home
# scene comes as often as any but stays briefly.
HOME_MIN = 4
HOME_MAX = 2

def home_genres():
    cols = {g: c for g, c in FIT_COLUMN.items() if g not in CHOSEN_ONLY}
    means = {}
    for g, c in cols.items():
        vals = [fit[s][c] for s in fit if c in fit[s]]
        means[g] = sum(vals) / max(len(vals), 1)
    homes = {}
    for s, f in fit.items():
        if f.get("interest", 0) <= DULL:
            continue
        rated = {g: f[c] for g, c in cols.items() if c in f and may_run(g, s)}
        if not rated:
            continue
        top = max(rated.values())
        if top < HOME_MIN:
            continue
        tied = sorted((g for g, v in rated.items() if v == top), key=lambda g: means[g] - top)
        homes[s] = set(tied[:HOME_MAX])
    return homes

HOMES = home_genres()

def select_by_fit(genre, rule, drop=frozenset()):
    col = FIT_COLUMN[genre]
    drop = drop | {s for s in LIMITS if not may_run(genre, s)}
    shaders = []
    for b in scenes:
        if b[1] not in shaders and b[1] not in drop:
            shaders.append(b[1])
    rated = [s for s in shaders if s in fit and col in fit[s]]
    second = SECOND_FIT.get(genre)
    if genre in CHOSEN_ONLY:
        return [b for b in scenes if b[1] in rated and fit[b[1]][col] > 0]
    def rank(s):
        r = fit[s][col] + INTEREST_WEIGHT * (fit[s]["interest"] - 5)
        if second:
            r += second[1] * (fit[s][second[0]] - 5)
        return r
    chosen = {s for s in rated if rank(s) >= RANK_TAKE and fit[s][col] >= FIT_FLOOR
              and fit[s]["interest"] > DULL}
    chosen |= {s for s in rated if genre in HOMES.get(s, ())}
    for dull_ok in (False, True):
        for s in sorted(rated, key=rank, reverse=True):
            if len(chosen) >= MIN_SCENES:
                break
            if fit[s][col] >= FIT_FLOOR and (dull_ok or fit[s]["interest"] > DULL):
                chosen.add(s)
    # Unrated scenes (or unrated in this genre's column): the old mood rule decides.
    chosen |= {b[1] for b in scenes if (b[1] not in fit or col not in fit[b[1]]) and rule(b[2], b[4])
               and b[1] not in drop}
    sel = []
    fleet = voyage_ships(genre, chosen)
    tellers = story_ships(genre, chosen, fleet) if genre in STORIES else set()
    for s in shaders:
        if s not in chosen:
            continue
        entries = [b for b in scenes if b[1] == s]
        if len(entries) > MAX_VARIANTS:
            sail = [b for b in entries if any(ship in fleet for _, ship in voyage_of(b)) or on_route(b, genre)]
            rest = [b for b in entries if b not in sail]
            n, k = len(rest), max(MAX_VARIANTS - len(sail), 0)
            keep = sail + ([rest[round(i * (n - 1) / max(k - 1, 1))] for i in range(min(k, n))] if n else [])
            entries = [b for b in entries if b in keep]
        sel.extend(entries)
        if tellers:
            sel.extend(uncast(b) for b in scenes if b[1] == s and b not in entries and tells(b, tellers))
            sel.extend(b for b in told if b[1] == s and tells(b, tellers))
    return sel

def select_without_duplicates(genre, rule):
    """select_by_fit() with the near-duplicate rule (REDUNDANT): of each group, the REDUNDANT_KEEP best members that
    are in the selection stay -- by interest, then this genre's fit, then name -- the others are dropped and the
    selection is made again without them (the fill to MIN_SCENES may then take other scenes).  Returns the selection
    and {dropped scene: the group members kept}."""
    col = FIT_COLUMN[genre]
    drop, why = set(), {}
    for _ in range(5):
        sel = select_by_fit(genre, rule, frozenset(drop))
        names = {b[1] for b in sel}
        more = False
        for group in REDUNDANT.values():
            inside = sorted(group & names, key=lambda s: (-fit.get(s, {}).get("interest", 0),
                                                          -fit.get(s, {}).get(col, 0), s))
            for s in inside[REDUNDANT_KEEP:]:
                drop.add(s)
                why[s] = inside[:REDUNDANT_KEEP]
                more = True
        if not more:
            return sel, why
    sys.exit("make_genre_configs: the near-duplicate rule did not settle in %s" % genre)


def solo_times(genre, sel):
    """Solo time (min, max) in seconds per scene name for one genre preset (SOLO_GENRES; see above)."""
    col = FIT_COLUMN.get(genre)
    own = [b for b in sel if b[0] == "TextureShader" and b[1] not in CHAIN_LABS and "minTimeSolo=" not in b[4]
           and 'probability="0"' not in b[4]]
    if not own:
        return {}
    def value(s):
        if s not in fit or (col and col not in fit[s]):
            return None
        return fit[s]["interest"] + (SOLO_FIT * (fit[s][col] - 7) if col else 0.0)
    known = sorted(v for v in (value(b[1]) for b in own) if v is not None)
    middle = known[len(known) // 2] if known else 6.5
    raw = [2.0 ** (((value(b[1]) if value(b[1]) is not None else middle) - 6.5) / SOLO_DOUBLING) for b in own]
    target = SOLO_MEAN_BY.get(genre, SOLO_MEAN)
    k = target
    for _ in range(6):  # the limits pull the mean; a few rounds bring it back to the target
        means = [min(max(k * r, SOLO_LEAST.get(genre, SOLO_LIMITS[0])), SOLO_LIMITS[1]) for r in raw]
        k *= target / (sum(means) / len(means))
    return {b[1]: (round(SOLO_SPREAD[0] * m), round(SOLO_SPREAD[1] * m)) for b, m in zip(own, means)}

for entry in GENRES:
    name, rule, hidden = entry[0], entry[1], entry[2]
    fxRule = entry[3] if len(entry) > 3 else rule
    if name in FIT_COLUMN and fit:
        sel_s, redundant = select_without_duplicates(name, rule)
        for s in sorted(redundant):
            print("%-12s %s only in Allround (near-duplicate of %s)" % (name, s, " and ".join(redundant[s])))
    else:
        sel_s = [b for b in scenes if rule(b[2], b[4]) and may_run(name, b[1])]
    # The genre's lab variants take the place of the plain lab entries.
    labs = [lab_flavour(name, *v) for v in LAB_FLAVOURS.get(name, [])]
    if labs:
        sel_s = [b for b in sel_s if b[1] not in CHAIN_LABS] + labs
    if name in STORIES and not (name in FIT_COLUMN and fit):    # select_by_fit() has added them already
        here = {b[1] for b in sel_s}
        sel_s += [b for b in told if b[1] in here]
    sel_f = [b for b in fx    if fxRule(b[2], b[4]) or b[1] in ALWAYS or b[1] == "FxKaleidoscope"]
    if name in OVERLAYS:
        sel_f = [b for b in fx if b[1] in OVERLAYS[name]]
    sel_t = [b for b in trans if (fxRule(b[2], b[4]) or b[1] in ALWAYS or b[2] & EVERYWHERE or geometric_ok(name, b))
             and soft_enough(name, b)
             and b[1] not in NOT_IN_SHOWS]
    hid = ' hidden="true"' if hidden else ""
    tim = ""
    if name in TIMING:
        a, bb, c, d = TIMING[name]
        tim = (' timeTextureSoloMin="%d" timeTextureSoloMax="%d"'
               ' timeTextureInterpolationMin="%d" timeTextureInterpolationMax="%d"'
               % (a, bb, c, d))
    if name in SCENE_FADE_MIN:
        tim += ' timeSceneFadeMin="%d"' % SCENE_FADE_MIN[name]
    if name in LAB_SHARE:
        tim += ' labShare="%.2f"' % LAB_SHARE[name]
    if name in VOYAGES:
        tim += ' voyages="%d"' % VOYAGES[name]
    if name in LAB_JOURNEYS:
        tim += ' labJourneys="%.2f"' % LAB_JOURNEYS[name]
    if name in BUILD_UP_NEW:
        tim += ' buildUp="new"'
    if name in MODULATION:
        tim += ' modAmount="%.2f" modRate="%.2f"' % MODULATION[name]
    if name in EVENT_LIGHT:
        tim += ' drumLight="%.2f" dropFlash="%.2f" stopDim="%.2f"' % EVENT_LIGHT[name]
    out = ['<?xml version="1.0" encoding="utf-8" ?>',
           '<configuration ImageDirectory="%s" ConfigurationName="%s"%s%s >'
           % (IMAGE_DIR, name, hid, tim),
           "",
           "  <!-- GENERATED by Tools/make_genre_configs.py from Komplett.xml -->",
           "  <!-- %d scenes + %d FX overlays + %d transitions, filtered by mood tags -->"
           % (len(sel_s), len(sel_f), len(sel_t)),
           ""]
    if labs:
        out[-1:-1] = ["  <!-- %d walking chain lab variants (LAB_FLAVOURS), %d %% of the screen time (labShare) -->"
                      % (len(labs), round(100 * LAB_SHARE.get(name, 0)))]
    graded = 0
    solo = solo_times(name, sel_s) if name in SOLO_GENRES else {}
    for b in sel_s + sel_f + sel_t:
        blk = as_told(b, name).rstrip("\n")
        if (name in GRADE and b[0] == "TextureShader" and b[1] in fit and 'grade="' not in b[4]
                and fit[b[1]][FIT_COLUMN[name]] <= GRADE[name][0]):
            blk = blk.replace("<TextureShader ", '<TextureShader grade="%s" ' % GRADE[name][1], 1)
            graded += 1
        # The show value goes along (interest="..."): the scheduler's spectacle reserve rolls a drop's target
        # from the scenes of interest >= 8 (SceneScheduler::pickSpectacle).
        if b[0] == "TextureShader" and b[1] in fit and 'interest="' not in b[4]:
            blk = blk.replace("<TextureShader ", '<TextureShader interest="%d" ' % fit[b[1]]["interest"], 1)
        if b[0] == "TextureShader" and b[1] in solo and "minTimeSolo=" not in b[4]:
            blk = blk.replace("<TextureShader ", '<TextureShader minTimeSolo="%d" maxTimeSolo="%d" ' % solo[b[1]], 1)
        if b[1] == "FxKaleidoscope" and name in MIRROR_OVERLAY:
            blk = re.sub(r'probability="[^"]*"', 'probability="%.3g"' % MIRROR_OVERLAY[name], blk, count=1)
        out.append(blk)
    if graded:
        print("%-12s %3d scenes wear a colour grade (%s)" % (name, graded, GRADE[name][1]))
    out.append("")
    out.append("</configuration>")
    out.append("")
    path = "Presets/%s.xml" % name
    open(path, "w", encoding="utf-8", newline="\n").write("\n".join(out))
    print("%-12s %3d scenes  %2d fx  %2d trans%s -> %s"
          % (name, len(sel_s), len(sel_f), len(sel_t),
             "  (%d lab variants, %d %% labs)" % (len(labs), round(100 * LAB_SHARE[name])) if labs else "", path))
