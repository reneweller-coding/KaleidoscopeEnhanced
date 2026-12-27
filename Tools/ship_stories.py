# -*- coding: utf-8 -*-
r"""ship_stories.py -- the scenes of the ships' stories, written into Presets/Komplett.xml.

A story (Source/VoyagePlanner.h, docs/engine-internals.md) goes on over a whole evening: one ship's voyages are its
chapters -- departure, passage, abroad, trouble, repair, homeward, arrival -- and hours lie between two of them.  The
ships that have one are those with a leap of their own (JumpArrival); trouble is an accident, never a fight.

Two things say what a scene is in a story:

  story="stage:Ship[,stage:Ship...]"  beside an entry's voyage="...".  A voyage that stands alone begins with a ship at
        a dock whichever way she goes; in a story the approach is the arrival.  Where the two differ, or where a scene
        has a part in stories only, the entry carries this attribute (ROLES).  Stages: depart, way, jump, far, trouble,
        adrift, repair, arrive, and meet:A+B for a scene that shows two ships; * for a scene that shows none of them.
  probability="0"  An entry a story alone calls: the same scene with one more ship (casts()).  Nothing rolls it, so the
        ordinary show keeps its share of every scene.

Tools/make_genre_configs.py puts story= in the place of voyage= in the presets that tell stories and leaves both kinds
out of the others.  This tool only writes Komplett.xml; what is there already is written again, so it can run at any
time (after a merge: take either side, run it, then make_genre_configs.py).

    python Tools/ship_stories.py            write story= and the story-only entries
    python Tools/ship_stories.py --check    write nothing; exit code 1 when Komplett.xml says something else
    python Tools/ship_stories.py --count    how many ships and entries each stage has, in Komplett.xml and per preset
    python Tools/ship_stories.py --panes    look for the window that stays lit when a ship drifts (PANES; reads Models/)
"""
import collections
import io
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MASTER = os.path.join(ROOT, "Presets", "Komplett.xml")
STAGES = ("depart", "way", "jump", "far", "trouble", "adrift", "repair", "arrive", "meet")
# The chapters as VoyagePlanner.h tells them, stated a second time: make_genre_configs.py asks which ships a preset can
# tell of, check_schedule.py holds a plan against them.  Per chapter its name, the stage of its turning point (where a
# drop goes), and its five places in order: the stage, whom the scene shows (the ship, nobody "*", either "?") and the
# rank (0: the chapter needs it; else they are filled in this order until it has its three to five scenes).
CHAPTERS = (
    ("departure", "way", (("depart", "*", 1), ("depart", "", 0), ("way", "", 0), ("way", "?", 2), ("way", "", 3))),
    ("passage", "jump", (("way", "", 0), ("way", "?", 1), ("way", "", 3), ("jump", "", 0), ("far", "", 2))),
    ("abroad", "far", (("way", "*", 2), ("far", "", 0), ("far", "", 0), ("far", "?", 1), ("far", "?", 3))),
    ("trouble", "trouble", (("way", "", 1), ("trouble", "", 0), ("trouble", "", 3), ("adrift", "*", 2),
                            ("adrift", "", 0))),
    ("repair", "repair", (("repair", "", 0), ("repair", "*", 1), ("repair", "", 2), ("repair", "*", 4), ("way", "", 3))),
    ("homeward", "jump", (("far", "", 3), ("way", "", 0), ("way", "?", 1), ("jump", "", 0), ("way", "", 2))),
    ("arrival", "arrive", (("way", "", 1), ("way", "?", 3), ("arrive", "", 0), ("arrive", "*", 2), ("arrive", "*", 4))),
)
FLEET, MIN_TOLD, MAX_RUNNING, BETWEEN, MEET_REST = 4, 5, 5, 2, 4   # VoyagePlanner's constants of the same names
BEGIN = "  <!-- The ships' stories: scenes that a story alone calls (written by Tools/ship_stories.py; begin) -->\n"
END = "  <!-- (Tools/ship_stories.py; end) -->\n"
HERE = "\0"                                                     # stands for all of it while the file is rebuilt
ENTRY = re.compile(r"[ \t]*<TextureShader\b[^>]*>.*?</TextureShader>[ \t]*\n", re.S)

