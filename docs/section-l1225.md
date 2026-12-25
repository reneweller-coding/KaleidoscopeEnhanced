## 25.12.2026 (NNN): the laboratories in classes of their own -- and a song that gives the same video twice

`EffectShader` is one scene: a program, its uniforms, its clocks.  Two thirds of its 6964 lines did something else: they directed the
laboratories -- the walk with the music, the worlds and the acts, the passes, the looks out of sight, the camera of the 3D labs --, and its
header held their state for each of the 3350 entries of `Komplett.xml`, though 35 shaders use it (five with a chain, five 3D worlds whose camera
it flies, the 25 labs in acts).  A new kind of world meant a search through all of it.

* **Three steps, each proven by itself**: the drawing out of sight as a class (`OutOfSight`), every lab function moved word for word into
  files of its own by a script, then the classes.  `EffectShader.cpp` has 2355 lines now, its header 1510 (it had 2348).

| File | What it is | Whose it is |
|---|---|---|
| `Source/LabScene.h` | the scene in one frame as a lab sees it (program, size, clocks, music, knobs); how fast the music's clocks run (`LabPace`) | made by `EffectShader::labScene()` for every call |
| `Source/ChainSource.h/.cpp` | what a lab's shader file says about its classes, and what was measured about them | one per file, for the session (`ChainSource::of()`) |
| `Source/ChainWalk.h` | what is on screen, as plain data: `ChainWorld`, `ChainWalk`, `ChainCam`, the stages and kinds of world | the lab's |
| `Source/ChainLab.h` | `ChainLab`: `ChainLab.cpp` the walk and the camera, `ChainActs.cpp` the worlds and how one follows the other, `ChainTrial.cpp` the worlds tried out of sight | the scene's, made when its program takes a walk or a flight |
| `Source/ChainPasses.h/.cpp` | the chain drawn as one small pass per transform; two of them in a lab: for the screen, and tiny | the lab's |
| `Source/ChainVariants.h/.cpp` | the program with only the classes on screen built in (KALEIDO_SPEC=1, off by default) | the lab's |
| `Source/ChainMemory.h/.cpp` | what the viewer has seen of the classes, and liked | one for all labs |
| `Source/ActLab.h/.cpp` | the 25 labs that play in acts by themselves (section 117) | the scene's, made when its program has `labClock` |
| `Source/OutOfSight.h/.cpp` | a look at the bound program, 240 x 136, unseen, read back four frames later | whoever looks |
| `Source/IdleTextures.h` | textures that go after 25 s without use | base of both labs |

* **What passes between a scene and its lab** is little: the host calls `activate()` when the scene comes on, `step( labScene() )` in every
  frame that shows it, `leave()` when the picture is empty, and asks `walks()`, `info()`, `bumpTaste()`; `variants()` says which program the
  frame takes.  A lab knows nothing of `EffectShader`.  A look out of sight used to exchange the walk, the camera, the size, the clock and the
  textures of the scene and put them back; now it draws a copy of the walk with passes of its own.
* **The flat and the 3D labs had a runner each**, 490 and 505 lines with the same lambdas in them.  They share the passes now, and
  `Tools/check_pass_uniforms.py` has one place to look at.
* **A new kind of world** is an entry of `kWorldName` (ChainWalk.h) and a case of `ChainLab::rollWorld()`.  What a world has to show before
  it may come is decided in `ChainLab::judgeNext()` -> `WorldJudge` (PictureGuard.h); a further measure of a look belongs beside
  `OutOfSight::structure()`.

Old names, for whoever comes from an earlier section or from a comment in a shader:

| Was (`EffectShader::`) | Is |
|---|---|
| `stepChainWalk`, `resetChainWalk`, `carryChainOver`, `simulateWalk` | `ChainLab::stepWalk`, `resetWalk`, `carryOver`, `simulate` |
| `setWorld`, `shownWorld`, `buildWorld`, `buildTube` | `ChainWalk::show`, `ChainWalk::shown`, `ChainLab::rollWorld`, `ChainLab::rollTube` |
| `stepActs`, `beginAct`, `stepRest`, `nextSkin`, `stepSkin`, `glidePieces`, `nextWorldKind` | the same in `ChainLab` |
| `stepTrial`, `drawLook`, `takeWorld`, `judgeNext`, `judgeForm`, `comingWorld` | the same in `ChainLab` (ChainTrial.cpp) |
| `stepChainCam`, `flyChainCam`, `uploadChainCam` | `ChainLab::stepCam`, `ChainCam::fly`, `ChainLab::putCam` |
| `runChainPasses`, `runChain3D`, `worldBuilt`, `geomProgram` | `ChainPasses::drawFlat`, `draw3D`, `built`, `geometry` |
| `parseChainSource`, `m_chainClasses`, `m_chainOrd`, `chainWantsSS`, `sourceHasWalk` | `ChainSource`: constructor and `parseLine`, `classes`, `branches`, `sparkles`, `walks` |
| `classTasteKey`, `classTaste`, `classNoveltyAt`, `M_ClassTaste`, `M_ClassSeen`, `M_ClassNovelty` | `ChainMemory`: `key`, `odds`, `M_...` |
| `specDefines`, `dropVariants` | `ChainVariants::defines`, `release` |
| `stepLabActs`, `drawActLook`, `judgeActLook`, `putLabActs` | `ActLab::step`, `drawLook`, `judge`, `show` |
| `M_ChainRunner`; `M_ChainScale`, `M_ChainSS`; `M_CalmFadeMin`, `M_Cue...`, `noCarryOver`; `retireIdleChainTextures` | in `ChainSource`; `ChainPasses`; `ChainLab`; `IdleTextures::retire` |

