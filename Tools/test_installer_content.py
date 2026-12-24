# -*- coding: utf-8 -*-
r"""Tries the extra content of the installer (installer-content.iss) and of the setup tool on four tiny archives: what they
fetch, what they remove.

A setup of nothing but that part is compiled with the lists make_content_list.py writes, the archives stand on a web
server of this process, and the setup runs silently into a folder of its own: what it fetches is what the server saw.
The setup tool then goes through the same cases (KaleidoscopeSetup.exe --content), if it is built.  Nothing is installed
on the machine (no uninstaller, no registry, no window, everything in a temporary folder).

    python Tools/test_installer_content.py        # half a minute; needs Inno Setup
"""
import functools
import glob
import http.server
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import zipfile

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
sys.path.insert(0, os.path.join(ROOT, "Tools"))
import make_content_list  # noqa: E402

SCRIPT = r"""
#define RelUrl "http://127.0.0.1:{port}"
[Setup]
AppName=Kaleidoscope content test
AppVersion=1
DefaultDirName={{param:To}}
OutputDir=.
OutputBaseFilename=test-setup
PrivilegesRequired=lowest
Uninstallable=no
UsePreviousTasks=no
{extraction}
[CustomMessages]
{messages}
[Tasks]
Name: "packimages"; Description: "photos"
Name: "packships"; Description: "ships"
Name: "packobjects"; Description: "objects"
[Files]
Source: "Show.xml"; DestDir: "{{app}}\Presets"; Flags: ignoreversion
#include "installer-packs.iss"
Source: "content-list.txt"; Flags: dontcopy
[Code]
#include "installer-content.iss"
procedure InitializeWizard;
begin
  InitializeContent;
end;
procedure CurStepChanged(CurStep: TSetupStep);
begin
  if CurStep = ssPostInstall then
    RemoveOldContent;
end;
function NextButtonClick(CurPageID: Integer): Boolean;
begin
  Result := True;
  if CurPageID = wpReady then begin
    Log('MEMO ' + ContentMemo('', ' '));
    FetchContent;
  end;
end;
"""
# archive -> (group, tag, folder, files)
PACKS = {"photos.zip": ("images", "images-v3", "Images", {"moss b.jpg": 900, ".depth/moss b.png": 300}),
         "ships.zip": ("ships", "models-v4", "Models", {"Hauler.glb": 1200, "Liner.glb": 700}),
         "objects-1.zip": ("objects", "models-v5", "Models", {"Bust.glb": 500}),
         "objects-2.zip": ("objects", "models-v5", "Models", {"DeepSquid.glb": 800, "Lion.glb": 650})}
# what earlier editions had: group, path, length
OLD = [("objects", "Models/Squid.glb", 400), ("objects", "Models/Gong.glb", 410), ("objects", "Models/Fish.glb", 420),
       ("ships", "Models/Tug.glb", 430)]


def make_archive(served, name):
    """Writes one of the archives into the server's folder. @return its path; the same contents every time"""
    _, tag, _, files = PACKS[name]
    path = os.path.join(served, tag, name)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with zipfile.ZipFile(path, "w") as z:
        for n, size in files.items():
            z.writestr(zipfile.ZipInfo(n, (2026, 1, 1, 0, 0, 0)), bytes(i * 7 % 251 for i in range(size)))
    return path


def cases(who, served, target, packs, asked, command):
    """Goes through the cases with the installer or with the setup tool.

    @param who      its name, for the report
    @param served   the server's folder
    @param target   the folder it installs into
    @param packs    the archives, as in the list
    @param asked    the list the server notes the archives in
    @param command  its command line for a target folder and the ticked tasks
    @return how many cases failed
    """
    failed = 0
    tool = who == "setup tool"  # it ticks by itself what something is missing of

    def put(path, size):
        """A file in the installation, of that length."""
        path = os.path.join(target, path)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "wb") as f:
            f.write(b"x" * size)

    def case(what, wanted, there=(), gone=(), tasks="packimages,packships,packobjects", whole=True):
        """One run: it fetches exactly these archives, and afterwards these files are there and those are not."""
        nonlocal failed
        asked.clear()
        rc = subprocess.run(command(target, tasks), timeout=120).returncode
        got = sorted(set(asked))
        lost = [n for n in there if not os.path.exists(os.path.join(target, n))]
        left = [n for n in gone if os.path.exists(os.path.join(target, n))]
        ok = rc == (0 if whole or not tool else 1) and got == sorted(wanted) and not lost and not left
        failed += not ok
        print("%s %s, %s: fetched %s%s%s, exit %d" % ("ok  " if ok else "FAIL", who, what, ", ".join(got) or "nothing",
              ", lost %s" % lost if lost else "", ", left %s" % left if left else "", rc))

    every = [os.path.join(p["folder"], n) for p in packs for n in p["files"]]
    objects = [os.path.join("Models", n) for n in ("Bust.glb", "DeepSquid.glb", "Lion.glb")]
    case("nothing here yet", list(PACKS), there=every)
    case("everything here", [], there=every)
    for n in ("DeepSquid.glb", "Lion.glb"):
        os.remove(os.path.join(target, "Models", n))
    for _, n, size in OLD:
        put(n, size + (1 if "Fish" in n else 0))
    case("an update: only the new objects, and the old models go (not a file of another length)", ["objects-2.zip"],
         there=every + ["Models/Fish.glb"], gone=["Models/Squid.glb", "Models/Gong.glb", "Models/Tug.glb"])
    put("Models/Squid.glb", 400)
    put("Models/Gong.glb", 410)
    with open(os.path.join(target, "Presets", "Mine.xml"), "w") as f:
        f.write('<TextureShader model="..\\\\Models\\\\gong.glb"/>')
    case("a preset of the user's names one of them", [], there=every + ["Models/Gong.glb"], gone=["Models/Squid.glb"])
    put("Images/moss b.jpg", 5)
    put("Images/.depth/moss b.png", 5)
    if not tool:
        put("Models/Tug.glb", 430)
        os.remove(os.path.join(target, "Models", "Hauler.glb"))
    case("a photo damaged, a map of the user's own" + ("" if tool else ", ships not ticked"), ["photos.zip"],
         there=objects + ([] if tool else ["Models/Tug.glb"]), tasks="packimages,packobjects")
    if tool:
        put("Models/Tug.glb", 430)
        os.remove(os.path.join(target, "Models", "Hauler.glb"))
    os.remove(os.path.join(target, "Models", "Lion.glb"))
    put("Models/Squid.glb", 400)
    os.remove(os.path.join(served, "models-v5", "objects-2.zip"))
    # The setup tool stops at the first failure and removes nothing at all then.
    case("an archive gone from the server: the rest installs, nothing old goes there", ["objects-2.zip", "ships.zip"],
         there=["Models/Hauler.glb", "Models/Squid.glb"], gone=[] if tool else ["Models/Tug.glb"], whole=False)
    return failed