# What an ordinary entry is in a story.  {ship}: the ship of its voyage, else its model that has a story (none: the
# entry has no part); {liner}: the ship whose lounge it is.
ROLES = {
    "ShipDocking": "arrive:{ship}",             # she comes alongside
    "NavigationLight": "depart:{ship},way:{ship},arrive:{ship}",
    "StarshipPlanetaryOrbit": "depart:{ship},far:{ship},arrive:{ship}",
    "StormPassage": "far:{ship},trouble:{ship}",
    "OrbitalDebrisField": "trouble:{ship}",
    "Hologram": "repair:{ship}",                # her plans on the yard's table
    "ObservationLounge": "way:{ship},meet:{liner}+{ship}",   # but see ALONG_THE_GLASS
    # Scenes that show none of the ships.
    "BrakingBurn": "arrive:{ship}",             # stern first, down from the voyage's speed
    "FirstLight": "depart:{ship},arrive:{ship}",
    "RimPassing": "depart:{ship},arrive:{ship}",
    "HoldingPattern": "depart:*,arrive:*",
    "StackYard": "depart:*,arrive:*",
    "NebulaShipyard": "depart:*,repair:*",
    "SpaceWalk": "depart:*,repair:*",
    "EngineHeart": "way:*,repair:*",
    "UnderDeck": "repair:*",
    "ColdHold": "way:*,adrift:*",
    "RunningDark": "adrift:*",
    "SealedSection": "adrift:*",
    "BrokenWheel": "adrift:*",
    "DerelictMothership": "adrift:*",
    "StationDock": "depart:*,arrive:*",
    "SpaceStationPromenade": "depart:*,arrive:*",
    "DocksideBar": "depart:*,arrive:*",
    "OrbitalFair": "depart:*,arrive:*",
    "RainPort": "depart:*,arrive:*",
    "CloudHarbour": "depart:*,arrive:*",
    "LanternFestival": "arrive:*",
    "CraterTown": "arrive:*",
    "CylinderWorld": "arrive:*",
}
# A wreck that is one of the ships with a story would be her end.
NOT_WITH_A_STORY = {"DerelictMothership"}
# From this one of the lounge's three camera places (viewP) one sees the room and the planet, never the ship that
# passes: such an entry belongs to the liner alone, and no meeting is told there.
ALONG_THE_GLASS = 1.0

# Knobs only some entries of a scene need: a program is shared by all of them and keeps its uniforms, so every entry
# must name them.  The value is that of an entry that says nothing else.
KNOBS = {
    "ShipDocking": (("leaveP", "0"),),
    "DeadDrift": (("paneXP", "0.0050"), ("paneYP", "0.0672"), ("paneZP", "0.2024")),
}

# The ports of the ships no ordinary entry shows at a dock: station, share of its size, spin, hue of the sky.
HOMES = {
    "HaulerTamsinGray": ("StationHalfwayRim", "0.27", "0.7", "3.8"),
    "TankerBlueLedger": ("RefineryDunmore", "0.28", "0.4", "0.9"),
    "OreCarrierBlackSeam": ("DepotStillwater", "0.30", "0.4", "5.2"),
    "CarrierMeridian": ("CapitalMarisol", "0.28", "0.6", "2.7"),
    "LinerCasselmoor": ("StationFirstLanding", "0.25", "0.7", "4.4"),
}
YARDS = ("ShipyardNumberFour", "ShipyardCorrinsBerth")
# The long arms of these two turn across the way out.  Where a ship casts off the station has this size (sizeP), and she
# is as large as ever: ten of ShipDocking's units stay between them.
ARMS = {"RefineryDunmore": 0.8, "RefineryCinderRow": 0.8}

