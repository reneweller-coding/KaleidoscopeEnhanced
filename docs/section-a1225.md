## 25.12.2026 (NNN): the analysis in stages -- processBlock and the conditioner taken apart, and not one bit moved

`AudioAnalyzer::processBlock` was one function of 2283 lines, `AudioConditioner::update` one of 936.  Whoever wanted to
hear one thing more had to find a place in the middle of them, and could not know what they moved by it.  They are
thirteen and fifteen stages now, each with its own state, and there is one place where a new listener goes.  Nothing
that comes out has changed, to the last bit.

**Why it had failed before.**  An earlier try to lift ten stages out was undone: it moved three of the 23 published
features, first by 3.4e-6, then, through the feedback, by up to 35 %.  Its verdict was that it takes a context struct or
a pinned floating-point model.  This time it was the struct: `AudioFrame` (Source/AudioFrame.h) carries the block from
stage to stage, and a stage is a class with `process( AudioFrame & )`.  The compiler's model needed no pinning:
`/fp:precise` on SSE2 contracts nothing.

**The analyser** (`Source/`, one file pair each, free of Qt and OpenGL; `processBlock()` is their list):

| stage | what it finds |
|---|---|
| `BandLevels` | six bands, level, gain, the descriptors of the sound's colour |
| `BeatDetector` | kicks, onsets, the visual pulse, beat or drone, a new track |
| `BeatGrid` | tempo (`TempoTracker`), beat phase, the bar's "1", how rhythmic |
| `MoodModel` | arousal, valence, the pace of the show |
| `SpectrumAnalysis` | FFT, 32 bands, the onset functions, rolloff, spread, roughness |
| `DrumHits` | kick, snare, hat: band groups and `DrumSeparator` |
| `SectionDetector` | where a section begins, and whether it was heard before |
| `HarmonyTracker` | chroma, key, mode, the harmonic change, the harmony's hue |
| `SpeechGate` | music, or somebody talking, or silence |
| `DropDetector` | build-up, drop, the DJ's stop |

After them the tapped tempo or the external clock is laid over (`followClock()`), and then come the listeners,
`AudioAnalyzer::listen()`: `MelodyTracker`, `StereoImage`, `Waveform`.  **A new one goes there.**  It gets the whole
frame -- samples, spectrum, bands, onset functions, hits, tempo and beat phase, chroma, form, the block's length in
seconds --, writes fields of its own into `AudioFrame::out`, and nothing in the analysis reads them: it cannot change
what was there before.  It takes a class, a member, a line in `listen()` (one in `beginSong()` if it forgets with a new
song), and its fields in `AudioFeatures`.

**The order is part of the result.**  Nothing in the frame is cleared between two blocks, and in a dozen places a stage
reads what a later one left there in the last block: a beat is judged by how ambient the music was a moment ago.  Those
places say "the last block's".  Move no stage without looking for these words.

**The conditioner** (`AudioConditioner.h`): fifteen private stages, `Bands, MusicGate, Clock, CalmMusic, Swell,
MelodyRing, Symmetry, Motion, Harmony, Pulses, Chase, Descriptors, Drop, Camera, Direction`, each with its state and a
`step( Step & )`; `Step` holds the raw features, the context, the working copy and the few values the stages hand on
(gate, beat phase, calm, swell, kick ...).  What can be read from outside is unchanged.  A newly published value gets
its speed limit in the stage it belongs to, or in one of its own.

**The proof** is a new mode of `Tools/analyzer_regress.py`:

    python Tools/analyzer_regress.py --against OLD.exe [--wav FILE ...] [--only TEXT] [--times N]

Both builds write everything they put out, for every block, as raw bytes (`PresetEditor --features-raw`): every field
of `AudioFeatures` as the analyser publishes it and as the conditioner hands it on, and the seventeen signals the
conditioner has outside of it, in a plain show and in an eventful one; the four trace files and all printed lines are
compared too.  The fields are read from `Source/AudioFeatures.h`, so none can be forgotten.  Where two builds part, the
fields are listed in the order of time, and the first one is the cause.  Fields that never moved are named: equal
silence proves nothing.

