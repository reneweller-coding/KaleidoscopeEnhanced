## 26.12.2026 (135): kaleidoscopes that nobody can build

All kaleidoscopes so far could stand on a table: flat or round mirrors, three at most, in the space we live in.  A
program is not bound to that.  What stays is what makes a kaleidoscope: every edge of the picture lies on a mirror,
every mirror is an exact one, the photo in the chamber is sharp, and the motion is calm.

| scene | what is impossible about it |
|---|---|
| KaleidoFourthDimension | The mirrors stand in four dimensions: the group of the 600-cell (sixty mirrors, 14,400 images).  The picture is a flat cut through the four-dimensional sphere which turns slowly, so stars well up, part and melt. |
| KaleidoNeverTwice | Stars of ten, eight or twelve everywhere and no period.  Points of a four-dimensional lattice that lie near a slanting cut are the stars' middles. |
| KaleidoAlchemy | Mirrors that change the matter: photo, stained glass, copperplate engraving, threads of gold, star dust. |
| KaleidoMirrorDoors | Behind every star stands another running scene, and the flight leads through the star into it, without an end. |
| KaleidoLateMirrors | Every reflection shows the chamber a little later than the one before: a motion in the middle runs outwards as a wave. |
| KaleidoFreeMirrors | Mirrors of any curve: ellipses and hyperbolas round two points, or lines that bend slowly, always exact because the field is conformal. |
| KaleidoThreeColours | Red, green and blue light meet different numbers of mirrors: n, 2n and 3n petals, one common star.  Garish with some photos, so it runs in Psychedelic, Psytrance and Kaleidoscopes only (`Tools/scene_limits.tsv`). |
| KaleidoTurningStars | Every star turns in itself, its neighbours the other way, and all borders stay joined. |

**Folding in four dimensions.**  A place on the sphere is reflected at the four walls of the group's chamber until it lies
inside.  The two steps to the neighbouring pixels are reflected with it, so the photo is filtered right (`textureGrad`)
and the lines are as wide as they should be.  The farthest image of the 600-cell needs sixty reflections, fifteen rounds
over the four walls; with nine rounds the far half of the picture was a smear.  The groups of the 24-cell and of
the simplex (1,152 and 120 images) were thrown out: their panes are so large that the photo lies in them as streaks.

**A field without a period, and every border a mirror.**  The first draft let the cut move across the lattice, so stars
closed and opened; while they did, their borders were no mirrors, and triangles lay across the stars.  Now the cut
only glides along itself, and the windows (0.75, 0.75 and 0.85 of the lattice's edge) are chosen by measurement: with
them the line between any two neighbouring stars runs along a mirror axis of both, for all three crystals.  Eighty-one
candidates round the rounded lattice point always hold the nearest star (9,000 places compared with 2,401).

**Two guests and a past.**  `LiveChamber` (131) can now hold two running scenes in one kaleidoscope: `wantsTwo()`, the
second one takes the second photo's place.  And it can keep what the guest looked like: `wantsPast()`, ten pictures a second
of 512 texels with mipmaps, seven seconds of them, as the layers of `texPast`; `pastAt` tells how they lie there.
A scene source that calls `mirrorPast()` gets both uniforms from gen.py.  With a still photo there is no past to show, and the
late mirrors wander over the photo instead: each a little behind on the same way.

## 26.12.2026 (136): the 3D chain lab without crumbs

Found in the check of an installed show: a minute and a half of the 3D lab as an even carpet of crumbs.  Films of whole
visits (fifty seconds each, ten minutes, two pieces of music) showed that it was no single mixture: about half of the worlds the
lab let pass looked like that.

- **The choice of worlds.**  `Engine/chain3d_worlds.tsv` took a world's haze and its crumbs (`bump`, the share of neighbour
  pixels between which the surface turns away) with the same weight.  Haze is depth, up to a point; crumbs are not.  They
  count two and a half times now, so a surface may turn between one pair of neighbours in six at most.  All classes of all three
  stages still come.
- **Mended in up to three steps.**  A poor roll had one of its three stages moved, and where no single one made it good it
  stayed as it was: fifty seconds of grain round a hyperbolic honeycomb.  Now the best single step is taken and then the next
  one.  A walk that finds only poor worlds in a dozen draws takes the best of them, not the last.
- **The pieces.**  On bodies that are cut up already small pieces of the photo were crumbs as well: the flight takes the large
  ones of every class (the slice lab, whose cut is one plane, keeps all).
- **The light.**  A dark photo is lifted 2.6 times at most instead of 1.8, and the depth is a little lighter (0.12 instead of 0.08
  of the photo's own mean colour); the same in the five single 3D chain scenes.

The same ten minutes before and after: the share of the picture's contrast that is smaller than eight pixels fell from 0.42 to
0.34, the mean light rose from 0.19 to 0.23, and the large shapes are there to see.

**The overlay's reason.**  The scene plan called a change of the overlay `music-calm` that a loaded model had caused: a
musical trigger that came too early for itself (before 20 s) hung on it.  It is called `model` or `labs` now.

**The preset editor** gives `texPast` a texture unit of its own; on unit 0 it would have shared one with a photo.