# Whose lounge looks out on whom: a liner's guests see the other ship.
LOUNGES = {
    "LinerEveningTide": ("MerchanterSaintElian", "SurveyQuietReach", "HaulerOxbowNine", "MerchanterLanternOfVire",
                         "CarrierVantage", "TankerBlueLedger", "SurveyAsterMayne", "LinerQueenOfHalloran"),
    "LinerCasselmoor": ("MerchanterAdeleMarrow", "MerchanterQuillanRoss", "MerchanterLongPatience",
                        "HaulerTamsinGray", "HaulerNorthwardLine", "SurveyFartherShore", "CarrierMeridian",
                        "OreCarrierBlackSeam"),
}
# Who follows whose lights through the storm: the large one goes before, and every small one knows two of them.
LEADERS = ("CarrierVantage", "LinerQueenOfHalloran", "HaulerOxbowNine", "OreCarrierBlackSeam", "LinerEveningTide",
           "HaulerNorthwardLine", "CarrierMeridian", "TankerBlueLedger", "LinerCasselmoor")
FOLLOWERS = ("SurveyQuietReach", "MerchanterSaintElian", "SurveyAsterMayne", "MerchanterQuillanRoss",
             "HaulerTamsinGray", "MerchanterLanternOfVire", "MerchanterAdeleMarrow", "SurveyFartherShore",
             "MerchanterLongPatience")

# Where the one light is on when a ship drifts, in her model's own units (--panes finds it).
PANES = {
    "MerchanterSaintElian": (-0.0181, 0.0789, 0.2186),
    "HaulerTamsinGray": (-0.0694, 0.1245, 0.3768),
    "SurveyQuietReach": (-0.0303, 0.1244, -0.0267),
    "CarrierVantage": (-0.1046, 0.0805, -0.1233),
    "LinerQueenOfHalloran": (-0.1736, 0.1269, 0.2910),
    "TankerBlueLedger": (0.0192, 0.1101, 0.3592),
    "LinerEveningTide": (-0.1160, 0.1621, 0.2925),
    "MerchanterAdeleMarrow": (-0.1176, 0.0303, 0.3290),
    "HaulerOxbowNine": (0.0912, 0.0440, 0.3793),
    "SurveyAsterMayne": (-0.0405, 0.1217, -0.0269),
    "MerchanterQuillanRoss": (0.0635, 0.0393, 0.3284),
    "HaulerNorthwardLine": (-0.0436, 0.1414, 0.3781),
    "SurveyFartherShore": (0.0887, 0.0169, -0.0221),
    "OreCarrierBlackSeam": (-0.0403, 0.0705, 0.3542),
    "CarrierMeridian": (0.1049, 0.0807, -0.1385),
    "MerchanterLongPatience": (0.0640, 0.1237, 0.3307),
    "MerchanterLanternOfVire": (-0.0413, 0.0533, 0.3287),
    "LinerCasselmoor": (0.0416, 0.1977, 0.2903),
}


def read():
    """The text of Komplett.xml."""
    return io.open(MASTER, encoding="utf-8", newline="").read()


def name_of(entry):
    """The scene an entry shows: its shader's file name without the ending."""
    return re.search(r'file="[^"]*?(\w+)\.frag"', entry).group(1)


def attribute(entry, name):
    """An attribute of an entry's opening tag; empty when it has none."""
    m = re.search(r'\s%s="([^"]*)"' % name, entry[:entry.index(">")])
    return m.group(1) if m else ""


def model(entry, which="model"):
    """The name of an entry's model (model= or model2=); empty when it has none."""
    return re.sub(r"\.glb$", "", re.split(r"[\\/]", attribute(entry, which))[-1])


def parts(tag):
    """A tag's parts: [(stage, ship)]; for a meeting the ship is "A+B"."""
    return [(p.split(":")[0].split("@")[0].strip(), p.split(":")[1].strip()) for p in tag.split(",") if ":" in p]