The numbers: 29 inputs -- the synthetic tracks of the project; a made-up one that goes through the analyser's branches
(silence, groove, build-up, drop, stop, chords under a melody, syllables, clipping, single clicks, a swung groove) in
stereo, in mono and in six channels at 96 kHz, and once more with each of the 14 switches of the environment; four
ambient and four beat pieces of two to three minutes --, 311,170 blocks, 518 columns (121 fields twice and 17 signals,
in two shows), 476,090,100 values: identical to the last bit, the traces and the printed lines as well.  One field never
moved, `sectionThreshold`: it is a constant.  That the comparison sees a difference was tried too: with
`KALEIDO_OWN_RANGE=0` for the new build alone it names 25 columns, the first of them different by 2e-7.

Not in it, because they hang on the wall clock or on a device: the tapped tempo, the external clock (the self test has
some of it), recording, the live input.  Their code moved as it stood, and no stage reads a field that the clocks
overwrite before it has written it itself.

**What it costs.**  A block of 10 ms takes about 150 us as before: old and new build in turns, 0.7 to 2.2 % more (+-2;
the old build against itself differs by up to 1.3 %), the conditioner 0.9 instead of 0.8 us.  The first form lost more.
A loop over the samples that keeps its filter in a member reads and writes the member at every sample, because the
compiler has to assume that the output it writes through a pointer may be that member.  Six such loops (the bands, the
channels' bands, the three rings, the replay) hold their state in locals and put it back at the end; the bits are the
same.

**Found on the way, and repaired in a step of its own: a counter that grows coarse.**  `BeatGrid` counted the sample
frames in a `float`.  From 2^29 frames on (3.1 hours at 48 kHz) a block of 480 counted as 512, and the kick intervals
came out 6.7 % too long; from 2^33 on (49.7 hours) the counter stood still, and no interval was measured any more
(blocks of 441 frames: wrong from 0.8 hours on, at rest after 54).  The show is meant to run for days.  Now the frames
are counted in 64 bits, seconds and intervals are doubles, and only the small difference is a float; below 2^29 frames
not a bit moves.  The self test starts the counter at 4 and at 60 hours and wants the tempo, the kicks and the beat of
the first minute, block by block; with the old counter it read 120.1 and 0 BPM where 128 were played.

**Its brothers**, looked for in every stage, in the conditioner and in what the two feed:

* The phrase (`AudioConditioner`) summed the beats since the last drop in a `float`.  At 120 BPM and 60 frames a second
  it ran 5.5 % too fast from 4.6 hours without a drop on, at 144 frames 12.5 %, and stood still after 36.  A double; the
  self test plays ten hours without a drop, and the phrase ends when it should (0.001 s off; 6.6 s with the float).
* The camera's drift and shake (only with `calmMotion` off) were sines of seconds in a `float`: at 39.7 rad/s the shake
  moved in steps of a thousandth of a turn after half an hour and of a tenth after a day and a half.  The turn is taken
  off in double now.
* The clocks of the log lines of `DropDetector` and `SectionDetector` stopped at a million blocks, after 2.8 hours.
* A recording of more than 6.2 hours wrote a wrapped size into its WAV header.  It writes the largest one now, and what
  goes by the file's length finds all of it.

Looked at and left, for they are bounded, only compared with something small, or good for a hundred days and more: the
silence and gap counters, the own ranges, the per-beat and per-section integers, the millisecond clocks of the tapped
beat and the external clock (`qint64`), MIDI ticks; `FeatureDelay`, `TempoTracker`, `AudioFrame::time` and the
conditioner's three accumulators were doubles already, and `DrumSeparator` has nothing that grows.

### A listener: the pattern of the bar (`GrooveTracker`)

Everything the analysis told so far answers a hit after it has been heard.  Dance music repeats its bar, so most hits
can be known beforehand, and a movement can ARRIVE with the hit instead of starting with it.  The class lays sixteen
places over the bar and learns for three registers (35-150, 300-2500, 7000-14000 Hz: kick, snare, hats) how strong and
how frequent a hit is at each of them.  The conditioner turns the time to the next hit that is due into a ramp
(`grooveRamp`): soft up over at most 0.75 s, at its highest with the hit, down within 0.14 s, as high as the hit is
sure, at most 11.5 a second.

*Does it foresee?*  Thirteen pieces (nine demos of the own generators, four of the user's):

| | hits foreseen | foretold and not come |
|---|---|---|
| low | 87 % | 24 % |
| middle | 88 % | 18 % |
| high | 83 % | 22 % |

Half of the hits come within 6 ms of the time foretold, nine tenths within 27.  What it says of a hit's odds is true:
where it said 0.95, 0.94 came, 0.85: 0.85, 0.65: 0.68, 0.35: 0.38.  Chance is right for 35 to 56 % of the hits and
wrong for 48 to 69 % of what it says.

*Do the ramps arrive?*  Analyser and conditioner at 60 frames a second, the blocks in bursts, a minute of eight
pieces: in the four with a beat 74 to 100 % of the ramps' peaks lie on a hit (within 50 ms), the median 2 ms early to
10 ms late, nine tenths within 25; mean height 0.81 to 1.0.  In three of the four calm ones the ramps rest for 99 to
100 % of the time; the fourth has a slow beat, and they come at half height for half of the time.

*Its confidence* comes from two measures, and either is enough.  That the bar goes up and down where the pattern does
(the correlation) is not: a piece whose sixteen places all have hits shows nothing there, and the goa demo, with 93 to
97 % of its hits foreseen, stood at 0.47.  So it also counts how exactly the hits that were due came -- chance would
spread them evenly between two places.  Together: the goa demo 0.83, all thirteen 0.58 to 0.98, drones 0.08 to 0.11
(99 % of the time below 0.46); the ramps open between 0.35 and 0.6.  When the music stops, the pattern is counted on
for a beat or two and dies.

*Departure* is the last beat's distance from the pattern against the piece's own habit (its mean over 25 s): 0 for
more than nine tenths of the time, 1 in a fill or a break.  Density, syncopation (Longuet-Higgins and Lee 1984, within
the beat) and swing are read off the pattern.

*Its grid* is its own: a pattern needs one that stands still under it and that its own hits steer.  It is no better
than `BeatGrid`'s -- on 18 songs with tapped beats 78 against 75 % of the beats, both with the right tempo for 94 % of
the time --, so nothing else was changed over to it.  Place 0 is a beat; the phrase finder
(below) turns it to the bar's first.

*Tried for the onsets* (how well the hits are foreseen, F): the widened rise of `superFlux` 76, `groupOdf` 70, the rise
of the log spectrum between two blocks 82, over two blocks 82; the third is three sums beside a loop that runs anyway.
Turned down by 20 and 34 dB the same pieces give 81 and 80.

*Cost:* 4 to 9 us of the block's 150, most of it a look for the grid every half bar (about half a millisecond).

*Seen on the way:* drums alone read as speech.  The self test's made-up bar of kick, snare and hats took the music
gate down to 0.05 while the pattern stood at a confidence of 1.  Mended: "Drums alone are music" below.

### The phrase finds its place (`PhraseFinder`)

The clock of bar and phrase counted from the first beat it heard, and a detected drop set it right.  Against 15 demos
with a score and 18 songs with annotated sections: **the bar's first beat was right in 31 % of the demos' bars and in
24 % of the songs' -- a guess is right in 25** --, a section began on the phrase's line in 18 % (demos).

Now every beat line is measured for eight kinds of change (bands, chords, the three registers, before and after it); how
unusual each is among the last 160 lines says how much more likely the line begins eight bars, four, two or one.  (How
much, is learnt from the same 33 pieces; judging each with what the others had taught gave the same.)  A hidden Markov model whose states are the 32 beats counts along and collects it.  A
drop speaks for the lines beside it, another count has to be half as likely again as the one that is shown, and the sum
over the counts of one place in the bar tells the bar's first beat even where the phrase is not known.  From 0.5 on (0.65 for the bar) the clock goes
by it, down to 0.35 (0.5); below, it counts as before, on from where it was.  A score that is played along goes before
all of it.  The way to a new count is `glideClock()`'s: no jump, never backwards, at most twice the pace.

*Bar lines right, before and with it*, the whole way from the samples to the shader's `audioBarPhase`, the first 130
seconds of four demos and four songs (per cent; a guess: 25): 79 -> 93, 41 -> 100, 29 -> 95, 14 -> 15; 27 -> 27, 20 -> 20,
17 -> 83, 21 -> 41.  On average 43 -> 69 and 21 -> 43, no piece worse, not one step backwards.  Where nothing has
changed, the finder has not been sure in these two minutes: it takes the time of two or three phrases.

*The phrase* at the sections' beginnings, over all of the 33 pieces: the finder names the right one of the 32 counts in
46 % on the demos (the right half of the phrase in 58 %, the bar in 69 %), the clock before it in 18 (19, 39); chance 3.
On the songs 26 against 23, chance 15.  **So the phrase is a gain on music of strict eights and hardly one on songs;
the bar is a gain on both.**

With the finder sure of the bar, the downbeat pulse and the pattern of the bar follow it too, and `phraseSecsLeft`
comes from the pattern's tempo: the phrase is right even where `BeatGrid` counts at half or double the tempo.

*What still goes wrong:* half a phrase (sixteen beats) too early or too late is the commonest error -- the music
changes at both --, and in two trip-hop demos the bar is one beat off for good.  The songs' annotations are uncertain by
whole beats, so their numbers say less than the demos'.

### The layers of the sound (`SoundLayers`)

Fixed bands cut a pad in two and add a bass to a drum.  Five layers are learnt instead from the last forty seconds
(four spectra a second, 40 bands, dB over each band's floor; HALS: Cichocki and Phan 2009).  Learning goes on from
where it stood, so a layer keeps its number; one that carries less than 3 % or doubles another fades out in 1.5 s, and a
new one fades in over 3 s where the others explain the sound worst.  The spectrum is the chroma's long one: no FFT more.

*How much of the next five seconds five numbers explain* (learnt before, judged on what comes; per cent):

| | ambient 1-4 | beat 1-4 |
|---|---|---|
| five learnt layers | 81 73 58 56 | 84 67 78 65 |
| five fixed bands | 17 63 24 29 | 73 61 54 49 |

Two layers' levels are little alike (correlation 0.18 to 0.35).  In a made-up sound of five sources each source had a
layer that followed it with 0.96 to 1.00 once forty seconds had been heard, 0.6 to 0.9 before.  Eight places are
published, for a generator that names its own layers; the program's fill five.  5 to 6 us a block, in it a step of a third
to half a millisecond four times a second.

### The bass (`BassLine`)

The note is read from the lows with YIN (de Cheveigne and Kawahara 2002) at 2400 samples a second and counts when it
holds for four blocks, so that a kick, whose pitch falls, is none.  Judged on ten finished mixes against their separated
basses: **right for 77 % of the time**, an octave off for most of the rest.

**The beginnings of its notes do not carry.**  Of the changes it told only 36 % were some, and it met half of the true
ones; read once per sixteenth of the pattern's grid it met 17 to 23 %; the best of four readers (every pitch followed at
once, a Viterbi without a look back) had the note right for 83 % and its changes no better.  So there is no pulse for
them: what is published is where the bass is (`bassPitch`, gliding), where that lies in the piece's own range
(`bassLean`, 0 while none sounds) and how much of the last seconds had a clear note.  Whoever wants the bass's hits has
the low register's pattern.

### All four at once

Eighteen pieces, the first 130 seconds, analyser and conditioner together: no value that is not finite; five layers at
work in every piece, their levels at most 3 a second and little alike (mean correlation -0.16 to 0.25), where they lie at
most 0.7 a second and only behind a birth; the bass sure for 66 to 100 % of the time and in its own range at most 2.6 a
second; the ways to the next hits present for 82 to 100 % of the time in the pieces with a beat, 0 to 3 % in three of the
four calm ones (the fourth has a slow beat) and 0 % in a ritual demo without a bar.

**For the shaders** there are nineteen inputs more in `Source/AudioInputs.def` (the handbook's table has them), fourteen
of them for formulas too: `audioKickNext`, `audioSnareNext`, `audioHatNext`, `audioGroove[48]`, `audioGrooveBar`,
`audioGrooveSure[3]`, `audioGrooveConf`, `audioFill`, `audioDensity`, `audioSyncopation`, `audioSwing`, `audioBarConf`,
`audioPhraseConf`, `audioSoundLayerLevel[8]`, `audioSoundLayerBright[8]`, `audioSoundLayerTonal[8]`, `audioBassPitch`,
`audioBassLean`, `audioBassConf`.  In a scene that reads none of them, the
bar, the phrase and the downbeats are what changes.

### Drums alone are music (`SpeechGate`)

The gate adds up four traits: pauses and the middle register speak for a voice, a repeating level and lows for music.
Drums alone pause like a voice.  The pattern's confidence is no way out by itself: words spoken to a beat reach 1.0, as
sure as any drum.  Two things a voice cannot do tell them apart:

| | voices (4 texts, 7 rows of words to a beat) | drum tracks of ten pieces | made-up kits (5) |
|---|---|---|---|
| share of the level at 30-60 Hz | 0.01-0.04 | 0.31-0.90 with a kick, 0.02 without | 0.39-0.43 with a kick |
| sounds that set in within one block of 10 ms, in any 6 s | 0-0.25, mostly 0 | up to 1.0; the one without a kick 0.70 | 0.6-1.0 |

Either of them keeps the gate at 0.5 at least, and with a sure pattern (`grooveConf` from 0.4 to 0.7) at 1: from 0.5 on
the picture answers.  It reads the pattern of the block before, since the groove listens after the gate.  Silence is
still no music.

In `analyzer_regress.py`'s made-up `structure128` the gate dips less in the breaks (mean 0.991, now 0.998, the
lowest value 0.88): too little for that check to call it moving, and the baseline says so.

*The gate's value after 10, 20 and 30 seconds:*

| | before | now |
|---|---|---|
| hand drums without a kick (the one drum track of ten that failed) | 0.11 0.38 0.40 | 0.53 1.00 1.00 |
| made-up: kick, snare and hats | 0.19 0.12 0.06 | 0.93 1.00 1.00 |
| made-up: one kick and one snare a bar | 0.11 0.03 0.00 | 0.56 0.70 1.00 |
| made-up: strokes on a rim | 0.11 0.01 0.00 | 0.56 0.95 1.00 |
| made-up: hats only | 0.27 0.42 0.34 | 0.53 0.99 1.00 |
| the other nine drum tracks, lowest of the three | 0.83 | 0.94 |
| the eleven rows of speech | | the same to the last digit |

Not mended, and as before: words that a machine repeats exactly on the beat read as music by their repeating alone.  The
voices are synthetic ones; the recordings that `Tools/speech_gate_corpus.md` was made with are not kept, so a real
recording has not been through the new rule.

### Clocks that only grow (`LoopClock.h`)

A float that only grows gets coarser.  After 18 hours the show's seconds move in steps of 1/128 s, after three days in
steps of 1/32: what turns with them moves in jerks.  The clocks are kept in double now, and a shader gets either the
finished value or one that starts over where nobody can see it:

* `loopClock()` starts over after 2000 pi (1 h 44 min as seconds).  Every rate in the shaders concerned is a whole
  multiple of 0.001, so each of them is then at a whole number of turns.  Until then it is the old value, bit for bit.
* `loopDrift()` starts over after a whole number of cells, for a noise that drifts.  Such a noise is not periodic, so the
  shader's lattice repeats with it (`loopCell()`).  The first 900 cells are the old noise, bit for bit; at the seam the step
  is below 0.00003, where the old noise would have jumped by up to 0.96.

| use | was | is |
|---|---|---|
| Present.frag: lamps, mirror ball, stars, warp | seconds in a float | `loopClock()` |
| Present.frag: the artist picture's frayed edge | noise at 0.05 x seconds | `loopDrift()`, a uniform of its own (`edgeDrift`) |
| the two lights' direction | sine of a float | computed in double |
| Smoke3DSim, PhysarumAgents | seconds and `audioAdvance` in floats | `loopClock()` of the double ones |
| FluidSim's flow | the same, through noise | `loopDrift()` |
| the trails' ripple and flow | sums in floats | sums in double, `loopClock()` |
| compute effects: flame, particles, boids, fluid jet, cloth | sums in floats | sums in double, `loopClock()`; the particles' curl `loopDrift()` |
| boids: two rates that are no multiples of 0.001 | derived in the shader | a phase each (`tiltPhase`, `kickTurn`) |
| compute effects that wait ("every 45 s"), idle ones to be freed | differences of floats | differences of doubles |
| AudioConditioner's day phase and test pattern | started over after 77.8 h | after 2 h 20 min, a multiple of both |
