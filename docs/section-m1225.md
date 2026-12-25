## 25.12.2026 (NNN): a laboratory with a memory -- eleven processes that work on one photo, and a study of one picture for a whole piece

Every lab so far computes a frame from photo, clock and music, and forgets it.  **MemoryLab** carries a field with it that says what has
happened to the photo until now.  A process works on what the last one has left; what nobody works on goes back, slowly, to the photo as it
was.  All it shows are the photos' own colours.

**The processes** (slot A of `labActs()`; an act lasts about 26 s with music, 48 s in silence):

| | what happens | what a hit does | by what |
|---|---|---|---|
| rivers | rain runs together, carves the photo -- its brightness is the land -- and carries its colours down | wets a place | shallow water between virtual pipes; the current cuts, pigment travels with the water |
| frost | ice grows in ferns and stars, shows the photo pale and broken, melts where it is oldest, and new ice finds room there | sets a germ | a phase field with its warmth (Kobayashi), six or four axes |
| moss | the photo below grows over the one on top in cushions or leaves, dies back from its oldest part and comes again | sets a germ | a front that prefers dark places and grows old |
| marble | drops of both photos spread in rings; then a comb or turns are drawn through them | a drop, a stroke | the exact maps of marbling, one step at a time |
| sand | the wind blows the photo into ripples that wander, split and join | loosens a place | a wave equation of crests (Swift and Hohenberg) |
| fire | the paper glimmers away and lets the photo below through; what has burnt rests, then burns back: rings of the two run after each other | lights a place | heat that spreads, an ember, a rest (an excitable medium) |
| tide | waves wash over it, smooth what stands and leave the photo that did not lie there, the next one the other again | -- (the waves have a clock of their own) | an edge that runs up and back, foam that stays |
| skin | spots, corals or mazes of the photo below break out, as fine as the photo is there | a germ; once the skin stands, it clears a place, and that closes again | reaction and diffusion (Gray and Scott) whose stride follows the photo's detail |
| cracks | cracks run, the pieces turn, tilt and drift apart; lacquer in the photo's brightest colour joins them; they close, and others run (21 s) | a crack, later the lacquer | the way a crack still has to run, passed on from cell to cell |
| threads | threads find their own ways, meet in nets, carry the colours along | new threads; once the net stands, it tears a place, and a new net forms there | a slime mould (Physarum), one tip to a cell |
| stream | the photo below rises as a relief, and the colours of the one on top run around its shapes and home again | wets a place | the matter follows the turned slope of the light of the photo below |

The other three slots are the view (the whole photo, near by, a land under a tilted camera, turned, a scope of three to ten petals, a lattice of
three mirrors), the light (raking, soft, wet, a lantern, grazing) and the order of the places a hit works at (the photo's edges, a line, a
ring, the rim, two poles, the score: from left to right, as high as the tune).  A hundred variants stand behind each class.  A third of the
acts -- never two in a row, never more than four apart -- begin with a healing edge that goes over the canvas in five seconds and brings the photo back; the others begin on what is there.

**The field.**  One state pass (`// @state 1920 721 240 32`): six tiles of 640 x 360 cells and one row of numbers.  A tile is the whole canvas.
*Matter*: where the colours of a cell come from, the relief, the water.  *Cover*: cushions, their age, what is burnt away, paint.  *Pigment*: the
colour that water and threads carry.  Two tiles for the process at work.  *Light*: the height of everything, its slope, and how much light the
heights around let through.  Matter, cover and pigment go on from act to act, and each heals by itself: the colours swim home (22 s), the relief
sinks (40 s), water dries (3 s), pigment fades (16 s), the cover gives way from its edges.

The row of numbers holds what a shader cannot remember otherwise: the process at work and its age; the camera, its zoom, its tilt and the mirrors
on springs, so that one view becomes the next without a cut; the lamp; the last eight hits and the last eight great ones with their places.

**Steps.**  240 a second of the scene's clock, shown between the last two (`stateFrac`), so a video export walks like the program on the screen.
At 30, 60 and
120 frames a second one walk shows the same acts, views and stages at the same times; the details of what has grown differ, because a hit falls into
another step.  At 30 frames a second eight steps fall on a frame, the most `stepState()` allows for a field of this size; below that the lab runs slower, it does not
jump.