def places_of(tags):
    """Which scenes show which ship where: {(stage, ship): {file}} from (file, tag) pairs; a meeting is no place."""
    has = collections.defaultdict(set)
    for file, tag in tags:
        for stage, ship in parts(tag):
            if stage != "meet":
                has[stage, ship].add(file)
    return has


def can_tell(has, ship, chapter):
    """Whether a preset's scenes (places_of()) make a chapter of a ship: three to five files, none twice, those it needs
    among them, at most one without the ship (of five: two)."""
    places = CHAPTERS[chapter][2]

    def fill(i, used, strangers):
        """Fills the places from the i-th on; the files used and the scenes without the ship so far."""
        if i == len(places):
            return len(used) >= 3 and strangers <= (2 if len(used) == 5 else 1)
        stage, who, rank = places[i]
        for name in ((ship,) if not who else ("*",) if who == "*" else (ship, "*")):
            for f in has.get((stage, name), ()):
                if f not in used and fill(i + 1, used | {f}, strangers + (name == "*")):
                    return True
        return rank > 0 and fill(i + 1, used, strangers)
    return fill(0, frozenset(), 0)


def told_by(has, ship):
    """The chapters (0..6) a preset can tell of a ship."""
    return [c for c in range(len(CHAPTERS)) if can_tell(has, ship, c)]


def fleet_of(tags):
    """The ships with a story in a preset, {ship: its chapters}, from (file, tag) pairs; empty when they are too few."""
    has = places_of(tags)
    fleet = {s: told_by(has, s) for s in {ship for _, ship in has} - {"*"}}
    fleet = {s: c for s, c in fleet.items() if len(c) >= MIN_TOLD}
    return fleet if len(fleet) >= FLEET else {}


def with_attribute(entry, name, value):
    """The entry with an attribute set (after voyage=, else after mood=), or taken out when the value is empty."""
    head, rest = entry[:entry.index(">")], entry[entry.index(">"):]
    head = re.sub(r'\s%s="[^"]*"' % name, "", head)
    if value:
        at = re.search(r'\s%s="[^"]*"' % ("voyage" if name != "voyage" and 'voyage="' in head else "mood"), head).end()
        head = head[:at] + ' %s="%s"' % (name, value) + head[at:]
    return head + rest


def with_model(entry, which, ship):
    """The entry with another model in the place of model= or model2=."""
    new, n = re.subn(r'(\s%s="[^"]*?)\w+(\.glb")' % which, lambda m: m.group(1) + ship + m.group(2), entry, count=1)
    if n != 1:
        sys.exit("ship_stories: %s has no %s" % (name_of(entry), which))
    return new


def value_of(entry, knob):
    """The value an entry holds a knob at (the lower end of its range)."""
    return float(re.search(r'<float name="%s" minValue="([^"]*)"' % knob, entry).group(1))


def with_knob(entry, knob, value):
    """The entry with a knob held at one value; a knob it does not have is added at its end."""
    line = '<float name="%s" minValue="%s" maxValue="%s"></float>' % (knob, value, value)
    new, n = re.subn(r'<float name="%s"[^>]*></float>' % knob, lambda m: line, entry)
    return new if n else entry.replace("  </TextureShader>", "    " + line + "\n  </TextureShader>")


def roomy(entry):
    """A dock with room for a ship to cast off: a station with long arms a little smaller, the ship as large (ARMS)."""
    size = ARMS.get(model(entry))
    if not size:
        return entry
    share = value_of(entry, "shipScaleP") * value_of(entry, "sizeP") / size
    return with_knob(with_knob(entry, "sizeP", "%.3g" % size), "shipScaleP", "%.3g" % share)


