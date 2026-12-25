## 25.12.2026 (E): two machines -- a particle detector as a rose window, and a wind farm in a sea of fog

The scenes that draw a thing of this world as a silhouette do not fit the others in style, the user said on 25.12.; with a real model, large,
dark, with haze and small lights like the ships' scenes, the same subjects are welcome.  These are the first two of that kind.  Both models are
this project's own designs (`Tools/workshop/machines.py`, `detector.py`), computed like the rest of the workshop.

| scene | models | triangles | drawn | files |
|---|---|---|---|---|
| **CollisionCathedral** | DetectorSector, CavernBay | 21,432 + 16,526 | 12 times each: twelve sectors, twelve bays | 4.4 + 5.8 MB |
| **WindHarvest** | TurbineTower, TurbineRotor | 8,940 + 6,063 | 72 times each | 3.6 + 1.0 MB |

**CollisionCathedral.**  A detector of twelve equal sectors stands open at the end of a cavern: petals of silicon round the beam's pipe, a ring
of crystals, brass cells with milky windows, the coil, three rings of red iron with chambers and cables between them.

* One sector is drawn twelve times and turned by its number; the hall is one bay in a row.  The end wall is part of the bay's file, 60 m
  off, and only the first instance keeps it.
* **The tracks are geometry.**  Twelve ribbons of forty pieces lie in the sector's file, in a plane where no part of the machine is.  The
  vertex shader recognises them by that plane, lays them along the helices of a collision and turns them to the eye.  So a track costs no
  pixel but its own, passes behind the machine's parts where it should, and is smooth (the engine's multisampling, see
  below).
* Three collisions are under way at a time: the last beat's, the one before, and one of a slow clock of its own that takes over in calm
  music, where no beat is known.  With one collision in 3.6 s on that clock, four of twelve pictures over a quiet piece showed an empty
  middle; now its two pairs of tracks take turns, half a turn apart, and there is always something under way.
* The twelve sectors are the twelve pitch classes: their tracks and the lamps in their chambers.  The cells in the bowl are the spectrum,
  the bass outside; where a track ends, the cells round its end light up.
* `aim()` and `collision()` stand in both stages, for the vertex shader bends the tracks and the fragment shader lights the cells they
  end in.  Every number the two share is a `const` at file scope with the same name in both: a literal changed in one file alone would lead
  the lit cells away from their tracks.

**WindHarvest.**  Seventy-two turbines, 140 m to the hub, in a sea of fog or in the sea, by the moon, in the last light of the day or at sunrise.

* Every tower and every turning blade throws a shadow over the fog, and the beacons light it red.  Both are worked out per pixel: a shadow
  needs only where the light's ray meets the rotor's plane and the angle there.
* On every beat one row of beacons flashes and dyes the fog red, on the next the row behind it; over a drone, whose bar stands still, a row
  in 1.75 seconds.  First a smooth wave ran through the rows, one a bar: pretty, but no flash fell on a beat, and the scene stood at the
  bottom of the catalogue's reactivity (rank 0.02).  The rotors turn with `sceneAdvance`, so music with more in it turns them faster, never
  by a jump.
* The lamps at the tips of the blades and half way up the towers and the lanterns at sea are the spectrum, every lane of the farm a band,
  the bass on one side; the towns under the fog are bands too.  In silence all of it only glimmers.  The reactivity
  was not measured again after this change.
* The fog is a height field with a soft skin: up to seventeen long steps to the first crest, two of Newton's to the skin itself, sixteen
  slices through the vapour behind it, its height worked out for every second one.
* The puffs of the fog and the thin cloud in the sky come from a noise on a lattice of *triangles* (`roundNoise()`): its slope is as cheap as
  that of the noise on squares, and nothing lines up with the axes.  On squares the near fog lay in rows and the clouds ended in blobs.
* **Rings in the fog.**  Fine concentric lines ran over its near slopes.  Neither more of Newton's steps nor a stronger filter of the waves
  took them away; thinner slices only made them finer.  The crease between two puffs was the cause: there the slope turns over within a
  few centimetres, and with it the light, so every slice that passed a crease brought a step.  The crease is as wide as a slice now
  (`root` in `crest()`), and the lines are gone at the old cost.

