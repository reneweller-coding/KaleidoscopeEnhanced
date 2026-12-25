## 25.12.2026 (NNN): the ships' stories -- a journey is a chapter

The journeys of (110) stand alone: a ship casts off, leaps and is somewhere strange, and an hour later the same ship
casts off again.  In the presets that hold the scenes for it her next journey goes on now where the last one ended.

**Seven chapters** (`Source/VoyagePlanner.h`, `Chapter`), each with its turning point, the scene a drop goes to:

| chapter | its scenes, in order | a drop goes to |
|---|---|---|
| departure | the dock, her berth, under way | the first scene under way |
| passage | under way, the leap, the far end | the leap |
| abroad | under way, two to four strange places | the first strange place |
| trouble | under way, the storm or the debris, dark decks, the hull adrift | the accident |
| repair | the yard, people outside, the slipway, her first way out | the yard |
| homeward | a last look, under way, the leap back, under way | the leap |
| arrival | under way, the harbour, her berth, the lights ashore | the berth |

A chapter has three (20 %), four (40 %) or five scenes (40 %).  Its recipe names five places with a rank: those of rank 0
it needs, the others are filled in their order until it is long enough.  At most one scene shows no ship, of five two.
Trouble is an accident: a storm, a field of debris.  Nobody is attacked.

**Which story goes on.**  Of the stories that run the one that has waited longest; at least two other ships' journeys lie
between two chapters of one ship.  Up to five run side by side (half the ships of the preset, at least two), and when one
has ended another ship casts off.  A ship that has come home rests until others have come home, and may then begin a new
story.  A chapter counts as told when its turning point has been on screen; one that was broken off before it (a jump by
hand) is told again.  A chapter the preset has no scenes for is passed over: Noir has no leap, there the ship is at the
strange place after the departure.

**The first evening.**  At first the stories began one after the other.  The plan of Cinematic showed what comes of it: five
departures in the first hour, five leaps in the second, five ships in trouble in the fourth -- each story goes one chapter
on before the first has its turn again, so they stay in step for good, and all want the same few scenes at the same time.
Without a memory the stories are under way already now, at chapters as far apart as possible: the first ship casts off,
the next one is at the strange place, one is on her way home, one leaps, one lies in the yard.

**Meetings.**  A chapter looks for another ship whose story runs and who is neither at home nor adrift, and for a scene that
shows the two: it takes the place of a scene under way.  There are few such pairs, so a meeting stays an event; at least
four journeys lie between two of them.  The ship met has the next turn, so one sees soon where she was going.  Two scenes
can show two ships: StormPassage, one leading the other through the clouds, and ObservationLounge, a ship passing the
liner's windows (not from the lounge's second camera place: along the glass one sees the room and the planet, never the
ship; those entries are the liner's own now).

**The no-repeat rule keeps priority.**  A chapter takes a scene only if at least forty others were on since (a journey
that stands alone: twenty-four), of several the one that was on longest ago, and if a scene it needs was on more recently,
the next ship's story goes on instead.  Nothing here makes a scene longer or shorter, and the gap of six scenes between
two journeys, their rate (`voyages`) and the music's part are those of (110).

**The memory.**  Whenever a chapter has been told, the stories go to the settings file, one line per preset in the group
`[stories]` in the form of the scheduler's other memory: `HaulerTamsinGray:abroad|LinerCasselmoor:rests|...`, the longest
wait first.  A ship or a chapter the preset does not know (any more) is left out when it is read, and a run by a test tool
neither reads nor writes it.  `shipStories=false` in the settings file (default on) or `KALEIDO_SHIP_STORIES=0` lets every
journey stand alone again.