**What music does.**  A hit sets something at one place, never anything on the whole picture; it needs half a second or longer to come up, and the
great ones stand at least 1.1 s apart.  Great are the kicks; where the snare plays alone, one of its hits every 2.4 s.  Ice, moss and fire are set where they do
not stand yet.  Without hits a clock of the lab's own sets them every 1.6 to 3.2 s: a drone gets germs as well.
The swell sets the pace, the chord turns slope, wind and waves within seconds, the tune says how high the places lie in one of the orders.  The chords' mood (`audioValence`
through a follower of 3 s) chooses the species: dark, the skin is spots and worms, ice grows in plates, the net has wide meshes; bright, the skin joins to corals and nets, ice
branches finer, the meshes are small.  All four kinds of skin were looked at with the mood held at both ends: nothing dies out.
The camera hears nothing.

**What it took** -- each of these was seen on contact sheets or found by a trace of the picture's change from frame to frame:

* *Mirrors that come into the frame.*  A petal scope is the whole photo with its mirrors out of sight, so a view can become another one by letting
  them come in.  The camera keeps what the frame sees on the canvas; when a mirror touched the frame's corner that box began to move from one frame
  to the next, five times the change around it.  The box is taken for eight places of the mirrors at once, each four percent further out, and averaged.
* *Things that change only while nobody sees them*: the number of petals, the kind of triangle.  Changed out of sight, the number still moved the picture
  fourfold in one frame: the distance at which the mirrors meet depends on it.  It is rescaled in the same step.
* *The last moment of a process.*  Its look faded with the act, its field did not: pieces jumped back over an open crack, the ice was gone within half
  a second, the tide's last wave dissolved into the first photo.  Now the look is scaled by the act wherever it moves a place, ice melts from its
  edges in two seconds, and what the last wave has brought stays.
* *A direction that turned slowly* let the tide's first wave sweep over the picture like the hand of a clock.  In the first step of a process it is set at once.
* *What is carried step by step loses its edges, or gains false ones.*  Marbled borders blurred with linear reads and grew ripples with cubic ones.  Catmull-Rom,
  clamped to the four cells around the place, keeps them; a drop is not advected at all: its rim is computed.
* *The eye wants a slow look.*  Skin and threads are shown through a follower of 0.3 s; the ember is a rim that breathes, not one that sparkles; foam was knitted
  wool, then a mosaic, until it had fine bubbles on a smooth body.
* *What had grown stood still.*  A measure of the share of the frame that differs from the bare photo, second by second, showed what three-minute sheets had not: the
  fire died out on bright photos (20 to 30 % burnt, then nothing for eight seconds), ice and moss covered the frame after 12 s and stood there for ten more; skin and
  threads were a wallpaper for the rest of the act, and hits did nothing to them any more.  Now each goes on: old ice melts, old moss dies wherever it is, what has burnt
  burns back, a hit clears the skin and tears the net, cracks close and others run.  The fire takes the light and dark around a place, not the brightness of the
  photo.  Next to nothing on the photo: 23 -> 8 % and 15 -> 10 % of the time in two walks of five minutes.
* *A breakbeat has few kicks.*  Great hits came from the kick and the clock alone, and the clock is still while the snare plays: gaps of up to 26 s without a germ, 77 % of the
  time in gaps over three seconds; now 4.6 s and 6 %.
* *A photo that flows along its own contours does not change*: the colour is the same along them, that is what a contour is.  The stream showed next to nothing on a plain
  photo until it took the second photo's contours and raised its light as a relief: now plain photos are its best.
* *A canvas the second photo covers hid the next process.*  Rivers, frost and skin worked on the first photo only, so after a tide or a fire they were a faint relief for up to a
  hundred seconds.  Now every process works on the photo that lies on top, whichever it is, and brings up the one below; paint, cushions and burnt places each turn it over (`topOf()`).
* *The first frame* read the step before the seed, which nobody had written.  Right after the seed the picture takes the new state alone.

**Tried and dropped.**  Leaves that each show a piece of their own of the second photo: they looked more like leaves, and the photo fell to pieces.  Strokes through
the marbling of 1.8 s that overlapped: two at once tore the lines; a stroke takes 1.05 s now, less than the way between two great hits, so one works at a time.
Threads whose tips die where they have no room: the net thinned out in every crowd; a tip keeps its cell now and turns.  Light on running water from two smooth
wave fields: stains; it is streaks along the current now.  High relief (ice 4.0, skin 5, sand 2.1 cells): handsome in the light, but the photo was gone under it; ice 1.3, skin 3, sand 1.15.
A burnt hole seven cells deep: its wall showed as stripes in the land view; three.  A skin that comes to rest: after ten seconds it was a wallpaper; its kind
now goes to and fro in slow waves, so holes close and open and mazes join.

