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

## 25.12.2026 (NNN): photos without an edge -- the labs look on beyond the photo instead of into its mirror image

Every pass of a chain lab, and every look at the photo, folded a coordinate beyond the photo back into it (`mirrorUV()`).  So the photo's own
border became a mirror axis that no transformation had asked for, and it wandered through the picture with every map: with a green frame round
the photo it lay in the picture 44, 51 and 67 % of the time (three runs of five minutes, measured before this package).  Mirrors that a
transformation means, the kaleidoscopes, are in its own mathematics and stay.

**The tile** (`Source/PhotoQuilt.h`).  Each photo gets a square of 2 x 2 photos that repeats without a seam: the photo itself in one quarter,
round it twelve patches of it, each from the place that fits best what lies there already, joined along the path where the two differ least
(image quilting, Efros and Freeman 2001) and blended scale by scale (Burt and Adelson 1983).  The period is two photos, the mirror's own: a
map whose angle closes with a step of two photos closes on the tile as it did under the mirror.

* **A photo with one subject** must not become wallpaper.  `PhotoDepth` knows the subject (the outline with a confidence of 0.4 and more, else
  its middle from 0.5): patches that hold it cost more, so it stands once in the four quarters.  Where it leaves too little of its
  surroundings, or the patches fit badly, the whole photo repeats and only its edges are joined, in a band.
* **Tried**: the joints of neighbouring patches ended where they liked, and a corner showed a short straight edge; now a path has to end where
  the next one begins (`Place::limits`).  One blend width for everything either showed the joint in the light or doubled the detail: three
  bands.  Patches for every photo: petals and honey came out as a collage, hence the choice of the layout by how much its joints differ.
* **Where it is made** (`Source/EndlessPhotos.h/.cpp`): on a thread of low priority, 0.4 to 1.0 s for a photo of 1024 x 1024.  The render
  thread uploads 128 rows (1 MB) a frame, then the mipmaps, then the tile's share rises over two seconds (`endlessAmt`).  A photo is hidden for
  many seconds before it fades in, so only the program's first photo is ever seen changing.  Every slot (the photo on screen, the next one, the
  second photo's two) has a tile that changes places with its photo, so the crossfade between two photos is what it was.  An export waits for
  the tiles.  16 MB each in main memory while one is made, some 22 MB with mipmaps on the card, 90 MB for the four.  A live input has no tile and
  stays mirrored.
* `KALEIDO_NO_ENDLESS=1` shows every photo mirrored at its edge, for comparisons.

**The chain** (`FOLD_UV` in make_chainpass.py, `ChainPasses::foldOf()`).  A coordinate that is only wrapped by the last look must get there
unfolded, but the maps were made for an input in the photo.  What each of them does far away was measured by drawing the raw coordinates:

| Classes | What they do | Fold |
|---|---|---|
| most | continuous, wherever the input lies | as it is at the end; between two stages mirrored one photo further out (-1 .. 2), which keeps the next map from grain |
| `TURN` (12 of stage A, 2 of C: spirals, tunnels, unwrapped angles) | jump by whole tiles where the angle closes | no seam on the tile; mirrored into the photo before the next stage |
| `MIRROR` (lemniscate coordinates) | only the mirror closes their seam | mirrored |
| `NEAR` (31 of A, 1 of B, 5 of C: poles, iterations) | far from the photo one colour, or grain | read their input mirrored |

The lists are in Tools/scenegen/chain_classes.py and reach the program as `// @chainturn`, `// @chainmirror`, `// @chainnear` in the labs' files.
A new class is taken for continuous: draw it with an angle in it and look for a cut.

* **Fades of a stage** mix two coordinates.  Where one of the two jumps, the mix has a seam at the jump, so the fade goes through the mirror:
  in its first 15 % the photo's surroundings fade into the mirrored photo, the maps change in the middle, in the last 15 % the surroundings
  come back (`ChainPasses::turningStage()`, uniform `mirrorW`).
* **The way to the whole photo and back** does the same: on its first fifth the surroundings become the mirror image, then the coordinate goes
  over (`ChainLab::stepRest()`).