**What the entries say** (`Tools/ship_stories.py`).  `voyage=` in `Komplett.xml` stays as it was, the place in a journey
that stands alone.  `story="stage:Ship"` beside it says what the scene is in a story, where that differs or where it has a
part only there; the new stages are `trouble`, `adrift`, `repair`, `arrive` and `meet:A+B`.  An approach to a dock, for one,
is how a lone journey begins, and in a story it is the arrival.  Entries that only a story calls have `probability="0"`:
nothing rolls them.  The tool writes both, and running it again changes nothing.

**The presets** (`make_genre_configs.py`).  For SpaceAmbient, Cinematic, Ambient, Noir and Allround the generator puts
`story=` in the place of `voyage=` and adds what a story needs beyond the six variants a scene has there, all with
probability 0, for the ships of which the preset can tell most chapters (at least five).  The ordinary show does not change:
the entries that are rolled are the same ones in the same order with the same times and probabilities.  Club, Electronic,
Psytrance and Psychedelic are byte for byte what they were; Downtempo has three more lines in five entries (the window
below).

**What each stage has** (`ship_stories.py --count`: ships in entries/scenes, those that show no ship counted among the
entries and scenes):

| | depart | way | jump | far | trouble | adrift | repair | arrive | meet | ships with a story |
|---|---|---|---|---|---|---|---|---|---|---|
| Komplett, Allround | 18 in 97/11 | 18 in 97/12 | 18 in 36/2 | 18 in 79/14 | 18 in 36/2 | 18 in 42/6 | 18 in 64/7 | 18 in 103/12 | 18 in 34/2 | 18, seven chapters |
| SpaceAmbient | 18 in 90/10 | 18 in 97/12 | 18 in 36/2 | 18 in 79/14 | 18 in 36/2 | 18 in 42/6 | 18 in 64/7 | 18 in 96/11 | 18 in 34/2 | 18, seven |
| Cinematic | 13 in 79/11 | 16 in 80/12 | 12 in 24/2 | 18 in 69/14 | 15 in 27/2 | 12 in 36/6 | 12 in 44/6 | 13 in 85/12 | 15 in 21/2 | 12, seven |
| Ambient | 10 in 28/4 | 9 in 33/5 | 8 in 8/1 | 17 in 60/12 | 12 in 12/1 | 8 in 22/4 | 8 in 8/1 | 10 in 43/7 | 8 in 9/2 | 8, six (no repair) |
| Noir | 12 in 29/4 | 16 in 66/9 | -- | 14 in 35/5 | 14 in 26/2 | 12 in 36/6 | 13 in 29/4 | 12 in 29/4 | 15 in 21/2 | 12, five (no leap) |

Before, no scene was marked as trouble, adrift, repair, arrive or meet.  A ship by herself has three scenes of departures,
three to five under way, two leaps, three to six strange places, two accidents, one in which she drifts, two or three in a
yard and three arrivals.

**New pictures from scenes that were there.**  *ShipDocking* gets the knob `leaveP`: 0 the ship comes alongside, 1 she casts
off -- she starts exactly where the approach ends, drifts clear of the hub in half the scene's time, then goes ahead on an
arc and out of the picture on the right.  Her way was measured against the models (their points, at sixteen turns of the
station): two refineries sweep long arms across it, and a ship came within 0.2 and 1.2 units of them.  Where a ship casts
off there they are a fifth smaller now, she is as large as before, and eleven units stay between them (seventeen and more at
the other stations).  With a lattice yard instead of a station it is the slipway of the repair chapter.
*DeadDrift*, one dead freighter with one window still lit until now, shows any ship: `paneXP`, `paneYP`, `paneZP` say where
the window is on her hull (`ship_stories.py --panes` looks for the best window of a model: lit in the texture, facing
outwards, near the bow).  *MothballedStation* and *OrbitalDebrisField*, *StormPassage* and *StarshipPlanetaryOrbit* have an
entry for each ship they had none for.

**A window that left its light behind.**  DeadDrift turned the ship by 0.014 radians a second in its vertex stage and the
light of her window by 0.008 in the fragment stage: after a minute the glow stood twenty degrees beside the window.  Both
turn with 0.014 now; it shows in every preset that has the scene.