**Measured.**

In the harness only (640 x 360, 30 frames a second, `voiceP` 0), one variant and one run each, and before the change to the photo on top: frost, moss, fire, stream, cracks, skin and
threads alone, a frame against the change around it at most 1.1 to 1.6 times once the brightness of the whole picture is taken out (that is `finish()` following `audioLevel`), a tile's
brightness up and down again at most 1.1 to 4.1 grey levels.  After that change one free walk of 210 s: 1.7 times, tiles 3.6 at p99.9 but 17.5 at most; where and why was not looked into.

**Cost.**  In the harness at 2880 x 1620, before the change to the photo on top: state 0.13 to 0.19 ms and picture 0.42 to 0.65 ms a frame (the five labs of (111) in the program: 1.3 to 1.7 ms).  The program is long: the driver needs about 7 s of processor time for it (the five labs of (111) 1.1 to 1.5 s, ChainLab2D far more), of which the control
row takes a third.

**The modulation** (`ShaderModScan`) finds nothing to move in it: `--modslots` lists no constant.  The two it had found cropped the trial picture.

**Not covered.**  The bench in the program (`jump_screen.py`), exports, GPU time in the program, a long run alone, contact sheets of all processes after the last changes, the voices' roles, and the
self test and the static checks after the last changes of the shader (only its format was checked).

### One picture for a whole piece -- a study

*The wish* (proposal A3): over ten to sixty minutes one single picture comes into being instead of many that change.  Every section adds a layer, its place on the canvas
follows the form of the piece, and the end shows the whole.

**What the engine does today** (read in the code, not assumed):

* A scene that is alone in its preset is never set back (83): `SceneScheduler` rolls new times and lets it run on.  Its field lives as long as the preset.
* In a mixed preset every visit begins with the seed step (`m_stateReset` in `EffectShader::resetParameters()`), new knobs and `sceneTime` 0.  The field's textures
  outlive the visit; only the seed overwrites them.
* A shader knows the section's number (`audioSectionId`, eight are remembered), its age and how familiar it is.  It is not told that another piece has begun --
  `RenderPipeline::newSong()` reaches the scheduler and the chain walk, no uniform -- nor how long the piece is or how much of it is over.
* What the music did while a scene was away leaves no trace that reaches back further than the 90 s of the self-similarity texture.

**What works within that: OnePicture** (`Scene2D/OnePicture.frag`), and it is built.  Every section plants a patch on the canvas.  The patch grows from its seed as a
front (the eikonal equation, solved upwind, one step in a sixtieth of a second), slower and faster by the place, in crystals face by face; a cell keeps the
photo's colour of the moment the front reached it, and with it how far the front had come, when, and after how many hits.  From these the picture draws the
patch in the manner of its section: a pane of glass, agate, crystals, scales, brush strokes, an engraving, a mosaic, a weave.  A great hit leaves a ring, as a year does in
a tree, and sets a bud before the front.  A new section begins where the last one grows, in the direction the chord gives; one that returns, beside its first patch and in the same
manner.  The photo goes on changing on the bare ground only.  The camera stays near the edge that grows for 25 s of every 46 and shows the whole for the rest.
The front takes the pace that fills the canvas in the time the knob gives; when it is full, a new patch may cover one of the oldest.  Three seconds of silence end the picture:
the camera shows all of it, and when the music comes back the canvas is washed clean.

In the mixed presets this is a picture for one visit of 2 to 4.5 minutes (`paceP` 0 .. 0.25).  Alone in its preset it is one picture for a whole piece: `Presets/OnePicture.xml`
(`paceP` 0.35 .. 0.65: the canvas is two thirds full after 3.5 to 5.5 minutes and full after 7 to 11), hidden, started with `-c OnePicture`.  Whether it gets
a place in the menu is a decision for the user.

What that took:

* *Clusters of tiny patches* sat in the oldest ones.  Whether a patch might cover others hung on the measured share of the canvas, which stood right at its threshold once nothing bare
  was left: allowed, forbidden, allowed, and every ban ended a patch.  Now a patch knows from its planting on whether it may, and an old patch becomes free as a whole.