* **A song exported twice gave two videos.**  The proof needs an export that repeats, and none did: with a fixed seed all of nine test
  videos differed from their own repetition.  Two causes are mended.  The scheduler's and the transitions' clocks started in
  `RenderPipeline::init()`, on the wall's time; the frame clock only took over when the export began, and how long the program had loaded until
  then was in every one of them.  The export's clock starts first now.  And the photos come from a loader thread in real time, while an export
  runs some hundred times faster: which frame got the next photo was a race.  On the frame clock the pipeline waits for its photo.
* **A third cause is left**: the first time a 3D lab shows a combination of space, fold core and body on a machine, a helper process builds
  its geometry program, and an export does not wait for it; the world is fog for some frames.  The second export of the same song finds the
  program in the cache: only then the videos are the same.  (`shaderForgeGet()` could wait while `EngineClock::isVirtual()`, as
  `exportStep()` does after the frame; not done, for the wait would count as cost of the frame in KALEIDO_COST_LOG.)
* **The proof.**  Nine exports at 480 x 270 and 30 frames a second, with seed, music and photos fixed: the flat lab in a lively and in a
  calm preset, the tunnel, the flight, the slices, ExposureLab and DefectLab (two to two and a half minutes each), twelve labs with fades,
  an overlay and five kinds of transition, and the sweep of the classes.  After each of the three steps the MD5 of all 36,000 raw frames, the
  1532 lines of the logs (715 of them ACT, WALK, TRIAL, LOOK ...) and every knob of every frame are what they were.
  Seven more for what those leave out (every kind of act over five minutes, the pans of the 3D camera, the slices in a calm preset, an
  overlay that takes a chain over, the labs' own shaders without the passes, a frozen frame, KALEIDO_SPEC=1; 33,660 frames): no frame and no
  knob differs, in the logs two lines about waiting times and four judgements of a trial, by 0.001 to 0.002 (the old program's run had to
  build five geometry programs first which the new one's found in the cache).  Eight scene plans of six hours are the same to the byte.
* **Not recorded**: a world that comes back with its section, photos that show nothing in any world, and the labs live, where their programs
  are built in the background (an export builds on use): there old and new code were compared by reading.  `Tools/chain_regress.py` was not
  run: the runner's frames are the old runner's.
* `EffectShader` takes 4824 bytes instead of 7680.

**Seen on the way, left as it was**, for a refactoring changes nothing:

* **The class names of three labs are wrong for most of their knob.**  `gen.py` writes "// @chainclasses" from `subset_names()`, which since
  the forty additional classes of the flat labs also names those only the 2D lab's shader has; "// @chainord" and the shader's `pickStage()`
  have fewer.  For the stages A, B, C, D the 3D labs name 69, 28, 26 and 26 classes and draw 58, 20, 18 and 20; the tunnel lab 34, 15, 26, 19
  and 29, 12, 18, 14; FxChain 72, 33, 26, 28 and 58, 23, 18, 20.  Both lists are spread over the knob's whole range, so the name the app gives a
  value is the drawn class for 11, 36, 14 and 49 % of the range in the 3D labs (tunnel 23, 63, 14, 56 %, FxChain 12, 49, 14, 43 %).  The log
  and the overlay (key v) name another class than the one on screen, likes and the memory of seen classes go to the wrong one, and so
  do the rules by name or position (`@chainopening`, `@chainss`, `@chainplain`).  ChainLab2D is right.
* **The first frame of a visit**: `m_advanceAtReset` is set after the lab has drawn, so in that one frame `sceneAdvance` is some 1e9 for its
  passes, and the way through a tunnel among the flat worlds as well (read in the code, not looked at).
* **`tiltP` has no effect in the 3D labs** when their chain runs as passes: only the flat labs' runner reads the knob.
* **An act lab frozen for more than 25 s in the middle of a trial** loses the looks drawn so far with its tiny picture, and judges them as
  empty: one more roll, nothing to be seen.
* Comments in the shaders (and in the generators that write them) still name `EffectShader::stepChainCam` and others: with the next
  regeneration, for a comment in a geometry shader changes the key of its cached program.
