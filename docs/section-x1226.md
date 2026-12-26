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
| KaleidoThreeColours | Red, green and blue light meet different numbers of mirrors: n, 2n and 3n petals, one common star. |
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