* **What is narrower than a pixel.**  By the moon a far tower is three pixels wide, and the light falls on less than one of them: that strip
  broke up into a row of dots, and each step of the camera moved them.  Four things together ended it: the normal is taken where the
  triangle covers the pixel (`centroid in`), for beyond a triangle's edge it points anywhere; the inner faces are dropped and the near
  plane lies at two metres, so a tower's back no longer shows through its front far away; the light fades on a surface that is seen
  edge-on, where it would be thinner than a pixel; and the small things on a nacelle's roof sink into it between 600 and 900 metres.  A
  wider highlight, the remedy that calmed the detector (`turn` in its shader: how far the surface turns within a pixel), made it worse
  here: the light grew wider than the blade, and its edge blinked instead.
* **Its time.**  Lamps, shadows and reflections went over all seventy-two turbines, three times for every pixel.  `beside()` names those
  that can matter for a line over the ground: the two next to it in every row it crosses, or in every column if it runs rather that way
  (the towers stand up to 60 m from their place in the grid, and still none nearer than 120 m is missed); `stretch()` leaves out the rows
  the line does not reach, for no lamp shows from behind the fog's surface, and no shadow comes farther than the light is steep.  The
  search for the first crest takes steps of ten metres at least: seen from below, every pixel of the sky had taken seventeen of them over
  forty metres.  The sky is worked out only where neither fog nor water hides it.  Each step was compared with the one before in the same
  views: water and sky differ by two levels of 255 at most, the fog by 1.5 in the mean (its red light comes from the nine nearest beacons
  only, and its noise takes its slopes from two parabolas instead of cosine and sine).
  Noise worked out per pixel: from above 51 -> 38 calls, along a lane 39 -> 29, from below 67 -> about 20, at sea 5 -> 1.  The scene alone,
  seen from above at 2880 x 1620, went from 6.5 to 2.7 ms in one turn at the card, under foreign load, so only the ratio counts.
* Under the fog the foundations fold away (`DEEP`): a quarter of the tower's triangles that nobody can see.

**The bench** (`Tools/workshop/bench.py`) learned to paint light.  A lamp close to a wall cannot be computed per pixel for sixty lamps, and
the hall needs them.

* `rays.py` casts rays at the model with Embree, the library Blender brings along (`embree4.dll`, by `ctypes`; about 7.5 million rays a second
  on one thread).  For every texel `bake()` works out how much light of the object's `lamps` gets there past everything else, with one
  bounce, and stores its root in the *alpha* of the base colour; the blue of the normal map, which the shader can compute from the other two,
  holds the share of the points in `eyes` that a place sees: the shadow of the light in the middle, soft, for nothing.
* A base colour with alpha is written as WebP (`EXT_texture_webp`; the loader reads it since the first model packs), a JPEG has none.
* `part( fine=, group=, casts= )` gives a part more or less paint than its size would get, and says whose shade falls on whom.
* Objects without lamps come out as before, byte for byte: MetronomeRod, Candle, Domino, RackCabinet and CompassJelly built with the old
  bench and with the new one have the same SHA-1.

**The edges of all 3D scenes.**  The engine draws them into a target with four samples a pixel, and still the edges came out of an export as
stairs.  OpenGL starts with `GL_MULTISAMPLE` on, but every QPainter without the antialiasing hint switches it off and leaves it so (the
window's overlays, the fade between two presets, an export's status line), and nothing switched it on again.  `ensureMsaaTargets()` does
now, before every 3D draw.  The same eighteen clips with the program before and after: in every one fewer pixels blink from frame to frame
(CloudHarbour 8.7 -> 3.4 of 10,000, ChartRoom 211 -> 143, ParticleGalaxy 702 -> 523, CollisionCathedral 307 -> 228), the picture is as bright
as before (within 1 %; NebulaCloud, made of points, 3.5 % darker), and the time is the same (scene alone at 2880 x 1620: ChartRoom 3.91 ->
3.83 ms, CloudHarbour 4.09 -> 3.80, SleeperHold 2.73 -> 2.65).

