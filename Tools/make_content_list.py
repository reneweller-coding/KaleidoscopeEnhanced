# -*- coding: utf-8 -*-
r"""Writes Engine/content-list.txt: which archives of extra content there are, what is in them, and what is no longer needed.

The installer (installer-content.iss) and the setup tool (Source/ContentPacks.cpp) read it.  They look which files are
there, fetch only the archives something is missing of, and remove the models of earlier editions that no scene names
any more -- the ones this project delivered, told by name AND length.

    python Tools/make_content_list.py --pack     # first the archives of the objects, dist\KaleidoscopeModels-objects-*.zip
    python Tools/make_content_list.py            # the list, and installer-packs.iss with the archives' [Files] lines
    python Tools/make_content_list.py --check    # the list has every model the presets name; --online: all is published

An archive that is published is read where it is: its table of contents (the end of the zip, by range requests) and
GitHub's own hash of it; both are kept in .screen/content-index.  One that is not published yet is read from dist\ --
publish exactly that file.  A published archive never changes: new models go into a NEW archive under a NEW tag, so
that a machine which has the others fetches that one alone.  Create its release with --latest=false: the program's
update check asks GitHub for the latest release and must find the program there, not a pack.

The list, one entry a line, fields between bars:

    =<bytes>|<sha256>|<group>|<tag>|<folder>|<archive>     an archive; its files follow
    <length>|<path in the folder>                          a file; length 0: it only has to be there
    -<length>|<group>|<path from the program's folder>     a file of an earlier edition that nothing needs any more
"""
import argparse
import hashlib
import io
import json
import os
import re
import subprocess
import sys
import urllib.error
import urllib.request
import zipfile

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
REPO = "reneweller-coding/KaleidoscopeEnhanced"
INDEX = os.path.join(ROOT, ".screen", "content-index")

# (group, tag, archive, folder): the group is the tick in the installer (task "pack" + group) and in the setup tool.
PACKS = [
    ("images", "images-v3", "KaleidoscopeImages.zip", "Images"),
    ("ships", "models-v4", "KaleidoscopeModels-ships.zip", "Models"),
    ("stations", "models-v4", "KaleidoscopeModels-stations.zip", "Models"),
    ("objects", "models-v5", "KaleidoscopeModels-objects-1.zip", "Models"),  # the objects that were in v4 already
    ("objects", "models-v5", "KaleidoscopeModels-objects-2.zip", "Models"),  # those of Tools/workshop
    ("ships", "models-v6", "KaleidoscopeModels-ships-2.zip", "Models"),      # the freighter of the long route and where she goes
    ("objects", "models-v6", "KaleidoscopeModels-objects-3.zip", "Models"),  # the workshop's second round
    ("ships", "models-v7", "KaleidoscopeModels-ships-3.zip", "Models"),      # the great smooth ships and those who live beside them
    ("stations", "models-v7", "KaleidoscopeModels-stations-2.zip", "Models"),  # harbours, towns, works and worlds seen from outside
]
# An archive of PACKS that is not published yet, and the models that belong into it whatever the others have.
NAMED = {"KaleidoscopeModels-ships-2.zip": {"BerthLantryTwentySeven.glb", "HaulerOttolineDray.glb", "HaulerOttolineDrayEmpty.glb",
                                            "HoldTolliversTurn.glb", "PassageOttolineDray.glb", "StationTolliversTurn.glb",
                                            "TugCorrieBell.glb"},
         "KaleidoscopeModels-ships-3.zip": {
    "BearerPocketfulOfTide.glb", "BrakeshipLongWayRound.glb", "CityHullAsYouWere.glb", "CityHullLateForSupper.glb",
    "CityHullLeaveTheDoorOpen.glb", "CityHullMindThePuddle.glb", "CityHullNoHurryAtAll.glb",
    "CityHullSmallHill.glb", "CityHullTwoMindsAboutIt.glb", "CityHullUnderTheWeather.glb",
    "CoralHullStillGrowing.glb", "DiversOfUnderneath.glb", "DropFirstGuess.glb", "DropOnReflection.glb",
    "DropSlightlyRude.glb", "FlowerOpenIfSunny.glb", "FogFolk.glb", "GlasshouseWaterTwiceWeekly.glb",
    "GreatMeeting.glb", "HarvesterBlueApron.glb", "HarvesterCoraWinters.glb", "HullPieceHarrowmere.glb",
    "KnotHundredAndOneNights.glb", "LanternFolk.glb", "LooseHullKeepTogether.glb", "MachineFolk.glb",
    "NeedleBackByTea.glb", "NestHullsAndOneMore.glb", "PearlsEachItsWeather.glb", "PodSwarm.glb",
    "PrismSecondThoughts.glb", "PrismSideways.glb", "RagSailsTatterdemalion.glb", "RibbonHullOtherSideToo.glb",
    "ScrapTrainSlowMail.glb", "SeedShips.glb", "ShuttleFlock.glb", "SledgeTrain.glb", "TallShipHundredMornings.glb",
    "TallShipWestOfWeather.glb", "TangleLowVoice.glb", "TangleSlowChord.glb", "TreeShipOneSummerLong.glb",
    "WaitingLineMixed.glb"
         }}
