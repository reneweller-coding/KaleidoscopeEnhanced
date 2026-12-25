## 25.12.2026 (NNN): real kaleidoscopes -- the mirrors come last, and what tells one from mush

The user, about the labs: kaleidoscope patterns are not unwanted as such; unwanted is an ever shifting, ever similar mush with visible
edges.  Real ones are loved, they were the first shaders in here and gave the program its name.  So: what makes a real one, a library of
exact mirrors, fourteen scenes, and a pass for the 2D lab that no runner draws yet.

**What makes a real one.**  54 stills of the 2D lab's mirror chains were sorted by eye (16 beautiful, 38 mush) before anything was measured.

* **The mirrors are the last map before the eye.**  Then the picture is its own mirror image whatever lies behind them.  A warp in front of
  them bends the axes, and those are the "visible edges": the photo itself is hardly ever torn (at most 0.16 % of a still's pixels, and the
  three stills with the most of it are beautiful ones).
* **Behind the mirrors the photo is only shifted, turned and zoomed.**  Its things stay sharp and can be recognised.
* **Something recognisable turns slowly in the chamber**, and the eye follows the pattern as it opens and closes.
* **A mirror takes a little of the light**, so the images far from the middle lie deeper.  The colours are the photo's.
* The photo's own border never shows.

**The library** is `Tools/scenegen/mirror_lib.glsl`; `gen.py` appends it to a source that calls it and leaves out what is not called.  A place
on the screen is a ray of four numbers: where it has come to, how much a small step has grown on the way, how many mirrors it met.  All maps
keep angles, so the one number for the growth *is* the photo's mip level.  No derivative is taken, and none can break at an axis.

* `mirrorWedge()` two mirrors, `mirrorFan()` two mirrors with petals being born, `mirrorTriangle()` the three triangles that close to a field,
  `mirrorBox()` four, `mirrorWorld()` the triangle groups of the ball, the plane and the hyperbolic plane, `mirrorRibbon()` the hyperbolic
  plane as an endless ribbon, `mirrorWell()` and `mirrorTwoWells()` a field rolled up round one point or spanned between two, `mirrorRing()`
  round mirrors that touch, `mirrorBall()` the facets of a tube that narrows.  The angle is folded and never cut, so `atan()` leaves no seam.
* `mirrorChamber()` is the object chamber: a round piece of the photo that turns, wanders and never reaches the border.
* The photo decides how much of it a chamber shows.  Half a photo of splinters in a small chamber is noise, a corner of a watercolour is
  nothing: `mirrorPiece()` takes about as much as the chamber is large on the screen, less of a photo of small things, more of one of broad
  masses (`mirrorGrain()` looks at six places), and `mirrorWiden()` more where the photo is plain or dark.
* `mirrorVoices()` puts the voices of the music (kick, snare, hi-hat, melody, stereo, build-up, bar) into the chamber, not onto the screen: every
  star shows them, and the picture stays its own mirror image while the music plays.  The entry has `voiceP` = 1 for it.
* The names hold "mirror" on purpose: the modulation leaves such functions alone (`ShaderModScan.h`), mirrors at moved angles close to nothing.

**The scenes.**

| scene | the mirrors | what the music moves |
|---|---|---|
| `KaleidoSectorBirth` | two; petals open out of an axis like a fan: 4, 6, 8, 12, 9, 6, 5, 10, 8 without a seam or a cut | the walk over the petals |
| `KaleidoMirrorTube` | three (the three triangles), or four whose sides breathe | a new section opens the next tube in the middle |
| `KaleidoWithinKaleido` | two, looking at the field of three: rosettes of 5, 7, 9 ... out of a field that cannot have them | the way of the near tube over the field |
| `KaleidoMirrorWell` | the field of three rolled up round the middle, growing out of it without end | the way out of the well |
| `KaleidoGeodesicGlide` | three in the hyperbolic plane, seen along a straight line | the glide; each row its bands of the spectrum |
| `KaleidoCurvedWorlds` | three on a ball, in the plane, in the hyperbolic plane, one opening in the other | chords push from world to world |
| `KaleidoTouchingCircles` | round ones that touch, on a ball that turns | the ball |
| `KaleidoTaperedBall` | three that run together: a ball of 120 facets in a dome | the ball turns, chords move its cut |
| `KaleidoShardChamber` | two or three in front of 15 shards that sink through oil | the chamber turns; shards flash on kick and snare |
| `KaleidoStarGlass` | three; three straight cuts through the chamber become stars and strapwork | the cuts turn and slide |
| `KaleidoGlassBeads` | three with a glass ball in every corner, each touching the others | the view rolls through the beads |
| `KaleidoTwinWheels` | three in front of two wheels, the near one of round glasses | the wheels; a register for each ring |
| `KaleidoTwoWells` | the field of three between two points: out of the one, into the other | the stream |
| `KaleidoPetalBloom` | two, in every whorl of an endless opening flower | it grows, and opens wider with the swell |

In all of them the music also turns the photo behind the mirrors (`audioPhase`), in nine it carries the chamber on when the harmony changes
(`audioHarmAdvance`).  All of it runs on integrated clocks; camera, zoom and mirrors never follow a level.

**What the pictures and the bench found on the way.**