**Measured**: the whole frame at 1920 x 1080 takes 0.42 ms with CollisionCathedral and about 1.05 ms with WindHarvest (from the ratio above;
the version before the last clean-ups), where the median of the scenes with models is 0.57, ChartRoom stands at 1.98 and CloudHarbour at
2.20.  The continuity bench, with music and with the event piece, found no jump, no stepping and no flicker; it ran on the shaders before
the row of beacons per beat and the lamps at the blades' tips.

**Looked at**: twelve moments of eight wind farm entries and of all seven of the detector in the running program, the ninth (the nacelle over the
moonlit sea) only in a preview on the processor. Tried and dropped: a pale sunrise (the automatic exposure turned the bright sky down until the sun
was a grey disc; now sky and water are dark, the disc is golden and has a corona); an even haze in the hall (it lifted the blacks to 0.10-0.15 of
white, where the ships' scenes have 0.00-0.07; now the air thickens with the square of the distance, and near things stay crisp); white lamps in the
racks along the hall (they drew the eye away from the machine).

## 25.12.2026 (E, second pair): a bridge as a harp, a flotilla of balloons

| scene | models | triangles | drawn | files |
|---|---|---|---|---|
| **FogHarp** | BridgeTower, BridgeBay | 19,968 + 2,376 | 90 times: six towers, the bays before and behind the camera | 5.1 + 2.0 MB |
| **EmberFlotilla** | HotAirBalloon, KarstTower | 11,848 + 18,770 | 48 balloons, eleven rocks | 1.6 + 4.7 MB |

Both stand over the sea of fog of WindHarvest, under its three skies, and are meant to replace SuspensionBridgeCables and HotAirBalloonDawn,
which are drawn from silhouettes; the old ones are still there.  Builders: `Tools/workshop/bridge.py`, `aloft.py`.

**FogHarp.**  A suspension bridge without an end; its towers stand 480 m apart, a hanger every 12 m.  The hangers are the strings of a harp:
the long ones beside the towers belong to the bass, the short ones in the middle of a span to the treble, and each shines from the roadway up
as far as its band is loud.  On the beat a light runs down the cables from the towers to the middle.

* One bay of the deck with its hangers and one piece of cable is in the file; the vertex shader puts the bays in a row and lifts every piece
  of cable to its place in the curve.
* The strings' light on the fog, the lamps along the cables and the traffic are worked out along the ray, without a triangle.

**EmberFlotilla.**  Forty-eight balloons on a jittered grid drift among towers of rock.  A balloon belongs to a pitch class, its burner glows
as loud as that sounds, and on every beat a quarter of the flotilla fires: the cloth shines from within like a lantern, and the fog below
catches it.  Six patterns of panels are drawn by the shader over the gores of one model; there are no people in the baskets.

**Looked at**: the four views of each under the three skies, on the processor (Mesa), with quiet and with loud music.  Not measured: GPU
time, continuity, the reaction to real music.

## 25.12.2026 (E, third pair): an orrery as large as a hall, and the inside of a music box

| scene | models | triangles | drawn | files |
|---|---|---|---|---|
| **BrassHeavens** | OrreryWheels, OrreryFrame | 83,578 + 35,088 | once | 9.8 + 6.9 MB |
| **PinnedMelody** | MusicBoxBarrel, MusicBoxWorks | 25,252 + 17,500 | once | 3.5 + 5.3 MB |

They are meant to replace OrreryBrass and MusicBoxCylinder; the old ones are still there.  Builders: `Tools/workshop/heavens.py`, `tune.py`.

**BrassHeavens.**  Eight geared wheels, one above the other, carry eight planets round a lamp that is the sun; two hoops, the ecliptic and the
horizon's ring stand round them, and all of it stands in a hall whose vault is painted with stars.  Every wheel lies in a storey of its own of
the model's file, so the vertex shader knows it by its height and turns it at its own pace; the blue pinions at the wheels' rims turn with
the ratio of the teeth, and their teeth lie between those of the wheel.

* The lamp is the only strong light.  A pixel asks for every planet and every wheel whether it stands in the way (a wheel is a rim, spokes and a
  hub, worked out as such), so the shadows of the spokes wander over the table.  The vault keeps no shadows: a planet's, sixty metres off,
  was a round, soft, dark spot there, and looked like a stain.
* Music: 64 lamps on the table's rim are the spectrum, the planets glow by pitch class, on the beat a wave of light runs outwards from the sun.

**PinnedMelody.**  A barrel of brass, twenty metres through, with 331 pins; a comb of 48 steel teeth, the bass on the left.  The pins are a tune
(broken chords, a bass, a melody; `score()` in `tune.py`), and the same table stands in the shader as bits.  So a tooth is bent up by exactly the pin that
one sees coming, slips off it, trembles and lights up in that moment.  How brightly a tooth glows is its band of the spectrum; the lamps in the
dark behind the works, out of focus, are the pitch classes.  The case's lid of walnut with a sun of brass stands open behind them (worked out, not
in the model).

