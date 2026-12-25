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