# Earlier editions of the models.  What is in them and in none of PACKS is what an update leaves behind.
OLD = [("ships", "models-v1", "KaleidoscopeModels-ships.zip"), ("stations", "models-v1", "KaleidoscopeModels-stations.zip"),
       ("objects", "models-v1", "KaleidoscopeModels-earthbound.zip")]
# An archive of PACKS, and the older one it takes its models from as far as they are still wanted.
KEPT = {"KaleidoscopeModels-objects-1.zip": ("models-v4", "KaleidoscopeModels-objects.zip")}
OLD += [(g, t, "KaleidoscopeModels-%s.zip" % g) for t in ("models-v2", "models-v3", "models-v4")
        for g in ("ships", "stations", "objects")]


class RangeFile(io.RawIOBase):
    """A file on a web server, read piece by piece: enough for zipfile to find the table of contents."""

    def __init__(self, url, size):
        self.url, self.size, self.pos = url, size, 0

    def readable(self):
        """Yes."""
        return True

    def seekable(self):
        """Yes."""
        return True

    def seek(self, off, whence=0):
        """As of any file. @return the new position"""
        self.pos = {0: 0, 1: self.pos, 2: self.size}[whence] + off
        return self.pos

    def tell(self):
        """The position."""
        return self.pos

    def readinto(self, b):
        """Fetches one piece. @return its length"""
        n = min(len(b), self.size - self.pos)
        if n <= 0:
            return 0
        req = urllib.request.Request(self.url, headers={"Range": "bytes=%d-%d" % (self.pos, self.pos + n - 1),
                                                        "User-Agent": "content-list"})
        with urllib.request.urlopen(req, timeout=60) as r:
            if r.status != 206:
                raise OSError("the server sends no ranges")
            data = r.read()
        b[:len(data)] = data
        self.pos += len(data)
        return len(data)


def contents(z):
    """Name -> length of a zip's files."""
    return {i.filename.replace("\\", "/"): i.file_size for i in z.infolist() if not i.is_dir()}


def local(path):
    """What there is to know about an archive on this disk. @return dict bytes, sha256, files"""
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    with zipfile.ZipFile(path) as z:
        return {"bytes": os.path.getsize(path), "sha256": h.hexdigest(), "files": contents(z)}


def published(tag, name):
    """The same about a published archive. @return the dict, or None if there is no such release or asset"""
    keep = os.path.join(INDEX, "%s-%s.json" % (tag, name))
    if os.path.exists(keep):
        with open(keep, encoding="utf-8") as f:
            return json.load(f)
    try:
        with urllib.request.urlopen(urllib.request.Request("https://api.github.com/repos/%s/releases/tags/%s" % (REPO, tag),
                                                           headers={"User-Agent": "content-list"}), timeout=60) as r:
            assets = {a["name"]: a for a in json.load(r)["assets"]}
    except urllib.error.HTTPError as e:
        if e.code == 404:
            return None
        raise
    if name not in assets:
        return None
    a = assets[name]
    with zipfile.ZipFile(io.BufferedReader(RangeFile(a["browser_download_url"], a["size"]), 1 << 18)) as z:
        info = {"bytes": a["size"], "sha256": a["digest"].split(":")[1], "files": contents(z)}
    os.makedirs(INDEX, exist_ok=True)
    with open(keep, "w", encoding="utf-8") as f:
        json.dump(info, f)
    return info


