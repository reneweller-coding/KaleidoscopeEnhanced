## 26.12.2026 (131): a scene in the mirrors -- what turns in the kaleidoscope may be alive

Seventeen of the elaborated kaleidoscopes (KaleidoBrilliant, KaleidoLongTube, KaleidoSphereInterior, ...) fold a photo.  The
chips move because the mirrors do; in the photo itself nothing ever happens.  Since 26.12.2026 about every second visit
of such a scene holds another scene instead of the photo: a lantern festival, a lava lamp, an aurora, a street of neon
signs, folded into the star and still going on in every facet.

**How.** `LiveChamber` (Source/LiveChamber.h/.cpp) draws the guest into a square texture of 1024 texels with mipmaps and
the mirrored wrap of a photo, and `RenderPipeline::bindPhotos( texture )` puts it where the host looks for the photo and
for the second photo.  No scene knows of it: a host asks for `tex0` as ever.

* **Who may be a guest.**  Measured, not chosen by name: `Tools/chamber_guests.py` looks at three catalogue pictures of
  every scene and takes those whose tiles have crisp edges, contrast and light all over the picture (a scene with one
  small object on black leaves most facets empty, a soft one gives mush).  The list is `Engine/chamber_guests.tsv`, 1,568
  of 2,427 scenes.  On top of it `canEnter()` keeps out what needs passes of its own (shadows, fluids, simulations, baked
  states) and what costs more than 1.5 ms.
* **3D scenes** draw into a fourfold multisampled target with a depth buffer of its own, which is then resolved.
* **When.**  The guest is chosen as soon as the host is the NEXT scene, so that a model has its minutes to load; if it is
  not there when the fade begins, the photo stays.  A guest never changes while its host is on screen.
* **Pace.**  Mirrors and guest both move, and their motions add up on the screen.  A guest runs at half its pace
  (`EffectShader::setPace()`), which moves the origins of its four clocks and so never makes it jump.
* **Nothing in it sets a size.**  A host measures its photo in every frame: how coarse it is decides how large a piece of it
  goes into the chamber, and how even it is how strongly its light is modelled.  A photo keeps still; the lamps of a running
  scene pass over the measuring places, and the whole pattern changed from one frame to the next, 50 times in four
  minutes (none with photos).  With `photoLives` = 1 a picture counts as one in the middle: one such change is left, a
  small one.  KaleidoFiligree, which draws the photo's light as contour lines, keeps its photos.
* **It comes out.**  In four of ten cases the guest is the next scene of the show: the mirrors go, and what was in them
  stands there whole, going on where it was, while its pace comes up to the full one over seconds.  In the rest the guest
  is often the scene that just left, so that one sees it again broken into a star.  Both keep the show's rules (no scene
  twice, the spectacle's reserve): the scheduler has the last word through two callbacks.

**Settings.**  `liveChamber` in the ini is the share of the visits (0 none .. 1 all, 0.5 as delivered);
`KALEIDO_LIVE_CHAMBER=<share>` or `=<scene>` for one run.  A video or Spout picture in place of the photos goes before it.
`CHAMBER <host> holds <guest>` in the log tells what was shown.

**What was tried and thrown away.**  Choosing guests by how much of the picture they fill: the lanterns, the best of all,
fill a tenth.  Guests at full pace: seven of eight looked hectic.  A guest that only shows its photo (labs): two folds on
top of each other, mush.

## 26.12.2026 (132): a piece heard before -- the show knows what comes

The analyser hears a drop when it falls and a new part when it has begun, and the director can only answer.  But most
music is heard more than once.  `SongMemory` (Source/SongMemory.h/.cpp) keeps a sketch of every piece of at least 100 s:
two numbers of spectrum shape and of harmony per band and pitch class every half second, 29 bytes, 6 kB a minute, and
where it turned.  Neither sound nor name is kept; from the sketch no music can be made again.

**Knowing it again.**  Each half second is compared with every half second of every sketch, and the likeness is added up
along the diagonals with a memory of 30 s (a piece that goes on in step stays on its diagonal).  The best piece must reach
0.54 and lead every other by 0.14.  Where in the piece we are is told apart from which piece it is: music that repeats
itself is known long before its place is (`AudioFeatures::pieceKnown` 0.5, then 1).

Measured on 21 pieces (7 songs, 14 generated ones of eight genres, three of a kind each), heard the second time from
47 s on, 9 dB quieter and through a 64 kbit codec, everything in one memory:

