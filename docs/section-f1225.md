## 25.12.2026 (F): scenes with models of their own, after subjects that were silhouettes before

The second package of the kind described in the section of package E: the subject of an older flat scene, built anew as a large, dark place with
one real model, haze, small lights and a slow camera.  Every scene has a name of its own; the older one stays until the user decides.  The models
are this project's own designs, built like the rest of the workshop (`Tools/workshop/`).

| scene | in place of | models | triangles | drawn | files |
|---|---|---|---|---|---|
| **LanternWheels** | FerrisWheelNight | WheelSpokes, WheelCabins (`fair.py`) | 24,784 + 4,072 | 48 times: three wheels of sixteen pairs | 3.8 + 1.6 MB |
| **FlapCanyon** | SplitFlapDepartureBoard | FlapPanel (`flaps.py`) | 6,456 | 270 panels, 3,240 modules | 1.4 MB |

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
