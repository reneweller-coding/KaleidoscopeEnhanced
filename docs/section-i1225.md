
## 25.12.2026 (120): the scene as an instrument -- the voices of the music play its knobs and constants

The analyser knows the drums one by one, the tune, the chords, the timbre, the panorama and the form of a piece.  Counted
over the shaders and the presets' formulas, 134 of 2529 scenes used more than three of these (beside pace, loudness and
the colour of the key), and 533 used none.  At the same time the modulation ((74)) can move knobs and constants of 1907
of the 2136 flat scenes in at least four places without a jump, and moved them by chance.  So the places go to the music.

**Voices** (`Source/MusicPatch.h`, `Voices`).  What is heard, twenty-two values, each continuous and with a speed limit of
its own, in the piece's own range, and each with a measure of how alive it is just now.  Clear speech counts as silence, and
the user's reactivity setting scales them all:

| voice | with a beat | in calm music | speed |
|---|---|---|---|
| kick, snare, hat | the drum | a change of the harmony, a note that begins, a change of the timbre | fast (calm: medium) |
| melody | where the tune stands in its own range | the same | medium |
| fifths x, y; thirds x, y | the chord as a place on two circles, so that a chord that returns returns to its place | the same | medium |
| run-up | rises over the last bar and a half of a phrase, lets go at the change | -- | medium |
| timbre, rough, panorama, width, swell | in the piece's own range | the same | slow |
| phrase, build-up | the way through eight bars, the way toward a drop | -- | slow |
| bass | where the bass stands in its own range, if it is sure | the same | medium |
| layer 1 to 5 | how loud each layer of the sound is, learnt from its last forty seconds | the same, and first of all | slow |

**The audition** (`EffectShader::stepAudition()`).  What a constant does to the picture cannot be read from the source, so
it is measured: from the first second of an activation on the scene's own program draws itself tiny and out of sight (240 x
136) with one place moved a little up and a little down, and the two pictures are read four frames later without a stall.
`measure()` tells from them

- how much of the picture changes, over its own contrast;
- how far things move, in screen heights: the change along the picture's gradient, half of the change on edges is slower
  than this;
- whether that is one shift, turn or zoom of the whole picture.  The fit is a robust one (reweighted least squares over
  four unknowns), from near and from afar, with what stands still in front of the picture left out as a layer of its own: a
  photo that is zoomed behind rings that stand still is zoomed all the same, and an ordinary fit saw nothing of it.  What
  counts is the share of the change it explains times how much of the picture goes along;
- whether it is only light.

A second pair, moved as far as the music may ever go, tells whether the picture holds there, against a third picture at rest
of the same moment; a place that empties it goes half as far.  A bound that is drawn in that way glides, like the depth.  Later one place every two seconds is looked at again, every second time one that plays, for the photo and the
scene's own course change what it does.  What grows counts at once, what shrinks only little by little, and what the
measuring run has seen (below) counts from the start: a picture that was black for a moment does not open the way.

**Which places** (`Source/PlaceProbe.h`, `Tools/place_table.py`, `Engine/places.tsv`).  The scan of (74) reads the shader and
holds back whatever it cannot prove harmless: a noise's lattice, a tile's number, an angle.  That was a third of all
numbers, in some scenes every one that shapes the picture (ChainKaleidoTunnel: the six it offered belong to styles the
scene no longer has).  Now they are measured.  With `KALEIDO_PLACES=<file>` every number of a scene that no clock is
multiplied with becomes a uniform, a number that stands in several places one uniform, and out of sight (480 x 272) one of
them at a time is moved from one end of its way to the other in 12 to 128 steps, a step about as large as what the music
does in a frame at the most; at three moments of the scene with other knobs and another part of the piece, at five if it
has knobs that switch something.  A knob is moved over its whole range, for it is rolled anew each time.  `sweep()` says of
each

- **whether something jumps**: an area that changes in one step while the steps before and after change nothing within five
  texels of it.  Something fast does that too, so such a step is drawn again in eight parts, and the parts are judged like the
  steps: a bar that shoots across the picture changes other texels in each of them.  A jump is known to a sixteenth of a step.
  A number's way ends before it; a knob, whose range may hold several, keeps off each of them;
- **whether dots blink**: a spot of a few texels that stands out of everything round it and has nothing like it near by in
  the picture of the step before.  A star whose brightness is a number compared with a hash comes and goes that way, too
  small to be an area;