def role(entry, ships):
    """What an ordinary entry is in a story (ROLES); empty when it is there what its voyage says, or nothing."""
    name = name_of(entry)
    rule = ROLES.get(name, "")
    if name in NOT_WITH_A_STORY and {model(entry), model(entry, "model2")} & set(ships):
        return ""
    if name == "ObservationLounge" and value_of(entry, "viewP") == ALONG_THE_GLASS:
        rule = "way:{liner}"
    if "{" not in rule:
        return rule
    sails = [s for _, s in parts(attribute(entry, "voyage"))]
    seen = sails or [m for m in (model(entry), model(entry, "model2")) if m in ships]
    if not seen:
        return ""
    liner = re.sub("^Lounge", "Liner", model(entry))
    both = liner in ships and seen[0] in ships and liner != seen[0]
    out = [p.format(ship=seen[0], liner=liner) for p in rule.split(",") if "{liner}" not in p or both]
    tag = ",".join(out)
    return "" if tag == attribute(entry, "voyage") else tag


# Where a ship's crew ring sits, as the yard built it (parts.crew_ring; shares of her length): its middle along her, half its
# width, the height of its axis; 0 for one without a ring.  A story's entry is made from another ship's and would turn the ring
# where that one has hers.
RING_KNOBS = ("ringZP", "ringWP", "axisP")
RINGS = {
    "CarrierMeridian": ("0.2128", "0.0566", "0"),
    "CarrierVantage": ("0.2128", "0.0566", "0"),
    "HaulerNorthwardLine": ("0.3545", "0.0308", "0.0554"),
    "HaulerOxbowNine": ("0.3545", "0.0308", "0.0544"),
    "HaulerTamsinGray": ("0.3545", "0.0308", "0.0554"),
    "LinerEveningTide": ("0.213", "0.0896", "0"),
    "LinerQueenOfHalloran": ("0.213", "0.0896", "0"),
    "MerchanterAdeleMarrow": ("0.3042", "0.0309", "0"),
    "MerchanterLanternOfVire": ("0.3042", "0.0333", "-0.0666"),
    "MerchanterQuillanRoss": ("0.3042", "0.0333", "-0.058"),
    "MerchanterSaintElian": ("0.3042", "0.0356", "0"),
    "OreCarrierBlackSeam": ("0", "0", "0"),
    "SurveyFartherShore": ("-0.051", "0.0359", "-0.0109"),
    "SurveyQuietReach": ("-0.051", "0.0359", "0"),
    "TankerBlueLedger": ("0.3318", "0.0343", "0"),
}


