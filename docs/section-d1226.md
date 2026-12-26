## 26.12.2026 (134): nothing is built in the picture's thread any more

The program compiled the scenes of a preset ahead, one a frame, so that none would be built when it is due.  Measured in
a live run at 1920x1080 (`KALEIDO_FRAME_LOG=20`, Allround, 170 s) that very thing was the stutter:

| | frames above 20 ms | together | longest |
|---|---|---|---|
| first start after an update | 540 | 114 s of the first 141 s | 4.8 s |
| everyday start | 213 | 38 s of the first 50 s | 2.7 s |

The driver builds in threads of its own, but asking it whether a program is linked waits for it all the same, and a program
from the driver's cache takes its time as well (a 3D scene 118 ms in the middle).  395 of the 540 were 3D scenes, of which the
next two minutes show three.

**Now** every program is built by the helper process that builds the labs' worlds (`ShaderForge`), one at a time and below
the picture's priority, and lies in the program cache on the disk:

* `RenderPipeline::warmAhead()` asks for what is due first (the next scene, the journey's leap, the next effect), then for
  everything else of the preset: the transitions, the effects, the scenes.  Only what is due is loaded, in a few
  milliseconds.
* **A fade waits for its scene** (and its transition).  If the program is not there yet, the scene on screen plays on, as it
  did for a model that is still loading; 15 s at the most.
* A scene may be drawn at random at a drop only if its program is there (`setReadyCallback()`).
* Reading a scene's constants for the moving numbers (section 117) took up to 60 ms and runs in a thread of its own
  (`EffectShader::prepareAhead()`).
* Scenes with a geometry of their own go the same way (vertex, tessellation, geometry stage).
* A chain lab runs its chain in passes, up to 120 small programs (`Engine/ChainPass`).  They are asked for as soon as the lab
  is the next scene (`EffectShader::partsAhead()`): the fade waits for the few any world needs, the rest follows.
  From the disk they are loaded one every 50 ms (`ChainPasses::loadNext()`), and a new act waits until its own are.
* A guest for a kaleidoscope (131) is picked from all scenes whose program lies on the disk, and loaded when it is picked.
* All that touches the disk -- reading the sources, their key, the files for the helper -- runs in one thread below the
  picture's priority (`aheadThread()`): on a machine with a virus scanner a file just written costs whoever opens it first
  10 to 30 ms.
* The title of a new song is drawn in a thread of its own (`RenderPipeline::showTitle()`): its soft halo draws the text 25
  times over, and the picture stood still for 0.3 to 0.7 s.
* An export, a comparison run and a machine without the helper keep the old way: an export's frames may take their time.
  `KALEIDO_NO_BUILD_AHEAD=1` switches back to it for a comparison.

The same live run now (all presets and models installed, nothing else on the machine):

| | frames above 20 ms | together | longest |
|---|---|---|---|
| first start after an update | 18 | 2.7 s | 1.7 s |
| everyday start | 7 | 0.2 s | 0.06 s |

The longest of the first start is the very first frame, before anything is to be seen: it builds the engine's own passes.
What is left of the first start is one frame of 0.4 s when a lab draws a new way of cutting the picture up for the first
time: the driver translates a program for the card at its first draw, whoever built it.

The program cache on the disk may grow to 800 MB now (300 before); it takes about 25 KB a program.