| | |
|---|---|
| right piece after 8 s | 21 of 21 |
| known, over the whole hearing | 96 % |
| its place known | 69 % |
| wrong place held for sure | 0.00 % |
| a piece that is NOT in the memory taken for one that is | 0.0 % (3.0 % with a lead of 0.10) |

The program itself, 16 of them: every one known again, nine of twelve drops foretold five seconds ahead to within 0.4 s;
the three others had not been heard as drops the first time.

**Turning points** are found in hindsight, when the piece is over: where 16 s before and 16 s after differ most
(Foote's checkerboard along the diagonal), the strongest one in each 35 s, and the drops that were heard.

**What the director does with it** (`SceneScheduler`, only where the place is known):

* **Drop:** the scene's arc is bent so that its climax falls on the drop, and the spectacle's reserve is taken for it,
  4 to 40 s ahead; the guess from the build-up and the phrase is left alone then.
* **Turn:** a scene whose time is over waits up to 12 s for a turning point, one that has had half its time goes with it.
  With a beat the fade ends on it, in calm music it is half done there.  The live detector's findings are not answered a
  second time, except for a part that returns.
* An unknown piece, a piece whose place is not sure and every export behave exactly as before.

Planned over half an hour of one song that goes round (`--schedule`): of Electronic's 42 changes 10 fall on a known
turning point, where 11 of 58 had followed the live detector, late by its nature; of Ambient's 39 it is 6 (8 of 44).  A
scene stays as long as it was given, 1.1 s over it in the middle (0.6 s for an unknown piece).

**One sketch per piece.**  A piece taken for a known one through half its time is that one and only counts up; between a
seventh and a half it is left alone.  Two sketches of one song would stand in each other's way for ever, since neither
could lead the other.

**Settings.**  The sketches lie in `songs/` beside the ini.  `songMemory=false` switches it off; delete the folder and all
is forgotten.  Exports never read or write it: a video would come out differently each time.
`KALEIDO_SONG_MEMORY=<folder|0>` goes before all of that, in every program (`PresetEditor --features` prints the columns
`piece, turn_in, turn_rise, drop_in`).

## 26.12.2026 (133): the hi-hats and the timbre of a drone get a light of their own

Of all the music's voices two were still hard to see (measured on 24.12.2026, section 114): the hi-hats in half of the
windows, a drone's timbre in hardly any.  Both hung on one thing, the grain that is brighter than its surroundings, and
many pictures have none.

* **Glints.**  Some three hundred round points stay where they are, each at its own place in its cell, in four groups;
  each hi-hat lights the next group, like sequins that catch the light in turn.  They multiply the picture's own light, so
  a black sky has none and a lab keeps its photo's colours.  A group goes out by itself (160 ms), whatever the next does, and a
  soft hi-hat still glints (its strength goes in by the power of 0.6).
* **Fine structure.**  The contrast of what is smaller than a twentieth of the height goes up with a hi-hat and, slowly,
  with a bright timbre in calm music; a dark timbre lets it go soft.  The surroundings are measured at the same share of
  the picture at every resolution now; at 1080 lines they had been a fourth of that of the measuring at 270.
* As before a scene gets only what it does not show itself (`MusicLight::Meter`), nothing on the drums under the strict
  light protection, and everything goes with `musicLight` (0 .. 2).

**Measured.**  The review bench judges a scene by itself and leaves this light off; it is on there now where
`KALEIDO_MUSIC_LIGHT` is given.  Ten scenes over the drum pattern, the same film with and without: at first a hi-hat between
two kicks changed the light by more than 3 % on a five-hundredth of the picture (the median), which nobody sees.  The points
are three times as wide now and five times as bright: one part in fifty, up to one in nine in a scene with much middle grey,
and one looks at sequins that are out again after a third of a second.  A picture that is nearly black or all of one tone still
shows little.

The same show with and without it over two drones (two minutes each, 480x270):

| calm music | without | with |
|---|---|---|
| the light changes within 2 s of a new chord by | 3.6 % | 10.7 % (by chance 1.0 %) |
| the panorama found again in the picture | in 1 of 3 windows | in 3 of 3 |
| the harmony | 1 of 3 | 2 of 3 |
| the light changes within 2 s of a new timbre by | 0.4 % | 2.3 % (by chance 1.2 %) |

The timbre of a drone is what one still has to look for.