**What the evenings look like** (`check_schedule.py`: twelve hours without music and six with the structured track at 128
BPM, seed 1; no violation of any rule in the ten presets).  The second row is of the final program; the other plans were
made one build before the last two changes, the lounge's entries (above) and the roll's pool (below).

| | scene changes (before) | journeys (before) | stories that reach home | meetings | hours between two chapters of a ship |
|---|---|---|---|---|---|
| SpaceAmbient, 12 h without music | 496 (486) | 32 (31) | 5 | 4 | 1.7 (1.1 to 2.8) |
| SpaceAmbient, 6 h of the track | 403 (418) | 26 (24) | 3 | 4 | 1.3 (0.8 to 1.7) |
| Cinematic, 12 h without music | 478 (502) | 32 (27) | 5 | 5 | 1.8 (0.8 to 2.7) |
| Cinematic, 6 h of the track | 527 (525) | 31 (34) | 3 | 4 | 1.0 (0.5 to 1.9) |
| Ambient, 12 h without music | 510 (463) | 18 (24) | 2 | 3 | 2.7 (1.7 to 4.7) |
| Ambient, 6 h of the track | 445 (457) | 19 (16) | 3 | 2 | 1.4 (0.6 to 2.1) |
| Noir, 12 h without music | 618 (569) | 20 (22) | 4 | 1 | 2.9 (2.1 to 4.8) |
| Noir, 6 h of the track | 677 (687) | 19 (19) | 5 | 3 | 1.2 (0.6 to 2.0) |
| Allround, 12 h without music | 484 (444) | 21 (20) | 2 | 3 | 2.8 (2.2 to 4.0) |
| Allround, 6 h of the track | 555 (555) | 15 (17) | 2 | 3 | 2.7 (0.9 to 3.5) |

The goal was one to three hours between two chapters of a ship in SpaceAmbient.  With music the scenes change more often,
and a chapter follows after about an hour.  A whole story, from casting off to home, is longer than an evening: it takes
nearly twelve hours in SpaceAmbient and Cinematic without music, 5.6 in Noir with it, and the six hours with music hold none
in the other presets.  Those that reach home there were under way when the evening began; the memory carries the others into
the next one.  `python Tools/check_schedule.py --evening SpaceAmbient` prints an evening as a list; so it begins:

```
   0:06  the hauler Northward Line        departure  Space Walk > (Navigation Light) > Solar Transit > Storm Passage; meets the freighter Adele Marrow; a drop took it there
   0:16  the freighter Adele Marrow       homeward   Observation Lounge > Engine Heart > Jump Arrival
   0:24  the ore carrier Black Seam       abroad     Comet Harvest > Sun Forge > Dark Mass
   1:02  the hauler Tamsin Gray           passage    Solar Transit > Chart Room > Ship Flyby > Jump Arrival > Ring Plane Crossing
   1:15  the survey ship Quiet Reach      repair     Ship Docking > Nebula Shipyard > Observation Lounge
```

**Tried and dropped.**  *Entries of the stories among the six variants a scene has in a preset*: 39 entries of Cinematic
changed places, and the solo times of SpaceAmbient moved by up to three seconds, because the show value is shared out over
all scenes of a preset -- so everything a story needs beyond the ordinary show has probability 0 now and counts for nothing.
*Ships taken in turn*, as (110) does it for the lone journeys: Cinematic got seventeen, five of them with half a story; now
the ships with the most chapters come first, and of those the ones that travel there anyway.  *Stories begun one after the
other*: see the first evening.  *The stories' entries in the pool of the roll*: with probability 0 nothing rolls them, but
each took a try of the search, and it ran out of the no-repeat memory more often (SpaceAmbient, twelve hours without music:
28 of 290 rolls brought a scene that was still remembered, 15 of 274 before); they are in no pool of `pickScene()` now.
