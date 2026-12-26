## 26.12.2026 (NNN): the long route -- half an hour with one freighter

Once in some hours of show one freighter is followed from the berth she leaves to a foreign harbour and back, for about
half an hour.  She is a civil, unarmed carrier of cargo drums, the *Ottoline Dray*: a bow drum with ops decks and a
docking probe, a crew ring that turns for weight, a bare spine with 48 drums in eight open bays round it, six large
jump vanes and a six-sided drive block.  Everything in her story is a cargo ship, a tug, a dock, a station, a passage or
cargo.  Name, hull and places are this project's own.

### The ten scenes

| # | Scene | What one sees | What the music does (light only) |
|---|---|---|---|
| 1 | BerthParting | six hoses come loose, four mooring claws swing back, a gap opens between bow and seal | floodlights, windows, drums' lamps by bay |
| 2 | LongTow | four harbour tugs draw her out on lit lines, past the watcher: tugs, lines, bow, hull | each line one band, each bay one band |
| 3 | RingCorridor | a walk round the crew ring on a floor that climbs; late on the lamps turn amber: the jump is called | the ceiling's lamps, bay by bay |
| 4 | VaneUnfolding | the six vanes open like a flower, then light climbs in them | the vanes' cells |
| 5 | ThreadTheDark | the leap: the stars draw into one point, the point runs out into a thread, she hangs on it like a bead | the light that runs along the thread |
| 6 | BetweenStars | nowhere: a bend on which she meets herself, five times, each fainter | the bays; the folds behind |
| 7 | RingWaking | from the turning ring's own rim: the decks light one after another while the universe wheels | every section one band |
| 8 | TumblingHarbour | a station two kilometres long that turns end over end, its docks standing still on the axis | the towns' windows |
| 9 | CanStream | unloading: one drum every five seconds, pushed by sleds between the rails into a lit hold | drums' lamps, the hold's light |
| 10 | EmptyRibs | home, through the frame that held the cargo; one star ahead is the beacon | every bay's lamps |

Each has three entries (viewP 0..2: three places for the camera).  Between them stand, as many as the time asks for, five
entries of hers in older scenes (HullFlight, ShipFlyby, JumpArrival, DarkMass, RingPlaneCrossing) and scenes that show no
ship (`depart:*`, `way:*`, `arrive:*`: docks, a cabin, a chart room, a lantern feast).

### How it is planned (Source/VoyagePlanner.h)

* The attribute `route` of an entry: `route="4:Ship"` is the fourth of her own scenes, `route="5@0.55:Ship"` with the
  progress at which its event happens, `route="far:Ship"` one of hers that may stand between them.  It is a namespace of its own: no
  other journey uses these entries, and she takes no other ship's place in the stories.
* The plan has eighteen places (longPlan()).  Eight of her ten scenes must fit now -- the leap among them --, otherwise the
  route waits.  How many places between them are filled follows from the pace the show has had so far (its clock over the
  scenes shown): together they are to make thirty minutes.
* It comes in place of the next journey the dice begin, once it is due: 25 minutes after the start of the very first show, later
  `longRoute` hours after the last one (ini, default 4; 0: never; `KALEIDO_LONG_ROUTE` for one run).  The show since the
  last one is remembered with the ships' stories (`[stories]`, item `LongRoute:minutes`).  One that is left before its first
  leap counts as none and comes again after 25 minutes.
* Every scene of the route stands at least four fifths of its share of the half hour, 80 to 100 seconds (longStay()): the
  solo is no shorter, and what the music asks for before that is let go.  Without it, music that turns every half minute
  ended the tale in eleven minutes.  From then on the music has the same say as on every journey: it decides when the next
  scene comes.  A drop goes to a leap (scene 5 or the arrival after it) that lies at most three scenes ahead; from the berth it
  would throw away a third of the route, so there it changes nothing.
* It exists in SpaceAmbient, Cinematic, Ambient, Noir, Allround and Komplett.  The driving presets have some of the scenes singly
  and no route.
* Checked by the self test (`the long route`) and by Tools/check_schedule.py (rule "route").

### Slow, even, never still (after the first film, 26.12.2026)

The user watched the film of the whole route.  What turns was "super"; what travelled was not: it crept, hurried, then hung
still for seconds; a ship stopped in its pass and swung about a point at its stern; the tugs seemed to lie; a bright band
lay across the first landing field; the way round the ring flickered at some edges.  None of it was meant.

* **The scene's progress runs evenly from its first frame to its last.**  `sceneProgress` began with the solo's length rolled
  from the preset, was bent to the real one when the fade in was over, and stood at 1 for the whole fade out -- and most
  cameras travel with it.  Now the scheduler plans the solo when the fade in begins (`soloOf()`), tells the scene
  (`setStayIn( secs, fade )`), and the solo ends at the share of the way that leaves the rest to the fade out.  This holds
  for all 96 scenes with a progress, not only for ships.