def casts(ordinary, ships):
    """The entries a story alone calls, made from the ordinary ones so that every knob keeps a value that was looked
    at: the same scene, the ship another.  A scene that is gone from the master has none.  Returns their texts in order."""
    by = collections.defaultdict(list)
    for e in ordinary:
        by[name_of(e)].append(e)
    out = []

    def pattern(name, i):
        """The i-th ordinary entry of a scene, counted round and round; None when the master has none."""
        return by[name][i % len(by[name])] if by[name] else None

    def cast(entry, tag, one=None, two=None, knobs=()):
        """One entry: a pattern with its models and knobs changed."""
        if entry is None:
            return
        e = with_attribute(with_attribute(entry, "voyage", ""), "story", tag)
        e = re.sub(r'(\sprobability=")[^"]*"', r'\g<1>0"', e, count=1)
        for which, ship in (("model", one), ("model2", two)):
            e = with_model(e, which, ship) if ship else e
        if one and 'name="ringZP"' in e:
            for knob, value in zip(RING_KNOBS, RINGS[one]):
                e = with_knob(e, knob, value)
        for knob, value in knobs:
            e = with_knob(e, knob, value)
        out.append(e)

    def has(name, part, which=None):
        """The ships an ordinary entry of the scene shows (which: as that model)."""
        return {s for e in by[name] for s in ((model(e, which),) if which else
                                              [x for st, x in parts(role(e, ships) or attribute(e, "voyage"))
                                               if st == part])}
    docks = {model(e, "model2"): e for e in by["ShipDocking"]}
    plain = [e for e in by["ShipDocking"] if model(e) not in YARDS]
    yard = next((e for e in by["ShipDocking"] if model(e) in YARDS), None)
    for i, ship in enumerate(ships if plain else ()):           # the port she sails from and comes home to
        if ship in docks:
            home = docks[ship]
        else:
            station, size, spin, hue = HOMES[ship]
            home = with_model(plain[i % len(plain)], "model", station)
            for knob, value in (("shipScaleP", size), ("spinP", spin), ("tintP", hue)):
                home = with_knob(home, knob, value)
            home = roomy(home)
            cast(home, "arrive:" + ship, two=ship)
        cast(roomy(home), "depart:" + ship, two=ship, knobs=(("leaveP", "1"),))
    for i, ship in enumerate(ships):                            # a yard takes her in
        cast(yard, "repair:" + ship, one=YARDS[i % 2], two=ship, knobs=(("tintP", "%.2f" % (2.6 + 0.37 * i % 6.28)),))
    for i, ship in enumerate(s for s in ships if s not in has("NavigationLight", "depart")):
        cast(pattern("NavigationLight", 3 * i + 1), ROLES["NavigationLight"].format(ship=ship), two=ship)
    for i, ship in enumerate(s for s in ships if s not in has("StarshipPlanetaryOrbit", "depart")):
        cast(pattern("StarshipPlanetaryOrbit", i), "depart:%s,arrive:%s" % (ship, ship), one=ship)
    for i, ship in enumerate(s for s in ships if s not in has("StormPassage", "trouble")):
        cast(pattern("StormPassage", i), ROLES["StormPassage"].format(ship=ship), one=ship)
    for i, ship in enumerate(s for s in ships if s not in has("OrbitalDebrisField", "trouble")):
        cast(pattern("OrbitalDebrisField", i), "trouble:" + ship, two=ship)
    for i, ship in enumerate(s for s in ships if s in PANES):   # no power: one window has a light in it
        cast(pattern("DeadDrift", i), "adrift:" + ship, one=ship,
             knobs=[(k, "%.4f" % v) for (k, _), v in zip(KNOBS["DeadDrift"], PANES[ship])])
    for i, ship in enumerate(ships):                            # a station shut down for decades is better than none
        cast(pattern("MothballedStation", i), "repair:" + ship, two=ship)
    for liner, guests in LOUNGES.items():
        rooms = [e for e in by["ObservationLounge"] if model(e) == liner.replace("Liner", "Lounge")
                 and value_of(e, "viewP") != ALONG_THE_GLASS]
        for i, ship in enumerate(s for s in guests if rooms and s not in has("ObservationLounge", "way")):
            cast(rooms[i % len(rooms)], ROLES["ObservationLounge"].format(ship=ship, liner=liner), two=ship,
                 knobs=(("kindP", str(i % 3)),))                # one of the three planets outside
    for i, big in enumerate(LEADERS):
        for k, small in enumerate((FOLLOWERS[i], FOLLOWERS[(i + 1) % len(FOLLOWERS)])):
            cast(pattern("StormPassage", 2 * i + k + 3), "meet:%s+%s" % (big, small), one=big, two=small)
    return out


def rebuild(src):
    """Komplett.xml with the stories in it, whatever it held of them before; returns (text, ships).  The entries for the
    stories alone stay where they are in the file; the first time they come behind the last scene of the journeys (not at
    the end, where new scenes are added)."""
    if BEGIN in src:
        src = src[:src.index(BEGIN)] + HERE + src[src.index(END) + len(END):]
    else:
        last = [m.end() for m in ENTRY.finditer(src) if name_of(m.group(0)) in ROLES or attribute(m.group(0), "voyage")][-1]
        src = src[:last] + "\n" + HERE + src[last:]
    ordinary = ENTRY.findall(src)
    ships = [s for e in ordinary if name_of(e) == "JumpArrival" for _, s in parts(attribute(e, "voyage"))]
    lost = sorted(set(sum(LOUNGES.values(), ()) + LEADERS + FOLLOWERS + tuple(HOMES) + tuple(PANES)) - set(ships))
    if lost:
        sys.exit("ship_stories: %s: no JumpArrival entry" % ", ".join(lost))

    def dress(m):
        """One ordinary entry with its story= and the knobs its scene's entries must all name."""
        e = m.group(0)
        for knob, value in KNOBS.get(name_of(e), ()):
            if 'name="%s"' % knob not in e:
                e = with_knob(e, knob, value)
        return with_attribute(e, "story", role(e, ships))
    src = ENTRY.sub(dress, src)
    new = casts(ENTRY.findall(src), ships)
    return src.replace(HERE, BEGIN + "\n".join(new) + END), ships


