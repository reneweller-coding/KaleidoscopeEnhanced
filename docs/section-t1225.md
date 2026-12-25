## 25.12.2026 (t1225): scenes that can leave, one table of what a shader hears, and sixty finished tools

Three things that were done by hand in many places, and each time one place stayed behind.  Eight entries of the Visual Studio project named
scenes that had been gone for weeks.  The inputs a shader or a formula can read stood in nine lists, and eight of them had holes.  And sixty
of the tools had done their one job weeks ago.

**Taking a scene out**

* `Tools/remove_scenes.py NAME ... | @file` shows every place that names a scene, what each preset loses and what the refill brings in, and
  what stands in the way; `--apply` does it, and nothing is written before every check has passed.  A scene is named in some twenty kinds of
  places: shader and stage files, one entry per model in `Komplett.xml`, ratings, measured tables (its own row, and among the neighbours of
  others), the checks' baselines, project files, catalogue and pictures, lists inside Python tools (cut on the syntax tree and compared
  afterwards), the generator's source.  Sentences of comments and texts are only listed: `--prose` takes their new wording from a table.
* `--limit NAME ... --to Cinematic,Allround,Komplett` keeps a scene to some presets: a row in `Tools/scene_limits.tsv`, which
  `make_genre_configs.py` reads.  Without the file every preset comes out as before, byte for byte.
* **It refuses** when C++, a script or a list needs the scene (`FractalFlame`, `Kaleidoscope`, the labs), when a ship would lose its journey
  (`--journeys` lets it), when a file it does not know names it.  The catalogue's 3D reference can be replaced: `--replace OLD=NEW`.
* `--check` looks for names without a scene; it runs in `release_check.py` and on every push.
* Rehearsed on a throw-away copy with the 137 scenes and 26 postcards of the plan: 627 files gone, 62 changed, one new; every check, the
  self test and the schedules of all ten presets green (256 space journeys in them, 262 before), a second run finds nothing to do.  **No
  scene is removed yet**: that is the user's choice.

**One table of the inputs**

* `Source/AudioInputs.def` has one row per input: name, range, speed, a sentence, and the expression its value comes from.  The uniforms'
  slots and uploads, the formulas' variables, the editor's lists and its preview, the handbook's table (V6f), the comments of the shaders'
  uniforms and the lists of four checks are made from it.  Before: 67 names in the program, 56 of them in the editor, 49 in the handbook,
  38 and 35 in the two tables of the comments, 33 in the formulas, 18 for a compute stage.
* **To add one**, give `AudioFeatures` a field for it and add one row `AUDIO_INPUT` or `AUDIO_ARRAY`, anywhere above the rows `FORMULA_INPUT`.
  Then run `python Tools/audio_inputs.py`: it writes the handbook's table, and with `--check` finds what was forgotten.
* **The class of speed** says what may follow an input: `CLOCK`, `CYCLE`, `SLOW`, `MEDIUM`, `FAST`, `STEP`.  It was measured where the texts
  disagreed: the six stereo bands have a time constant of 28 ms (light only), the stereo width and the share of noise reach 90 % after a
  quarter of a second.  The checks that know fast from slow signals take their names from it now.
* **Nothing but the table changed at first**: the uniforms' log (`KALEIDO_UNIFORM_LOG`) of 23 scenes and two test pieces, 4500 lines each,
  the program before against the one with the table.  108 of the 111 columns are the same in every line of every pair of runs.  The other
  three an export does not repeat by itself either: when the photo's fade begins depends on the loader's thread, and so do the random
  numbers after it, which roll the direction of the turn (`photoBMix`, `audioFlip`, `audioPhase`).  Each of them is the same in one of
  the pairs.
* `audio_inputs.py --check` was tried on eleven ways a list can drift apart (a row the handbook does not have, a number set by hand beside
  the table, a scene that waits for a name nobody sets ...) and found every one.

**What the table found**

* **A scene's compute stage** was handed 29 names from a list of its own, and whatever else a generator declared stayed 0.
  `FadeOutDissolution` never dissolved with a song's fade-out, the flock of `StarlingMurmuration` never took fright,
  `DysonSwarmConstruction` never breathed with the harmony.  `runGenerator()` reads the table now.  Two of the three were not fit to hear it
  as they stood: the particles' turn was a growing clock times the fade (twenty turns after two minutes) and is bounded now; the fright
  followed the onset and the bar's phase and would have hopped, it follows the slow values of the drop and the treble.
* **Two scenes waited for a name that nobody sets**: `Planet4D` and `SineTunnel` read `audioRotPhase`, and the music's share of their turn
  stayed 0.  They read `audioPhase` now.
* **Two shapes on a fast value**: `SpectralOrb` and `SpectralTorus` leaned with the difference of the stereo bands.  They lean with the
  sound's balance and the slow bands.  The stereo bands were on no list of `Tools/check_hull_audio.py`.
* `audioSectionAge` starts over at every change of section.  It counted as a clock; it is a cycle.  Only `check_knob_clock.py` goes on
  taking it for a clock: 28 scenes fade from the look before to the new one by it (80 statements, all read), and the scanner cannot tell the
  weight of a fade from a factor.
* 20 inputs are new to the formulas (`rolloff`, `spread`, `pitch`, `harmChange`, `roughness`, `sharpness`, `stereo`, `stereoBal`,
  `melodyPitch`, `phrasePos`, `phraseLeft`, `dropSlow` ...).  The editor offers them, and its preview feeds every number.  A formula named
  like a number of the table takes its place now in every case; the program used to write 32 of them over it (no preset has such a formula).

**Finished tools**

* 60 files with 7117 lines are gone from `Tools/`; the history keeps them.  Each was read, and the 52 patches were run once more on a
  throw-away copy: 46 stop at a text that is no longer there, twelve of them only after they have written into a source; four run through
  and would overwrite later work; two change nothing.  The other eight have successors or nothing left to do: the catalogue and the
  transitions recorded from a live window (35 seconds a scene; today on the frame clock), the move of the camera rigs, the first
  `FxChain.glsl`.
* What stays: every generator, check, measuring tool and baseline writer, and the five documented writers of code blocks
  (`patch_voices.py`, `patch_env3d.py`, `patch_relief3d.py`, `patch_shadow3d.py`, `patch_shaft3d.py`).
* **Five generators of the chain scenes are behind their scenes**, which were improved by hand later: `make_chains.py` (12 sources),
  `make_chains3d.py` (5), `make_chainslice3d.py` (1); `make_chainlab3d.py` and `make_chainlabtunnel.py` stop at an assertion.  Their
  descriptions say so.

**Seen, not touched**

* `check_hull_audio.py` looks at vertex stages only, and only at a stage's own variables.  A search that also follows compute stages and the
  arguments of helper functions finds 48 more statements in 25 compute stages that place a vertex by a fast value (18 of them stay after the
  removal), and 16 in 13 other stages, most of them on purpose (an oscilloscope's line, the fireworks).  All slow values reach a compute
  stage now, so the way of 03.12. is open for them.
* `check_schedule.py` does not say when the loader left scenes out because their model is not there.  In a copy without `Models/` it ran
  without the ships, not one journey in twenty plans, and was green.  It belongs in a tree that has the models.
* Counting the medium and the cyclic inputs among the fast ones in `shake_scan.py` brings 13 more findings: eleven use the phrase's position
  as the position it is, two the spectrum's upper edge for a colour and a decay.  Not taken over.