* **The film had a fault of its own**: a hidden test preset in the working folder (`ZZMesh.xml`, never packaged) switched the
  review walk's fixed span of 25 seconds on for every preset, because all of them are parsed at the start and the span is one
  static value.  Whatever ran on the progress was through after 25 seconds and stood.  The scheduler that runs publishes the
  span on every tick now (`publishReview()`).
* **A scene that tells something tells it** (`tells()`: it runs on its progress and is no lab).  Over a drone a solo is divided by
  a timing scale of about 0.3: a pass of 90 seconds was planned for 300, and the next section of the music ended it after 80 --
  the ship had hardly come into the picture, a docking ended before she lay alongside.  Such a scene is no longer
  stretched (`timingOf()`), and in calm music what asks for a change before four fifths of its time is let go.
* **No predicted drop bends the progress of a scene with a model**, save the six in which something is made (`progressBuilds()`:
  put together, poured, launched).  There the progress is the way of a ship or of the eye: a freighter would
  race through the picture to be out in time for the drop, and hang at the edge when none came.
* **BerthParting, LongTow, JumpArrival, RingCorridor go by the scene's own clock** at one pace, for as long as somebody looks:
  she gathers way over half a minute and slides out at 1.6 metres a second; the tow comes past at 9; the watcher of the arrival
  goes round her once in some twenty minutes (it swung to and fro on a sine, and hung at every turn); the walk is 0.8 metres a
  second (1.2 before).  The arrival's three dumps are light now, and the speed runs out in one even curve.
* **RainPort's ships take their time**: one lifts off and one comes down over the whole of the scene; both were done after 40 seconds,
  and the field lay empty.
* **ShipFlyby's side is a roll of its own** (`dirP`).  It was made of `hueP`, which follows the music's key: a change of key swung the
  whole ship round where it was.  The crew ring turns there too, in the 17 entries whose ship has one; the place of each ring comes
  from the yard's own plan (`crew_ring()`).  Twelve entries of StarshipPlanetaryOrbit had the ring of another ship -- a slice of the
  hull turned instead --, or none; repaired.
* **Between two scenes of a journey only fades by light, focus, depth and mist** (`suitsJourney()`, 26 of the transitions): no
  cells, stripes, tiles, flying parts, round windows or grain, and no shatter on a drop.  The long route has a list of its own, which the rule must ask too.
* **An overlay that moves the picture leaves as soon as a model comes on.**  The rule stood, but the overlay is rolled a cycle
  ahead and stays over changes of the scene: FxPlaneFlight had folded RainPort's wet field along a band.  Over the long route
  only light and air lie (`isLightFx()`), and no mirrors.
* **The passage's bays are cut on the mitre.**  Each was five centimetres too long, so that its walls lay in the place of the next
  one's and flickered through them: 30 square metres in the file, now 0.4, all of it behind ribs.

### The models (Tools/shipyard/route.py)

Seven files, all with a fixed scale (Craft.frame), so the scenes know every place by heart:

* `HaulerOttolineDray`, `HaulerOttolineDrayEmpty` (1600 m to a unit).  The scenes move her parts by their place alone: the ring
  (crewRing), the vanes (vaneFold: everything beyond 81 m behind z = -463), the drums (drumOf: within 32 m of one of 48
  axes).  Whoever changes the hull keeps other parts out of these regions.
* `BerthLantryTwentySeven` (420 m), `HoldTolliversTurn` (640 m), `TugCorrieBell` (120 m): what moves lies 1000 m beside
  the rest, piece after piece, and is fetched by the vertex stage: claws, hoses (100 m of hose that the scene bends along a
  curve), her bow once more in finer detail; cranes and 48 sleds; the tow line.
* `PassageOttolineDray` (100 m): 40 degrees of the ring's inside, in metres round its axis; drawn three times.
* `StationTolliversTurn` (2600 m): the docks (|z| > 105 m within 420 m of the axis) do not turn.

### Numbers

* Planned shows (Tools/check_schedule.py, 14 h of silence and 7 h of the structure track, no violations): the first route
  after 47 to 109 minutes, then one every four and a half to five and a half hours; 30 to 32 minutes in SpaceAmbient, 36 to 41 in
  Cinematic, 36 to 38 in Allround.  Over the structure track, which has a drop every minute, 19 to 23 minutes: each drop
  near a leap takes up to three scenes away.
* Seven models, 84 MB together, all new names; they need a new model archive before a release
  (Tools/models_pending.txt).
* The jump bench (Tools/jump_screen.py, calm audio with every event, all thirty entries, 25 s each): no jump, no step, no
  flicker, no flat frame.  It found one fault, repaired: a camera 25 m from the crew ring, past which the lit windows
  flashed.  The ring turns once in forty seconds now in every scene, and no camera stands at its rim.
* A normal export (300 s of show at 24 pictures a second, 960x540, fresh shader cache) took 49 s and reported nothing.
* Not measured: the scenes' `gpuMs` (0.60 is an estimate; Tools/sync_scene_measures.py writes the real ones).