* *The edge that grows* was a staircase of cells, the one place where the camera looks.  Towards bare ground the picture now takes the front itself: a plane through the
  patch's cells says how far it still is, so the rim is smooth and moves between the cells.
* *Bright dots along dark borders*: a linear read next to the border mixes in the neighbour's colour.  On the border the cell counts alone, and bare cells follow the photo, so the front
  has its colours before it arrives.
* Buds anywhere on free ground looked like measles; they stand some twenty cells before the front now.

In the harness at 2880 x 1620: state 0.038 ms and picture 0.108 ms a frame; 180 s of beat music: a tile's brightness up and down again 0.8 grey levels at p99, 1.3 at p99.9.  Not run in
the program: the bench, a whole piece, half an hour.

**What chapters in a mixed programme would need** -- the picture begins, other scenes follow, it comes back and has grown.  None of this is made; it is C++:

1. `keep` as a word of the `// @state` line: `EffectShader::resetParameters()` leaves the field alone if it exists and the piece is the same (about ten lines).  The scene keeps its seed
   and its knobs in its own row of numbers already.
2. Two uniforms: `audioSongAge` (seconds since `newSong()`) and `audioSongPos` (0 .. 1, -1 unknown; an export knows the length of its file, live playback only what the
   player tells).  With them a new piece without a silence before it gets a clean canvas too, and the pace of the front can aim at the end.
3. A log of the sections (32 numbers: section, beginning, mean swell, chord), so that the scene draws what it has missed as a time lapse of 6 to 10 s when it returns.  The alternative, to go on
   stepping the field off the screen, costs 0.038 ms a frame all the time and holds 59 MB.
4. A planner after the model of `VoyagePlanner`: the first visit within the first two minutes of a piece, returns with every second or third new section, at least three minutes apart, for
   40 to 90 s, past the memory that keeps a scene from coming back; the last chapter, the whole, when `audioSongPos` passes 0.93 or `audioFadeOut` begins.

A limit to know: `stateFrame` is a float and stands still after 2^24 steps, 77 hours at 60 a second (MemoryLab: 19 at 240); no preset runs a scene that long without setting it back, except one
that holds it alone.

**Other canvases thought of**: rings of a tree (one centre, so every section lies around the one before: the form of the piece is there, the photos are bent beyond recognition); a landscape that
is built from left to right (the place says when, but nothing ever comes back to a place); a plant (branches as sections; most of the canvas stays empty).  The patchwork won, because every
patch shows its photo, a returning section has a neighbourhood, and the whole is a picture at any time.

## Worlds of the laboratory (KaleidoPlanetFlight)

A plain Scene2D scene, no state: analytic balls, no marching.  The eye flies straight along z and looks about 43 degrees aside, so a world comes up as a small crescent far ahead, passes
close by and leaves while the next one is large already.  `worldAt(k)` makes world k from its number alone: eight kinds in turn (icosahedron, rosette, ice, octahedron, mosaic, marble,
gas, tetrahedron), the photo of the slot and the next one by turns.  Six are looked at, near to far, each laid behind what is there (`behind()`); the loop ends where nothing shines through.

* **No pole and no seam**: a place on a ball is a direction.  Mirrors fold it (`mirrorSolid()`, `mirrorWedge()`), plates and floes are cells of points in space, the gas giant's winds turn
  it round its axis in two turns that take over from each other, so nothing winds up.
* **Nothing pops**: the farthest world grows from a point (`born`), a world is given up 1.15 gaps behind the eye, out of sight with rings and moon.  The first version had both wrong by
  reading: the growth was always 1, and a near world was dropped while its limb still showed.
* **Room**: worlds with rings are never neighbours and their rings end at 1.85 radii; a world with a moon stands so far aside that the moon passes beside the eye, never through it.  A moon
  may still cut the rings of the next world; the order of drawing is fixed there, so it does not jump.
* **Light**: one sun for all (`sunP`); the relief is a second look at the surface a little further towards the sun; moon and rings throw soft shadows from formulas.

In the harness at 2880 x 1620: 0.66 and 0.79 ms a frame at two places.  Jump run at 30 a second and the fastest pace: silence 120 s, worst step 1.0 times its surroundings; beat music 200 s, 1.9 times at one
hit (1.5 without the whole brightness).  A tile's brightness up and down again: 1.8 grey levels at p99.9 in silence, 9.9 with the beat, which is the kick and the voices' light.