def wanted_models():
    """The models the presets of the repository name (the tracked ones: private test presets do not count)."""
    names = set()
    for p in subprocess.run(["git", "ls-files", "Presets/*.xml"], cwd=ROOT, capture_output=True, text=True,
                            check=True).stdout.split():
        with open(os.path.join(ROOT, p), encoding="utf-8") as f:
            names |= set(re.findall(r"Models[\\/]+([^\"\\/]+\.glb)", f.read()))
    return names


def make_packs():
    """The archives that are not published yet: of KEPT what the named older archive had and is still wanted, of NAMED the
    models it lists, of the last one all that no other archive has."""
    new = [p for p in PACKS if p[3] == "Models" and published(p[1], p[2]) is None]
    rest = wanted_models()
    for _, tag, name, folder in PACKS:
        if folder == "Models" and (_, tag, name, folder) not in new:
            rest -= set(published(tag, name)["files"])
    for _, _, name, _ in new:
        files = rest & (set(published(*KEPT[name])["files"]) if name in KEPT else NAMED.get(name, rest))
        rest = rest - files
        path = os.path.join(ROOT, "dist", name)
        with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
            for n in sorted(files):
                info = zipfile.ZipInfo(n, (2026, 12, 24, 0, 0, 0))  # one date: the same models give the same archive
                info.compress_type, info.external_attr = zipfile.ZIP_DEFLATED, 0o644 << 16
                with open(os.path.join(ROOT, "Models", n), "rb") as f:
                    z.writestr(info, f.read())
        print("%s: %d models, %.0f MB" % (name, len(files), os.path.getsize(path) / 1e6))


def pending():
    """The models whose archive is still to come.  A scene with a new model may be in the repository before its archive is
    published -- the program leaves out what it has no model for and says so -- but not in a release. @return names"""
    path = os.path.join(ROOT, "Tools", "models_pending.txt")
    if not os.path.exists(path):
        return set()
    with open(path, encoding="utf-8") as f:
        return {line.strip() for line in f if line.strip() and not line.startswith("#")}


def check(online):
    """Whether the written list is of use. @return the exit code"""
    archives, files, bad = [], set(), []
    with open(os.path.join(ROOT, "Engine", "content-list.txt"), encoding="utf-8") as f:
        for line in f.read().splitlines():
            if line.startswith("="):
                archives.append(line[1:].split("|"))
            elif line[0] not in "#-":
                files.add(line.split("|", 1)[1])
    lost = wanted_models() - files
    waiting = pending() & lost
    if waiting:
        print("%s %d models wait for the next archive (Tools/models_pending.txt): %s"
              % ("BAD " if online else "note", len(waiting), ", ".join(sorted(waiting))))
        if online:
            bad.append("a release needs the archive of the models that wait")
        lost -= waiting
    if lost:
        bad.append("the presets name models no archive has: " + ", ".join(sorted(lost)))
    if [(a[2], a[3], a[5], a[4]) for a in archives] != PACKS:
        bad.append("the list has other archives than PACKS")
    with open(os.path.join(ROOT, "installer-packs.iss"), encoding="utf-8") as f:
        unpacked = re.findall(r"PackArrived\('([^']+)'\)", f.read())
    if unpacked != [a[5] for a in archives]:
        bad.append("installer-packs.iss unpacks other archives than the list has")
    for a in archives if online else []:
        info = published(a[3], a[5])
        if info is None:
            bad.append("%s is not published under %s" % (a[5], a[3]))
        elif (str(info["bytes"]), info["sha256"]) != (a[0], a[1]):
            bad.append("%s was published with other contents than the list says" % a[5])
    print("\n".join("BAD  " + b for b in bad) or "the content list: %d archives, every model of the presets%s"
          % (len(archives), ", all published" if online else ""))
    return 1 if bad else 0