- **whether it is another picture every time**: a sixteenth of a step may not leave more than a third of the change (a
  number inside a hash).

What jumps nowhere may still be wrong, so the shader is compiled for the measuring run with handles (`Scan::rewrite()`):

- **seams**: `atan( y, x )` jumps by a whole turn left of the centre, and a pattern of twelve arms does not show it, one of
  12.4 arms does.  The handle moves the jump to the right of the centre; a picture that says something else then has a seam;
- **rounds**: a clock in `fract()`, `mod()`, `floor()` starts a new round at every whole number, and what it feeds has to end as
  it began.  The handle lets the shader write that value instead of a colour, so the clock can be driven to the end of the
  round (a secant search), and the picture three milliseconds before is compared with the one three milliseconds after;
- **what the program starts anew**: the beat, the bar, the phrase, the day, the circle of the melody, a new part.  Each is driven
  over its end, too.

Both also tell of the scene as it is, without any number moved (`place_table.py --faults`).

Then the numbers chosen for a scene are **proved** (`--prove`): all of them move together, as they do in the show, in four
directions at each moment, and at either end the seams and the rounds are looked at again.  Two edges of one ramp, each
harmless by itself, turn it inside out when they cross; a number that closes a cycle tears it.  If something happens, the
smallest set of places that makes it happen is searched; what takes part goes less far or stays, and the proof is run again
until nothing jumps.  The knobs stand in the proof as they stand in the show: rolled first, then moved in from the ends of
their range by the room the music and the drift need.

**3D scenes** have two stages with numbers.  Where the shape is computed in the vertex stage, a generator or a tessellation, the
corners' numbers take part (`v0.35` in the table); of a scene with a loaded model only the surface does, for a model whose
measures move is a toy.  A clock is followed from the corners into the fragments (`Scan::clockOuts()`), what turns or moves the
eye is told by the names of the camera's variables, and the geometry of a generator is built anew for each moment of the bench.
91 of the 390 shaders have several entries in the preset, with other models and other ranges of their knobs: each entry is
measured and the worst counts.  Besides, a 3D scene is let run on in the proof, 6.4 seconds either way in steps, with the places at the ends of
their ways: what tears only while it moves is found there.

**How many.**  2,390 scenes are measured, 357 of them 3D.  The table takes a line only once its proof has passed: 1,553 on
26.12.2026, all the 3D ones among them, and 837 flat scenes are still to be proven and use the scan until then.  89 of the
1,553 have nothing that may move; of the others half have ten numbers or more (twelve is the most kept) and one knob.

The table holds one line a scene, with the hash of its source (all stages): up to twelve numbers and the knobs, each with the
way it may go, the best first -- those that show most, that bend and move things rather than light them, and that do something
no better one does.  Music and drift both keep to it.  A flat scene that has changed since falls back to the scan, a 3D scene
rests until it is measured again.  A number that is multiplied with the bare coordinate of a photo lookup, a ray's focal length
and whatever ends in a variable named as the camera are marked (`Scan::movesView()`): the slow drift may have them, the music
never.  Scenes that read their own last picture (`texPrevFrame`) and those drawn in two passes are not measured: a trial would
disturb the one, and half of it is missing of the other.

**The wiring** (`Patch`).  Living voices get the places that show them best, by luck where several would do: first one hit, one
note or chord, one slow voice, so that a beat, a tune and something slow are seen side by side; then whatever suits best.  In
calm music the layers of the sound go first: they tell 57 to 84 % of what a drone does in the next seconds, its loudness 1 to
6 %.  A voice the scene shows by itself (its shader reads the uniform) comes last, and so does the harmony's second axis.  Two voices do not
get places that do the same: every place has a mark, the change of all texels added up with random signs into 256 numbers
(a count sketch), and two marks tell how much two places have in common.  How deep a route
goes follows from the audition, so that a hit, a note, a swell are equally visible whatever the scene is made of, and
never more than

| | things move at most | the picture as a whole | its light |
|---|---|---|---|
| fast | 1.5 % of the height | 0.25 % | 10 % |
| medium | 3.5 % | 0.6 % | 12 % |
| slow | 13 % | 1.2 % (swell and build-up 3 %) | 25 % |

