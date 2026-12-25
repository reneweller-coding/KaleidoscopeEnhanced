## 25.12.2026 (NNN): the instrument says which notes sound -- two messages, and a state that cannot jump

What (114) had left weak: a single quiet note over a drone moves the picture by 2.5 to 4.5 %, because it moves the spectrum by as little.  The
generators know the note.  They can say so now, live and in the files beside a rendered track: `/<prefix>/note` (id, pitch, velocity, voice)
and `/<prefix>/layer` (number, level, brightness, name), in the same words from every one of the family.  `docs/score-notes.md` is the page for
whoever sends them; this section is about the receiving side.  **What the picture makes of it comes in a second step**: here nothing that is
drawn has changed yet.

**Where it goes.**  The decoder (`ScoreCues.cpp`) is as strict as for the other cues, and also holds the numbers to their ranges.  A note or a
layer goes past the scheduler and past the beat: with nothing but notes coming in, `ScoreCues::Frame::live` stays false and a scheduler tick
comes out byte for byte as the audio made it.  It waits for the feature delay like every cue.  `ScoreCues::notes()` is the state.

**The state** (`Source/ScoreNotes.h`, free of Qt and OpenGL): 24 slots for the notes that sound and those that still glow, eight for the layers.
Whatever is later weighted with the level of its note cannot jump:

* A note keeps its slot from its first moment to its last, and a slot takes another note only when it is dark; then its pitch, age and voice
  change at once.  A note that finds all taken gets the slot of the faintest one, as soon as that is out.
* A level goes to what was played through two equal low-pass stages, solved exactly for each step.  One stage has a corner where a note
  begins; two solved exactly have none, do not overshoot, and give the same light at 30 and at 240 pictures a second.  Up in 0.2 s; after the
  note's end half of it is left after a second, 4 % after three.
* `presence()` says how far the notes speak for the music, over some seconds in both directions: the crossfade for the second step.

**Embers make room.**  An ember lives for five seconds, and with 24 slots a sequence would soon find none free.  Three rules keep a note from
waiting, and from costing another one its place:

* An ember fades faster the more notes sound or have begun after it: at its own speed with up to fourteen others, fifteen times as fast from
  twenty on.
* The ember whose slot is wanted goes the faster the fainter it is, so that the steepest step stays that of a bright one (15 % in a frame).  One
  of a few percent is out within the frame.
* When every ember is promised to a waiting note, the waiting notes are weighed with the others: one that is over by now gives way first, then
  the softest.  So a rush costs no held note its place as long as no more than 24 sound at once.

Two minutes of notes at random times, 0 to 0.4 s long, and of chords struck evenly (a replica of the class in Python, 60 frames a second):

| notes a second, over held ones | a frame or more late | the latest | light left to an ember |
|---|---|---|---|
| 4, eight held | none | | 86 % |
| 9, six held | none | | 65 % |
| 16, four held | 0.2 % | 2 frames | 49 % |
| 24, four held | 7 % | 4 frames | 32 % |
| 37 in chords of four, four held | 80 % | 15 frames | 22 % |
| 56 in chords of six, four held | 76 %, and 14 % never | 20 frames | 8 % |

Tried and dropped: to count only the notes that began later (six held notes under nine a second: 504 of 522 found no slot free); to clear every
slot in the same third of a second (that looked right for as long as the notes came evenly spaced; at random times half of them waited at
sixteen a second, up to 0.28 s); and to push out the softest note that sounds once every ember is promised.  With the last one the chords of six
drove the held notes from their places 44 times a minute, with ten notes sounding at once at most.  The self test came upon it by a figure
that was too large.

**Changed against the plan**, each for a reason that the page gives to the senders as well:

* *What sounds is said again every five seconds, and every note lives for itself.*  The plan let a note live as long as its sender
  says anything.  But a datagram can get lost; if it was the one that ended a note, the note would hang in the picture for as long as the
  synth plays on.  Now a note goes 30 s after the last word about *it*, and a drone that began before Kaleidoscope was started appears
  within five seconds.
* *`note -1 0 0 all` ends every note of its sender*: at its start, at a stop, a panic, a jump of the timeline.
* *A file of its own.*  Kaleidoscope up to 1.23.0 refuses a whole cue file for one address it does not know, and the video is not made.  Notes and
  layers therefore lie in `track.notes.tsv` beside `track.cues.tsv`; `-k` reads it by itself, and the older versions never look at it.  A
  file says each note once: while it has lines to come, its notes live.
* *Percussion is read and dropped*: the analysis hears the drums better than a list can show them.

**Found on the way.**  With a latency below zero the cues of a *file* in a live run waited twice: `ScoreCueFile` held them back by the feature
delay, and `ScoreCues` held them back again; and a file's beats reached the beat clock late, which those from the socket never did.
`ScoreCueFile::setDelay()` is gone, there is the one delay in `ScoreCues`.  (Exports and scene plans have no feature delay, nothing changed for
them.)

**Without a synth.**  `Tools/score_notes.py` (standard library only) plays a made-up piece of two minutes as a sender should (`play`; `--die 40`
falls silent without a word), writes it as a cue file (`write`), and holds other senders to the page's rules (`check` a file, `listen` to a
port).  `capture` writes its datagrams and what the program should print for them: 1732 messages with each of the five prefixes,
and not one line differs; nor in the piece's two files (1583 and 34 lines).  `KALEIDO_CUE_DECODE` reads cue files as well now.

**Checked** in `Kaleidoscope.exe -q`: 334 passed, 44 of them new.  The decoder: the 40 bytes of the page's example built by hand,
every length a datagram can be cut to, wrong type tags, padding, prefixes and ranges, NaN and infinity.  The way through: a note and a layer over
the real socket, the scheduler's tick byte for byte what it was, the feature delay, the file beside the file, a file that starts over, a faulty
line that refuses both.  The state: a note comes up from a tenth to nine tenths in 0.17 s and is dark 4.9 s after its end, with the same light at
30, 60, 120 and 240 pictures a second; a drone that is repeated stands for five minutes without a ripple; a sender that dies, an end that got
lost; 200 seconds of notes, 2 to 200 a second, with 15 % as the largest step in a frame; and what the shaders will get.

Beyond it: the scene plans of half an hour (`--schedule` with a generator's cue file; Club, Ambient, Allround: 233 changes) are byte for byte those of
1.23.0, and stay so with 4749 lines of notes and layers beside the cues.  1.23.0 itself loads a cue file with the notes beside it as ever, and
stops at once if the same lines stand in it.  The check that no held note loses its place fails with the rule that was dropped.  Not tried yet:
a real synth as the sender, a live window, an export.