* The chamber leapt.  `mirrorWiden()` read fine mip levels at the wandering place, a star passing under it changed the size by up to 2.4 times in
  a fifth of a second, and the bench called it 13 jumps with a loud piece and 3 with a calm one.  It looks at seven places from one radian of the way
  behind to one ahead now, in broad fields only: at worst 0.64 a second (in the logarithm) instead of 4.03, and the same widening on the mean.
* The dust between round mirrors.  At 6 to 15 % loss the endless small images stayed as bright as the large ones and the picture was grey
  noise; at 16 to 30 % they sink into the dark, and the large circles stand out.
* Even photos.  Felt, steel wool or plaster is one texture, and mirrors make a texture of it again: exact, and no star to see.  `mirrorForm()`
  raises what little broad light and shade such a photo has (0.3 to 1.3 times the light, the colours stay); photos with masses or a strong
  drawing of their own are left as they are.  Felt with an even, coarse grain stays the weakest case.
* White fields.  The mirrors repeat what the chamber shows over the whole picture, so a white patch of the photo became a white screen: over 48
  photos at random more than a fifth of the picture was burnt out in 17 % of the stills of `KaleidoStarGlass` and in 14 % of `KaleidoGlassBeads`
  (`Kaleidoscope`: 6 %).  `mirrorShine()` has a soft shoulder now, `mirrorWhite()` holds broad white fields back (small highlights keep their
  light), and a picture of several chambers is exposed for what all of them show (`mirrorGlance()`): 3.5 % and 0.7 %, the others 0 to 3.5 %.
* A photo read only when it shows.  The library asks the photo almost fifty times a pixel; both slots of a cross-fade each time doubled that.

**Checked.**  A pixel against its image in each mirror of the system: the plane's systems are off by 0.00023 thousandths of the chamber on
the mean, the round worlds by 0.0015, touching circles by up to 1 near the points where they touch.  Whole pictures against themselves flipped:
0.0002 to 0.0008 levels of 255 on the mean and 99.99 % of the pixels within one level for nine scenes, 0.008 for the
touching circles.  `Tools/jump_screen.py` with the piece that holds every event, once loud and once calm: no jump, no stepping, no flicker and no
standing frame; this run was made before the last change to the light of white fields and was not repeated.  GPU time at 1080p 0.04 to 0.10 ms,
`KaleidoShardChamber` 0.24 (the labs' median: 0.51).  The mean light on the bench is 44 to 67 of 255, as the kaleidoscopes that were there
(59 to 79).

**Kaleidoscope or mush, in numbers** (`Tools/picture_symmetry.py`, area under the curve on the 54 stills; 0.5 is guessing, 1 is certain):

| measure | area | beautiful | mush |
|---|---|---|---|
| the picture under its own best symmetry | 0.87 | 0.85 | 0.43 |
| how fine its finest drawing is | 0.81 | 0.38 | 0.25 |
| both on one line | 0.90 | keeps 14 of 16 | catches 29 of 38 |
| photo stretched more than 3 times (share of the frame) | 0.61 | 0.07 | 0.17 |
| more than 20 texels in a pixel | 0.48 | 0.004 | 0.004 |
| a texel over more than 3 pixels | 0.69 | 0.000 | 0.005 |
| the photo torn away from a mirror axis | 0.56 | 0.000 | 0.000 |

What had been expected to tell them apart, the sampling and the seams, does not: a hyperbolic kaleidoscope is full of coarse, squeezed cells and
beautiful.  The symmetry does, with two limits.  It cannot see whether the motif is worth it: a wallpaper of bare plaster is as symmetric as one of
petals.  And it knows only straight mirrors: over the fourteen scenes the straight ones have 0.98 to 0.99 (medians), the curved worlds 0.96 with
single stills at 0.46, wells, balls and round mirrors 0.36 to 0.75 although they are as exact, so a judge built on it would throw those out.

**Where the lab's mush comes from.**  A chain's four stages (warp, mirrors, conformal map, waves) come in one of 24 orders, rolled evenly, so the
mirrors stand nearest to the eye in a quarter of them.  The same two films, same seeds, with only the orders that have them there: the median
of the symmetry rises from 0.52 to 0.73, the stills above 0.8 from 21 of 81 to 37 of 82, and by eye 32 are good instead of 16.  These films were
sorted before their numbers were looked at, and the rule holds on them too (area 0.90; it keeps 31 of the 32 and catches 17 of 30).  What stays
mushy with the mirrors in front are the folds along fractal curves (stage B: 9 Koch, 12 Pythagoras tree, 23 dragon, 24 Gosper): 1 of their 13
stills is good, of the other folds' 35 it is 26.  Counted over the stills that lie clearly within one world; five worlds against fifteen, so a
direction and not a law.

**Prepared, not drawn yet: a world of its own for the 2D lab.**  `Engine/ChainPass/Kaleido.frag` (from `kaleido_lib.glsl` and the same mirrors)
maps the screen through one of eight systems to a place on the photo and hands on the light and the share of the second photo; in such a world the
chain's stages stay empty.  0.10 to 0.12 ms at 1080p, 0.39 to 0.46 ms on the doubled grid.  Tried in the real lab in place of its mirror chains,
with acts, masks and voices: it needs nothing new there.  `check_pass_uniforms.py` says "no runner draws it yet" and begins to check it once
`EffectShader.cpp` names it.

**Dropped.**  The narrowing tube with the cube's 48 facets (too large to make a pattern), the measured share of sampling and seams as a judge, and a
stronger widening that followed the photo's fine drawing (the leaps above).