def main():
    """Runs the cases. @return the exit code: whether all of them held"""
    iscc = ([None] + sorted(glob.glob(r"C:\Program Files*\Inno Setup *\ISCC.exe")))[-1]
    if not iscc:
        sys.exit("Inno Setup not found")
    work = tempfile.mkdtemp(prefix="content-test-")
    served = os.path.join(work, "served")
    packs = []
    for name, (group, tag, folder, _) in PACKS.items():
        path = make_archive(served, name)
        packs.append(dict(make_content_list.local(path), group=group, tag=tag, archive=name, folder=folder))
    make_content_list.write_lists(packs, OLD, os.path.join(work, "content-list.txt"), os.path.join(work, "installer-packs.iss"))
    shutil.copy(os.path.join(ROOT, "installer-content.iss"), work)
    with open(os.path.join(work, "Show.xml"), "w") as f:
        f.write('<TextureShader model="..\\\\Models\\\\DeepSquid.glb"/>')
    asked = []

    class Handler(http.server.SimpleHTTPRequestHandler):
        """Serves the archives and notes which were asked for."""
        def do_GET(self):
            """Notes the archive, then serves it."""
            asked.append(os.path.basename(self.path))
            super().do_GET()

        def log_message(self, *a):
            """Quiet."""

    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Handler, directory=served))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    with open(os.path.join(ROOT, "installer.iss"), encoding="utf-8") as f:
        real = f.read()
    messages = "\n".join(re.findall(r"^english\.((?:Content|PackFailed).*)$", real, re.M))
    extraction = "\n".join(re.findall(r"^ArchiveExtraction=.*$", real, re.M))
    with open(os.path.join(work, "test.iss"), "w", encoding="utf-8") as f:
        f.write(SCRIPT.format(port=server.server_address[1], messages=messages, extraction=extraction))
    built = subprocess.run([iscc, "/Q", os.path.join(work, "test.iss")], capture_output=True, text=True)
    if built.returncode:
        sys.exit("the test setup does not compile:\n" + built.stdout + built.stderr)
    setup = [os.path.join(work, "test-setup.exe"), "/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART", "/CURRENTUSER"]
    failed = cases("installer", served, os.path.join(work, "installed"), packs, asked, lambda to, tasks: setup
                   + ["/To=" + to, "/TASKS=" + tasks, "/LOG=" + os.path.join(work, "setup.log")])
    tool = os.path.join(ROOT, "SetupTool", "build", "Release", "KaleidoscopeSetup.exe")
    qt = ([None] + sorted(glob.glob(r"C:\Qt\6.*\msvc*_64\bin")))[-1]
    if os.path.exists(tool) and qt:
        os.environ["PATH"] = qt + os.pathsep + os.environ["PATH"]
        os.environ["QT_QPA_PLATFORM"] = "offscreen"  # no window at all
        os.environ["KALEIDO_CONTENT_URL"] = "http://127.0.0.1:%d" % server.server_address[1]
        target = os.path.join(work, "tool")
        for d in ("bin", "Engine", "Presets"):
            os.makedirs(os.path.join(target, d))
        shutil.copy(tool, os.path.join(target, "bin"))
        shutil.copy(os.path.join(work, "content-list.txt"), os.path.join(target, "Engine"))
        shutil.copy(os.path.join(work, "Show.xml"), os.path.join(target, "Presets"))
        make_archive(served, "objects-2.zip")
        failed += cases("setup tool", served, target, packs, asked,
                        lambda to, tasks: [os.path.join(to, "bin", "KaleidoscopeSetup.exe"), "--content"])
    else:
        print("the setup tool is not built, or Qt is not here: only the installer tried")
    server.shutdown()
    print("all as wanted" if not failed else "%d failed; see %s" % (failed, work))
    if not failed:
        shutil.rmtree(work, ignore_errors=True)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