* **Turned, not sawn.**  A ring of 17 m radius made as a plate puts a chart of 35 x 35 m on the sheet, empty in its middle: the frame had 28
  texels a unit and used 12 % of its sheet.  The same rings as bodies of revolution: 63 texels a unit, 60 % used.

**Looked at**: the four views of each, on the processor.  Not measured: GPU time, continuity, the reaction to real music.

## 25.12.2026 (E, fourth pair): a forest of kelp, and an observatory that opens to the stars

| scene | models | triangles | drawn | files |
|---|---|---|---|---|
| **KelpSanctum** | SilverFishRow, GiantKelp | 7,296 + 26,760 | 90 times: 2,160 fish, 90 plants | 6.6 MB |
| **StarAperture** | OpenDomeHall, HexEyeTelescope | 47,812 + 17,660 | once | 9.6 MB |

KelpSanctum is meant to replace BaitBallVortex, which is still there; the observatory is new.  Builders: `Tools/workshop/kelp.py`, `vault.py`.

**KelpSanctum.**  Three shoals of 720 fish wind through a forest of giant kelp, thirty-six metres high, by day, in the evening and by moonlight.  The
surface is seen from below as it is: a bright window straight above, a mirror of the dark beside it, both broken by the waves.

* Twenty-four fish lie side by side in the model, each painted differently; the vertex shader takes the row apart.  A fish's place in its shoal comes from
  the golden ratio, so they keep their distance without looking for each other, and all turn about the shoal's line at one pace.
* The plants' places are a table, thrown so that none stands in the shoals' way or in the camera's.
* A blade has eighteen rows of points from float to tip, a midrib, and rims that wave; its float is a pear.  The first version had eight rows, and close to
  the camera it was plainly a polygon.
* Music: the shoal is a spectrum from head to tail (a row of lights along every fish), on the beat a turn runs through it and flank after flank flashes,
  the kelp's floats glow by pitch class.

**StarAperture.**  The hall of an observatory by night: red lamps under the gallery, a telescope with a mirror of sixty hexagons, and a dome whose two
doors slide apart in the first fifteen seconds.  Then the Milky Way stands in the slit, or the moon, whose light falls as a shaft through the haze
and wanders over floor and ribs.

* Dome, doors and the telescope's tube lie in storeys of their own and are turned, slid and lifted by the vertex shader.
* The mirror is the instrument: the hexagons in a spiral, the bass in the middle, each as bright as its band, and a column of their light over it.

**Looked at**: both scenes in all four camera places, in a picture tool that runs the shaders on the processor; then the six scenes since the
second pair in twelve entries in the program itself, without an error in its log.  Not measured: the time on the graphics
card (in that tool KelpSanctum took about ten times as long as FogHarp: waves, shafts of light and floating specks for
every pixel), continuity between pictures, and
the reaction to real music.
