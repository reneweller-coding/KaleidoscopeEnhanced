## 25.12.2026 (NNN): one photo through several labs

Each laboratory takes a photo apart in a way of its own, but the photo changed about as often as the lab, so nobody could
see that it was the same picture in five ways.  Now a visit to a lab becomes a journey now and then: three to five labs
follow each other with the same photo, and one hands it to the next at the moment it stands whole.

**The plan** (`Source/LabJourney.h`, no GL and no clock, like the VoyagePlanner).  When the scheduler rolls a lab, one
visit in five sets out (`labJourneys` in the preset's head, 0.25 where it is absent, 0.4 in Psychedelic; never within five
scenes of the last journey).  No lab comes twice, and never two of a kind in a row: `kindOf()` sorts them by what one sees
-- mirrors, cells, sheets, smears, lenses, maps, prints; a lab outside the table is a kind of its own.  Of those that fit
one of the half that was on longest ago is taken.  A visit takes 34 to 54 % of what a lab stays alone, 38 to 110 s.  The time
counts as lab time (`LabClock`), so the preset's `labShare` holds: after a journey the show leaves the labs longer.

**Who can take part.**  The scheduler asks each scene once (`EffectShader::canStandWhole()`, without GL): the 25 labs in
acts whose picture is made of the looks of `labActs()`, and the flat chain lab that plays in acts.  Not the 3D labs and the
tunnel, where the photo is a world and not a picture, and not the MemoryLab, whose picture is what it remembers.
SpaceAmbient has two such labs and therefore no journeys; Noir has three, and always the same three.

**What a lab is asked** (`LabStand` in `Source/LabScene.h`): *together* (you are a stop: your whole photo is the first one,
no second photo, no tunnel), *home* (go to the whole photo and stay; if you come on with this, begin there), *way* (in so
many seconds) and *clock*, on which the whole photo drifts.  The answer is `standsWhole()`.  How a lab gets there is its
own business:

- The labs in acts turn every look down by the new uniform `labRest`; without a look `labActs()` shows the photo.
- The chain lab uses its rest between two worlds (section (108)): the world joins, stands, and -- this is new -- breaks up
  again as the same world, since what follows is another lab and not another world.

Both had their own idea of where a whole photo lies: 0.92 of it with the labs in acts, 0.9 with a slow turn and drift with
the chain lab, up to three percent of the height apart, which a cross-fade shows as a double picture.  On a journey they
share the chain lab's place, on the journey's clock (`labPhotoPlace()`); off a journey every lab shows what it showed.

That was not enough: the first film had double outlines at the rim at its first hand-over.  Fitted against the photo
file, SeparationLab had it about 2 degrees further round than BandLab, turned after the scene was drawn.  It is the rig
`flat` of nearly every flat scene, a slow roll of up to 2 degrees with a phase of its own in each.  A lab's rig now fades
out as the lab goes back to the photo and in again as it leaves it (`EffectShader::labWholeness()`).

**The hand-over** (`SceneScheduler::handsOver()`).  The lab is asked for the whole photo when its visit is over, or from 60 %
of it on when the music turns: a section, a drop, an abrupt new harmony, or a phrase that begins in the few seconds it
takes to get there.  Once the photo has stood for 0.8 s, a plain cross-fade of 2.5 s (calm presets: 4 s, below their floor
for scene fades, since only the tones differ) goes to the next lab, which begins whole and stays so until 0.8 s after
the fade.  A lab that has not got there after 22 s hands over as it is.  Musical cuts wait for the whole photo; a jump by
hand, the remote and the picture guard do not, and a held look (pin) stays in its looks.  The photo's own clock waits
from the fade into the first lab until the last one leaves (`holdsPhoto()`); a photo asked for by hand still comes.

**What lies over it.**  The first film of a journey showed a kaleidoscope where the BandLab had its photo whole: the
overlay FxChain, which walks chains of its own over the finished picture.  From the first lab's fade until the last lab leaves only overlays that leave the picture where
it is may lie over it (the list that already guards the models), and one that does not leaves with the first lab.  One
chosen by hand stays.

**Checks.**  The self test plays 20000 scene changes (8 checks).  `--schedule` writes a line `labtrip`, and
`Tools/check_schedule.py` has the rule of the same name; `--evening` prints the journeys with their times.  The plan run now reads the chain labs with their
passes, as the show does; without them the flat one never took part.

An evening of two presets (6 h of silence, 3 h of the 128-BPM structure track; no violation):

| preset | music | journeys an hour | of the visits to labs | labs a journey | a visit | share of the labs |
|---|---|---|---|---|---|---|
| Psychedelic | silence | 2.8 | 33 % | 4.2 | 70 s | 50.2 % of 50 % |
| Psychedelic | 128 BPM | 4.3 | 27 % | 3.9 | 50 s | 50.3 % of 50 % |
| Ambient | silence | 1.0 | 19 % | 4.0 | 89 s | 34.5 % of 35 % |
| Ambient | 128 BPM | 0.7 | 12 % | 4.5 | 65 s | 34.8 % of 35 % |