A place that mostly shifts, turns or zooms the picture gets no voice: no camera follows the music.  Every part of the piece has
a wiring of its own; a part that returns brings its own back.  Seven seconds into a part it is thought over once with the same
dice, so that drums that came in with the part get a place; a route that is on has to be beaten by a third, so the others keep
theirs.  A voice that has stood still for a while gives its place away, and one that pauses gets none.  Routes come and go over five seconds.  The drift of
(74) goes on, at two fifths of its depth where the music plays, and in proportion to what the table allows.  Switched off
in the menu, everything goes back within a second.

**What the bench found on the way: scenes that tear by themselves.**  Before a number is moved, the scene is drawn as it is
with the jump of `atan()` turned to the other side of the picture, and with every clock at either end of its round.  Where that
changes the picture, the scene has a seam or a jump of its own.  77 scenes were reported, 1 to 43,000 texels each; reading
them sorted out those where only cells are numbered anew, or where the seam lies behind the camera or is blended over already.
43 were real and are repaired, and seven more that a search for the same spellings turned up among the
scenes not measured yet, by few means that are worth knowing:

- *An angle has to come back.*  Petals, ribs, lines, fringes and flutes go round in whole numbers; a count that changes with
  the music or the time is two whole counts, one fading into the other.  Noise is not read at the angle but on a circle
  (`cos`, `sin`).  What is numbered round the middle takes its number modulo the count, or the piece at the seam is two halves.
- *A photo has to go there and back*, `1 - abs(fract(x / 2) * 2 - 1)`: `fract(x)` alone puts the picture's right edge beside its
  left one.
- *A round has to end as it began.*  Rings, packets, lanterns and sparks start and end outside the picture, or at strength
  nought; a mode takes its pace from its own number, so that it does not change it when it moves from one slot to the other.
- *`floor(x) + 1` is not the next step's `floor(x)`* once the driver has folded the sum into a hash: the step is a whole number.
- *`abs(atan(y, x))` is `atan(abs(y), x)`*: the same angle both ways round, and no jump for anybody to find.
- *What is summed over the nearest whirls, signs or lamps has to be gone where the count ends*, or the end is an edge that
  moves through the picture (`KarmanVortexStreet`), and what the eye passes has to stay until it is passed (`NeonSignAlley`).
- *A colour goes by the depth, not by the number of the octave* (`InfinitePhotoZoomAbyss`): the number is a step, and beyond
  the cut of a spiral it is another one.  A zoom of nested layers has its finest at strength nought when it comes in.
- *What has no head repeats after half a turn.*  Whatever follows a director or an axis is a function of twice its angle
  (`LiquidCrystalOptics`).

**The photo's edge, looked for everywhere.**  The next 415 flat scenes brought 41 reports, 28 of them real, and beside them
something no bench had asked for: about 300 scenes laid the photo edge to edge.  The photos' textures are
`GL_MIRRORED_REPEAT` and run back by themselves beyond an edge; only a `fract()` or a `mod()` in the shader cuts them there.
All of them go there and back now, the ones round an angle over a whole turn.  Within the photo nothing has changed.
`Tools/check_photo_edges.py` keeps it so (release check and CI): it follows a lookup's place back to a `fract()`, takes the
folds and the random numbers out, and compares what is left with `Tools/photo_edges_baseline.tsv`, 56 places where the number
is one for a whole tile, a ring or a bead.  Nine kaleidoscopes and crowns had a broken number of mirrors, so that one sector
was cut off; a search for a full turn divided by an unrounded knob found them.

**75 more** (26.12.2026).  The rest of the reports, read one by one, and what a search for the same spellings found: marks
that were all wiped at once (they come and go one by one now), tiles and grains whose count was not whole at the seam, a layer
that began at full strength, two halves of a scene that took a different step at the same moment, and hashes that saw a
rounding.  `Tools/check_next_step.py` looks for the last kind and for counts that are not whole.  All 75 are measured
anew and proven: nothing jumps in any of them.

**Switches.**  The presets' `modAmount` scales the music as well as the drift.  `musicPlay=<0..2>` in
`kaleidoscope_settings.ini` scales the music alone (0: the drift as before), `KALEIDO_MUSIC_PLAY=<factor>` for one run,
`KALEIDO_MOD_DRIFT=<factor>` the drift alone.  `KALEIDO_MOD_LOG=1` prints what the audition found (`PLACE ...`) and what plays
what (`MUSIC ...`), `KALEIDO_VOICE_LOG=<file>` the voices frame by frame.  The labs, the overlays and the transitions
are not played; the editor and the frozen comparison runs neither.  A program that was compiled while the modulation was
off has no numbers to move and is compiled again when it comes on.