* **The slopes** for the light and the mip level came from the mirrored coordinate, which has a kink at every edge; they come from the raw one,
  and a step of two photos counts as none (`wrapGap()`).
* **The palette's hue** swings by +-0.13 turns over the photo's place, as a sine with a slope at the edge: under a mirror that was a crease of
  its own.  It is a cosine now, level at every edge, in all four labs.

**The names of the classes** (seen in part 1).  gen.py writes `// @chainclasses` from the branches the shader has: 58, 20, 18 and 20 names in the 3D
labs, 29, 12, 18 and 14 in the tunnel, 58, 23, 18 and 20 in FxChain, as many as there are classes to draw.  Likes, novelty, the overlay and
key v name what is on screen; `// @chainpos` tells where FxChain's classes stand in the flat labs' table of poor chains.  The self test counts
names against branches for the five files.  What was liked or seen under a wrong name in those three labs stays there.

**Left as it was**: the labs' own shaders without the passes (`KALEIDO_NO_CHAINPASS`, the editor's preview), FxChain (it bends a finished
scene, not a photo), every other scene with `mirrorUV()` (the older labs followed, see below), the mirror along a tunnel's length.  A flat lab that does not play
in acts fades stages and orders as it likes: it mirrors one photo further out, at -1 and 2.

**Looked at**: the tiles of 22 photos; the flat and the flying 3D lab for 84 s each with two photos of an area and two of a subject, mirrored and
endless with the same seed; all classes of the stages A and C at rest; a spiral coming in 3D and a lens over it; the tunnel for a minute.  Spirals and
tunnels run round without the axis at which they turned back before, and none of the 14 `TURN` classes shows a cut.  In the 3D lab the two
kinds of picture hardly differ: its bodies seldom reach the photo's edge.  The largest step from one frame to the next stands at the same places and is
as high as before (four pairs of recordings).  Left to see: a short square joint in a photo whose two sides differ much (green stone on white),
and one in a dried flower head at strong magnification.
**Not measured**: the green frame (the tile holds the photo, frame and all, so its border no longer tells mirror from picture), the time on the
card, the slice lab.

**The 26 labs in acts** (the 25 older ones and `MemoryLab`) followed on the same day.  They all take their photo through one place, so
`beyond_edges()` in Tools/scenegen/gen.py gives every source that calls `labActs()` the lookups of `endless_lib.glsl`; the program sets the tiles
for any scene that declares them.  Mirrors that belong to a picture stay: the folds of FoldLab, the billiard, the rooms of mirrored wedges and
rectangles.  By hand:

* `PhaseLab` and `SelfMapLab` read the photo's broad masses with a filter of their own: it reads the tile as well (`softTap()`).
* `TimeChainLab` folded the place back into the photo between its stages.  It folds one photo further out now, and only behind the spiral and the
  tunnel into the photo; those two have four or eight arms instead of four, five or six, for only whole photos close round the centre.
* `AtlasLab` mirrored one half of the globe onto the other.  The photo lies on one half and its surroundings on the other now.
* **Three seams that had always been there** came to light while looking for new ones.  `DefectLab` promised that its flaws close like those of a
  crystal, but the step round a dislocation was multiplied by the lattice's size and by the music's strength, and the turn round a disclination
  did not lie on a centre of the lattice: a cut from the flaw to the picture's edge.  Now the step is a whole translation of the lattice and the
  turn one of its own (a third in the lattice of triangles, a quarter in the square one), and between two grains the lattice bends.  In `StripLab`
  the spiral of moments was a ramp round the centre and is a wave; in `PartitionLab` the spiral of cells ended in cut ones.

A smooth pattern without any mirror symmetry in place of the photo, 37 looks each of 25 labs (all but `MemoryLab`), once on the tile and once
mirrored: whatever shows an edge on the tile alone is a border the lab draws in both pictures (cells, bands, the rims of spheres, the corners of a
tunnel), with other colours beside it.  No new seam.  On photos the pairs of mirrored figures are gone from the pictures.
