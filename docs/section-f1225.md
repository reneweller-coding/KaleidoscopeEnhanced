## 25.12.2026 (F): scenes with models of their own, after subjects that were silhouettes before

The second package of the kind described in the section of package E: the subject of an older flat scene, built anew as a large, dark place with
one real model, haze, small lights and a slow camera.  Every scene has a name of its own; the older one stays until the user decides.  The models
are this project's own designs, built like the rest of the workshop (`Tools/workshop/`).

| scene | in place of | models | triangles | drawn | files |
|---|---|---|---|---|---|
| **LanternWheels** | FerrisWheelNight | WheelSpokes, WheelCabins (`fair.py`) | 24,784 + 4,072 | 48 times: three wheels of sixteen pairs | 3.8 + 1.6 MB |
| **FlapCanyon** | SplitFlapDepartureBoard | FlapPanel (`flaps.py`) | 6,456 | 270 panels, 3,240 modules | 1.4 MB |
| **PatchHall** | ModularSynthPatchbay | SynthRack, SynthCables (`synth.py`) | 22,624 + 7,168 | 60 racks, up to 480 cables | 3.3 + 0.4 MB |
| **MarbleSpiral** | MarbleRunTrack | RunTrack, RunColumn (`marbles.py`) | 3,696 + 4,512 | 192 pieces of track, 12 segments of the column | 0.5 + 1.4 MB |
| **FoldingRings** | KaleidocycleFold | FoldLink (`folds.py`) | 5,616 | 240 links: up to 14 rings, or 4 times 3 nested ones | 0.9 MB |
| **SilverShoal** | BaitBallVortex | SilverSchool, HumpbackLight (`shoal.py`) | 11,392 + 14,620 | 72 schools of 64 fish and 48 specks; the whale once | 0.4 + 2.5 MB |
| **FireflyGrove** | BambooGroveWind | GroveCulms, GroveFloor (`grove.py`) | 23,950 + 5,028 | 72 pieces of the grove, 36 of them again as the reflection | 5.0 + 7.2 MB |

**LanternWheels.**  Three wheels of 210 m stand in the sea before a coast at night; the camera passes over the water, along a rim, through the
hubs, between the spokes or looks up from the pier.

* One file holds two of the thirty-two spokes with their piece of rim, rings, hub and lamps; sixteen instances make a wheel.  The frame (legs,
  bearings, pier) lies in the same file 120 m in front, and only one instance a wheel keeps it.  The cabins are the second model and hang upright.
* A lamp is a disc of eight corners, two millimetres wide in the file, whose corners' normals say where they belong.  The vertex shader opens it
  towards the eye and never lets it get smaller than about a pixel, so the thousands of lamps do not flicker in the distance.
* The figure the lamps draw (rings, petals, spirals, the spectrum as a flower) is one function of the place on the wheel that stands in both
  stages; the haze round the wheel and the reflection in the water read the same function in the wheel's plane.
* The photo is in the windows of the cabins.

**FlapCanyon.**  Walls of split-flap modules, as a canyon, a tunnel or an arena, on whose cards the photo is printed.