def count(ships):
    """Prints per preset how many of the ships have a scene in each stage, how many entries and scenes those are, and
    how many ships can tell how many chapters."""
    print("%-14s" % "" + "".join("%16s" % s for s in STAGES))
    for path in ["Komplett"] + sorted(f[:-4] for f in os.listdir(os.path.dirname(MASTER))
                                      if f.endswith(".xml") and f not in ("Komplett.xml", "rigs.xml", "ZZMesh.xml")):
        src = io.open(os.path.join(os.path.dirname(MASTER), path + ".xml"), encoding="utf-8").read()
        who, files, n = (collections.defaultdict(set), collections.defaultdict(set), collections.Counter())
        for e in ENTRY.findall(src):
            for stage, ship in parts(attribute(e, "story") or attribute(e, "voyage")):
                for s in ship.split("+"):
                    if s in ships:
                        who[stage].add(s)
                if ship == "*" or set(ship.split("+")) <= set(ships):
                    files[stage].add(name_of(e))
                    n[stage] += 1
        print("%-14s" % path + "".join("%16s" % ("%d in %d/%d" % (len(who[s]), n[s], len(files[s]))) for s in STAGES))
        fleet = fleet_of([(name_of(e), attribute(e, "story") or attribute(e, "voyage")) for e in ENTRY.findall(src)])
        told = collections.Counter(len(c) for c in fleet.values())
        print("%-14s%s" % ("", "    stories of %d ships (%s)" % (len(fleet), ", ".join(
            "%d tell %d chapters" % (told[k], k) for k in sorted(told, reverse=True))) if fleet else "    no stories"))
    print("(ships in entries/scenes; entries and scenes also count those that show no ship)")