def write_lists(packs, old, out_list, out_iss):
    """The two files.

    @param packs     dicts group, tag, archive, folder, bytes, sha256, files (name -> length)
    @param old       (group, path from the program's folder, length) of what nothing needs any more
    @param out_list  where content-list.txt goes
    @param out_iss   where the installer's [Files] lines go
    """
    with open(out_list, "w", encoding="utf-8", newline="\n") as f:
        f.write("# Written by Tools/make_content_list.py -- do not edit.  The archives of extra content, their files, and what\n"
                "# earlier editions had and nothing needs any more; the script says how to read it.\n")
        for p in packs:
            f.write("=%d|%s|%s|%s|%s|%s\n" % (p["bytes"], p["sha256"], p["group"], p["tag"], p["folder"], p["archive"]))
            for n, size in sorted(p["files"].items()):
                if n.lower().endswith((".txt", ".md")):
                    continue  # nobody fetches 826 MB for a notice
                # Only photos and models are held to their length: maps and tables may have been computed anew.
                exact = n.lower().endswith((".jpg", ".glb"))
                f.write("%d|%s\n" % (size if exact else 0, n))
        for g, n, size in sorted(set(old)):
            f.write("-%d|%s|%s\n" % (size, g, n))
    with open(out_iss, "w", encoding="utf-8", newline="\n") as f:
        f.write("; Written by Tools/make_content_list.py -- do not edit.  Unpacks the archives that were fetched.\n")
        for p in packs:
            f.write('Source: "{tmp}\\%s"; DestDir: "{app}\\%s"; Check: PackArrived(\'%s\'); '
                    'Flags: external extractarchive recursesubdirs ignoreversion\n' % (p["archive"], p["folder"], p["archive"]))


def main():
    """The command line."""
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--pack", action="store_true", help="write the archives of the objects to dist first")
    ap.add_argument("--check", action="store_true", help="only look whether the written list is of use")
    ap.add_argument("--online", action="store_true", help="with --check: and whether every archive of it is published")
    args = ap.parse_args()
    if args.check:
        return check(args.online)
    if args.pack:
        make_packs()
    packs = []
    for group, tag, name, folder in PACKS:
        info = published(tag, name)
        where = "published"
        if info is None:
            path = os.path.join(ROOT, "dist", name)
            if not os.path.exists(path):
                sys.exit("%s is neither published under %s nor in dist: --pack" % (name, tag))
            info, where = local(path), "in dist, NOT PUBLISHED YET"
        packs.append(dict(info, group=group, tag=tag, archive=name, folder=folder))
        print("%-36s %-9s %5d files %5.0f MB  %s" % (name, tag, len(info["files"]), info["bytes"] / 1e6, where))
    now = {}
    for p in packs:
        if p["folder"] == "Models":
            now.update(p["files"])
    lost = wanted_models() - set(now)
    if lost:
        sys.exit("no archive has: " + ", ".join(sorted(lost)))
    other = [n for n, s in now.items() if os.path.exists(os.path.join(ROOT, "Models", n))
             and os.path.getsize(os.path.join(ROOT, "Models", n)) != s]
    if other:
        sys.exit("of another length in Models than in the archive: " + ", ".join(sorted(other)))
    old = {("Models/" + n, s): g for g, t, z in OLD for n, s in published(t, z)["files"].items()
           if n not in now and n.lower().endswith(".glb")}  # one that changed groups counts for the last
    old = [(g, n, s) for (n, s), g in old.items()]
    write_lists(packs, old, os.path.join(ROOT, "Engine", "content-list.txt"), os.path.join(ROOT, "installer-packs.iss"))
    names = {n for _, n, _ in old}
    print("%d models of earlier editions are no longer needed" % len(names))
    return 0


if __name__ == "__main__":
    sys.exit(main())