* A panel has four by three modules; the card that turns lies 10 m in front of the board in the file, which is how the vertex shader knows it.
* What a module shows is a number: the picture of the next wave on the upper card and on the back of the falling one, that of the last wave on
  the lower card and on its front.  Four pictures take turns: over the whole wall, in fields, panel by panel, as lozenges.  Every two bars a wave
  starts (`audioPhrasePos`; the scene's own clock and `sceneAdvance` carry it on where no beat is known).  Four waves make a phrase, so the
  phrase's wrap changes neither the wave's number nor its place.
* The next photo comes module by module: `photo()` in the fragment shader and the lift in the vertex shader compute the same share from
  `interpolation` and the module's lateness.
* The floor's mirror takes the wall as straight from the point it is seen at.  Finding the winding wall by iteration jumped between two
  solutions and drew hard curved edges on the floor.
* In a housing whose bevel is wider than the frame that is left, the outline and the hole cross and the ear clipping closes the opening with a
  triangle; the housing's bevel is therefore 5 mm.

**PatchHall.**  A modular synthesiser as large as a cathedral: racks as the walls of a hall that lean together overhead, or as the floor of a
valley.  No make, no word, no sign.

* `python Tools/workshop/synth.py` prints the places of the knobs and the jacks as constants for the shaders; after a change of the rack they
  have to be copied over, or the knobs turn round the wrong axes and the plugs miss their holes.
* The knobs lie 30 m in front of the rack in the file; the vertex shader finds the nearest axis in the list and turns them.  The angle is one
  function in both stages, for the ring of lamps round a large knob is lit as far as the knob is turned.
* A cable is a straight tube in the file.  The vertex shader hangs it as a Bezier curve that sags from a jack of its rack to one of a rack
  nearby, a plug at each end stays straight.  The racks lie between corners they share with their neighbours, so no gap opens where the hall winds.
* The camera's way is a function of the place along the hall alone.  So a cable knows where the camera will pass: it finds its closest point and
  is pushed aside there in one bow.  Pushing every point for itself made kinks.
* From 3.5 m inwards a cable's radius shrinks with its distance, so none becomes a wall before the eye; its light is a thin thread from near by
  and fills the whole cable from afar.
* Every module is a band of the spectrum (jacks, meters, lamps, the curve on the screen).  A light leaves through the cables on every beat.

**MarbleSpiral.**  Brass rails in the dark, balls of glass with a light in them: three spirals round a column clad in enamel (the photo), or a
braid of seven tracks with corkscrews round the way through open space.

* One piece of track of 8 m, its ball and its strut are one instance; `course()` gives the way of the balls, the rails follow it.
* The balls run two pieces a bar, plus a slow drift of their own.  When the bar's position falls from 1 to 0, every ball has taken the place of
  the next, so nothing jumps as long as all that hangs on `phase()` repeats with it: a ball's ribbon of glass turns one and a half times a piece,
  which is three whole turns a bar, and the colour belongs to the track, not to the ball.
* The second camera rides between two spirals of the same pitch, on a third one: so it never crosses a track.
* Metal only looks like metal if what it mirrors has a dark and a bright side: `world()` is the photo all round, dark below, bright above.

**FoldingRings.**  Kaleidocycles as large as houses: rings of tetrahedra, hinged at two opposite edges, that turn inside out without end.  A tunnel
of rings, rings in rings, or columns.

* The motion is exact, not posed.  All hinges lie in planes through the ring's axis, and these planes are mirrors; a link stays rigid when
  tan(t0) * tan(t1) = -cos(2 pi / N), which gives both radii in closed form (`place()`).  Checked by calculation: the edges keep their lengths to
  1e-16, and with hinges 0.9 times as long as the distance between them no two links meet for N = 8 and more.
* Rings of 8, 20 and 32 links lie one inside the other and never touch, whatever their phases.
* A full turn takes one phrase, so the phrase's wrap changes nothing; the slow turning of its own carries on where no beat is known.
* Odd links are the mirror images of the even ones, and the photo in the glass depends on the distance along the hinge alone: the picture is
  mirrored at every hinge, the ring is a kaleidoscope whose mirrors move.  The bands of the spectrum keep the same symmetry.

**SilverShoal.**  4,608 fish round a humpback, as a ball that turns, from its hollow middle, or as a tunnel that swims along.

* `swim()` gives a fish's place from its random numbers and the time alone; its direction is the difference of two moments.  The fish keep clear
  of the nearest point of the whale's back by a smooth law (`sqrt(r * r + 13)`), so none passes through her and none jumps.
* The whale is the workshop's humpback with a ninth of its triangles: `Light` in `shoal.py` takes every grid with fewer points and keeps the
  normals of the fine one.  Any other model of the workshop can be thinned out the same way.
* The fish have no texture; back, flank, belly, eye and the small lights along the side are functions of the place on the body.
* In the tunnel the fish wrap 52 m ahead; the shader hides them from 49 m on, so none is seen to appear.

**FireflyGrove.**  A still stream through a grove of giant bamboo at night: a light in the mist at its end, the grove mirrored in the water, 2,880
fireflies.

* The water is no surface.  Four of the eight columns of the floor are drawn once more upside down; the fragment shader throws away what of the
  floor lies under the water and what of the image would stand above it.  Everything below the horizon that is seen in a gap of the floor is
  therefore the reflection, which then gets its ripples and the haze over the water.
* The floor is flat in the file; `land()` bends it into banks, and everything with a foot (culms, ferns, stones, fireflies) stands on the same
  function.  All of it is laid out beside the stream's middle, so the camera needs no way of its own round the culms.
* The fireflies start each for itself; `accord()` draws their phases together within about twenty seconds and lets them fall apart again.  In step
  their light is a wave that runs up the stream with every other beat, never a flash of the whole picture, and the same `pulse()` lights the mist
  and what stands near the ground.
* The photo is thrown on the culms along the stream, so the pieces on culms at different distances join to one picture.  `showP` says how strong.
* The leaves of one colour share one speck of the texture (`sheets()` in `grove.py`): the file's 1,963 leaves cost no room in it, and a leaf's code in the
  own light's place stays exact at every distance.