def panes(ships):
    """Looks for the window that stays lit in every ship's DeadDrift scene, and prints the table PANES.

    The scene lights what shines within 0.012 to 0.02 of a ship's length of one point.  So it must be a place with
    windows (the sheet's rows of them, Tools/shipyard/atlas.py), seen by the camera -- before the port bow, a little
    above her -- however far she has rolled in a scene's time, and not on her engines: of a dense sample of the hull
    the cell with the most light that lies in front, summed over three angles of the roll."""
    import json
    import struct
    import numpy as np
    from PIL import Image
    Image.MAX_IMAGE_PIXELS = None
    rng = np.random.default_rng(1225)
    kinds = {5120: np.int8, 5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
    wide = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}
    for ship in ships:
        b = open(os.path.join(ROOT, "Models", ship + ".glb"), "rb").read()
        n = struct.unpack("<I", b[12:16])[0]
        j, blob = json.loads(b[20:20 + n]), b[28 + n:]

        def view(i):
            """The bytes of one buffer view, and its stride."""
            v = j["bufferViews"][i]
            return blob[v.get("byteOffset", 0):v.get("byteOffset", 0) + v["byteLength"]], v.get("byteStride")

        def read_accessor(i):
            """One accessor as an array; normalised integers become fractions."""
            a = j["accessors"][i]
            data, stride = view(a["bufferView"])
            t, w = np.dtype(kinds[a["componentType"]]), wide[a["type"]]
            raw = np.frombuffer(data, np.uint8)[a.get("byteOffset", 0):]
            stride = stride or t.itemsize * w
            rows = np.lib.stride_tricks.as_strided(raw, (a["count"], t.itemsize * w), (stride, 1))
            v = np.ascontiguousarray(rows).view(t).reshape(a["count"], w)
            return v / np.iinfo(t).max if a.get("normalized") else v
        prim = j["meshes"][0]["primitives"][0]
        pos, nrm, uv = (read_accessor(prim["attributes"][k]).astype(np.float64) for k in ("POSITION", "NORMAL", "TEXCOORD_0"))
        tri = read_accessor(prim["indices"]).reshape(-1, 3)
        light = j["textures"][j["materials"][0]["emissiveTexture"]["index"]]["source"]
        lamp = np.asarray(Image.open(io.BytesIO(view(j["images"][light]["bufferView"])[0])).convert("L"), np.float64) / 255
        p = pos[tri]
        cross = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
        area = 0.5 * np.linalg.norm(cross, axis=1)
        pick = rng.choice(len(tri), 3000000, p=area / area.sum())
        r = rng.random((len(pick), 2))
        r[r.sum(1) > 1] = 1 - r[r.sum(1) > 1]
        w = np.stack([1 - r.sum(1), r[:, 0], r[:, 1]], 1)[:, :, None]
        q, t, m = (p[pick] * w).sum(1), (uv[tri][pick] * w).sum(1), (nrm[tri][pick] * w).sum(1)
        m /= np.maximum(np.linalg.norm(m, axis=1), 1e-9)[:, None]
        h, l = lamp.shape
        x, y = np.clip((t[:, 0] * l).astype(int), 0, l - 1), np.clip((t[:, 1] * h).astype(int), 0, h - 1)
        sx, sy = x * 3072 / l, y * 3072 / h
        glass = (sx < 1536) & (sy >= 1536) & (sy < 2304)        # the sheet's rows of windows
        shine = lamp[y, x] * glass
        cell = np.floor(q / 0.012).astype(int)
        best = collections.Counter()
        for roll in (0.35, 1.0, 1.7):
            c, s = np.cos(roll), np.sin(roll)
            eye = np.array([-149 * c + 44 * s, 149 * s + 44 * c, 86.0])
            eye /= np.linalg.norm(eye)
            a = np.cross(eye, (0, 0, 1.0))
            a /= np.linalg.norm(a)
            u, v, d = q @ a, q @ np.cross(a, eye), q @ eye
            k = (np.floor((u + 1) / 0.005).astype(int) * 1000 + np.floor((v + 1) / 0.005).astype(int))
            front = np.full(k.max() + 1, -9.0)
            np.maximum.at(front, k, d)
            seen = shine * np.maximum(m @ eye, 0) * (d > front[k] - 0.01)
            ids, inv = np.unique(cell[seen > 0.2], axis=0, return_inverse=True)
            for i, total in zip(map(tuple, ids), np.bincount(inv.reshape(-1), seen[seen > 0.2])):
                best[i] += total ** 0.5
        top, _ = best.most_common(1)[0]
        near = (cell == top).all(1) & (shine > 0.2)
        x, y, z = q[near].mean(0)
        print('    "%s": (%.4f, %.4f, %.4f),' % (ship, x, y, z))
        sys.stdout.flush()


def main():
    """The program: see the file's description."""
    src = read()
    text, ships = rebuild(src)
    if "--panes" in sys.argv:
        panes(ships)
    elif "--count" in sys.argv:
        count(ships)
    elif "--check" in sys.argv:
        print("Komplett.xml: %d ships with a story, %s" % (len(ships), "up to date" if text == src else "NOT up to date"))
        sys.exit(0 if text == src else 1)
    else:
        if text != src:
            io.open(MASTER, "w", encoding="utf-8", newline="").write(text)
        block = text[text.index(BEGIN):text.index(END)]
        by = collections.Counter(name_of(e) for e in ENTRY.findall(block))
        print("%d ships with a story; %d entries carry story=; %d entries for stories alone: %s" % (
            len(ships), text.count(' story="') - sum(by.values()), sum(by.values()),
            ", ".join("%s %d" % (k, by[k]) for k in by)))


if __name__ == "__main__":
    main()
