# Score notes: the instrument says which notes sound

For the generators of the family: what to send so that every note and every layer of the sound reaches the picture.
25.12.2026; the receiving side is `Source/ScoreCues.*` and `Source/ScoreNotes.h` in Kaleidoscope.

Kaleidoscope hears the music and guesses what plays. A single quiet note over a drone moves the spectrum by a few
percent, and the picture as little. The instrument knows the note. If it says so, the note is in the picture for
certain: at its own place, for as long as it sounds, however quiet it is. And while notes come, the harmony and the tune
that every other scene moves with are taken from them instead of from the analysis.

These two messages join the ones you send already (beat, bar, section, key, drop: `Source/CueReceiver.h`). They are for
the picture alone: they cause no change of scene and keep no time.

## The messages

OSC 1.0 over UDP, one message per datagram, no bundles, to the same address and port as the other cues (`cuePort`).
The prefix is the generator's own: `/phos`, `/tot`, `/parh`, `/eph` or `/noct`. A generator without one takes `/phos`,
as its cue files do.

| address | type tags | arguments |
|---|---|---|
| `/<prefix>/note` | `,iffs` | id, pitch, velocity, voice |
| `/<prefix>/layer` | `,iffs` | number, level, brightness, name |

**A note**

- **id**: a number of its own for every note, 0 or more. Not the key and not the voice slot: count up.
- **pitch**: what sounds, as a MIDI number with fractions, tuning and octave shifts included:
  `69 + 12 * log2( hz / 440 )`. 0 to 136.
- **velocity**: how loud the note is *now*, 0 to 1, as a MIDI velocity means it (0.2 soft, 0.6 ordinary, 1 as loud as it
  gets), times its envelope if you follow one. **0 ends the note.** One that is only very soft stays at 0.01 or more.
- **voice**: one word in ASCII. It is fixed when the note begins, and its beginning says what the picture takes it for:

| taken for | words |
|---|---|
| a drone | drone, foundation |
| a pad | pad, chord, string, choir, organ, cloud, atmo, texture |
| the bass | bass, sub |
| the tune | lead, melod, tune, solo, arp, seq, acid, pluck, voice, vocal, flute |
| a bell | bell, chime, bowl, gong, glass, mallet, marimba, vibra, piano, strike |
| a voice of no special kind | any other word |
| nothing, read and dropped | drum, kick, snare, clap, hat, hihat, tom, cymbal, crash, ride, perc, shaker, rim, noise, fx, riser |

Percussion need not be sent: the analysis hears the drums better than a list can show them.

**A layer** is what one hears as one part of the sound: a strip of the mixer, a source.

- **number**: 0 to 7. It stays with the layer.
- **level**: 0 to 1 in the layer's own range, in decibels: 1 where it is as loud as it gets, 0 at 48 dB below that and in
  silence: `clamp( 1 + dB / 48, 0, 1 )`, dB below its loudest.
- **brightness**: where its sound lies, 0 to 1 over seven octaves: `clamp( log2( hz / 55 ) / 7, 0, 1 )`, hz the centre of
  its spectrum, or the cutoff of its filter if that is all you know.
- **name**: in ASCII; 23 characters are kept. It also says what the layer is: with a word of the table above for a voice
  in it a layer counts as tone, with one for percussion, noise or effects as noise, with neither as half of each.

## What a sender does, and when

| when | what |
|---|---|
| the program starts | `note -1 0 0 all`: every note of this sender ends. Then choose the first id at random (below 2^30) and count up from there |
| a note begins | `note` with a new id, at the moment the listener hears it, like your beat cues |
| it swells, fades or glides | the same id again, once the velocity has changed by 0.05 or the pitch by a tenth of a semitone; at most ten times a second |
| it is released | the same id with velocity 0. A release longer than three seconds: follow it down, and send the 0 when it is over |
| it was struck or plucked and dies away | no need to follow it: velocity 0 when it has lost about half its loudness, the picture lets it glow out |
| **five seconds without a word about a note that sounds, or a layer above 0** | **say it again as it stands** |
| a layer's level or brightness has changed by more than 0.01 | `layer`, at most ten times a second for each |
| stop, pause, panic, all notes off, a jump or a loop of the timeline | `note -1 0 0 all` |
| the preset changes | notes that ring on: nothing. Notes that are cut: velocity 0 for each. Layers that vanish: level 0. Then the new layers |
| the program ends | `note -1 0 0 all`, and level 0 for each layer |

At most 24 notes at once; if there are more, choose those that are heard best. Unison voices, partials and echoes of a
key are one note. A chord that a gate chops keeps its notes: the analysis hears the chopping. A tick of 20 to 60 Hz is
good enough for all of this, and a hundred messages a second are no load.

**Why say it again?** A datagram can get lost. If it was the one that ended a note, the note would hang in the picture for
as long as you play. And whoever starts Kaleidoscope while a drone sounds would not see the drone until its next change.
So Kaleidoscope lets go of a note, or a layer, that it has not heard of for 30 seconds, no matter what else you send:
repeat what sounds every five seconds, and neither can happen. A program that crashes needs nothing more.

**Why an id of its own?** While a note sounds, its id means a change, and the picture glides there. With a voice slot as
the id, the next note of a stolen voice would be a glide of the last one; with the key as the id, two notes on one key
would be the same. After its end an id may be used again.

`Tools/score_notes.py` has a sender that does all this in 40 lines (`class Sender`).

## In a file

A rendered track has its notes in `track.notes.tsv` beside `track.cues.tsv`. Kaleidoscope reads it by itself when it is
given the cue file (`-k track.cues.tsv`). One message per line, tabs between the fields: the second in the audio at which
it is heard, the address, the arguments. `#` begins a comment.

```text
# seconds	address	arguments
0.000	/phos/layer	0	0.100	0.080	Foundation
0.000	/phos/note	1	33.000	0.100	drone
2.400	/phos/note	1	33.000	0.350	drone
8.000	/phos/note	2	76.000	0.700	bell
9.500	/phos/note	2	76.000	0.000	bell
58.000	/phos/note	1	33.000	0.000	drone
58.000	/phos/layer	0	0.000	0.080	Foundation
```

- Nothing has to be repeated: while the file has lines to come, its notes live.
- Every note ends, at the latest where the track does. The ids may count from 1.
- Whoever writes a new `track.cues.tsv` writes a new `track.notes.tsv` too, or deletes the one from an earlier render if
  there are no notes: Kaleidoscope would read it.
- The addresses are `/phos/...` in every generator's files; the other prefixes are understood too.
- **A file of its own, and not lines in the cue file**, because Kaleidoscope up to 1.23.0 refuses a whole cue file for one
  address it does not know, and the video is not made. It never looks at `track.notes.tsv`. So a render app can write
  the file always, for any Kaleidoscope, and Heliacal needs no change.

## The bytes

`/noct/note 17 45.0 0.6 drone`, 40 bytes. Strings end with a null and are filled with nulls to a multiple of four; numbers
are big-endian.

```text
 0  2F 6E 6F 63 74 2F 6E 6F 74 65 00 00   /noct/note
12  2C 69 66 66 73 00 00 00               ,iffs
20  00 00 00 11                           17
24  42 34 00 00                           45.0
28  3F 19 99 9A                           0.6
32  64 72 6F 6E 65 00 00 00               drone
```

Read strictly: other type tags, a wrong padding, bytes too many, a number out of its range or not a number, and the whole
message is refused. It is counted, never half read. (0 to 1 is held to a thousandth, as sums of floats miss it.) So
neither message can get a fifth argument one day. If there is more to say, it will be a message with an address of its
own: on the wire, an address that Kaleidoscope does not know does no harm.

## What Kaleidoscope makes of it

- A note comes up in a fifth of a second to its velocity. After its end it glows out: half of it is left after a second,
  four percent after three. A note that begins and ends within one tick is seen all the same.
- With 24 notes sounding, a louder one takes the place of the softest.
- Up to some 25 new notes a second come to light within a few frames. In a faster rush a note comes up to a third of a
  second late, and one that is over by then may be left out. A rush never costs a held note its place.
- **Harmony** in every scene follows what the drones, pads and other voices hold. The bass counts too, and its notes for
  a second longer; leads and bells count a quarter, and for three seconds longer. So a tune over a held chord changes
  nothing, and an arpeggio is one chord. A held chord under the name `lead` would count too little: call it a pad.
- **The tune** is the lead's newest note, or else a bell's, or else the top of the chords. A voice may pause for two
  seconds before the next kind takes over.
- **Strokes**: a note's first velocity says how much of a beginning it is, against the loudest of the last minute. A
  lead or a bell counts fully, a bass 0.7, a pad half, a drone a quarter. A pad that swells from nothing begins at 0.01
  and lights nothing.
- The crossfade from the analysis to your notes takes three seconds. Eight seconds after the last note it goes back, over
  five. Layers have one of their own.
- The latency setting holds notes and layers back like the other cues.

## Checking a sender

```text
python Tools/score_notes.py listen --port 9000      # a live sender against this page's rules (Kaleidoscope closed)
python Tools/score_notes.py check track.notes.tsv   # a file
python Tools/score_notes.py play                    # and the other way round: a made-up piece for Kaleidoscope
```

`KALEIDO_CUE_DECODE=<file> Kaleidoscope.exe -q` prints what Kaleidoscope itself reads, one line per message
(`note 17 45.0000 0.6000 drone`, `layer 0 0.1000 0.0800 Foundation`): from a `.tsv`, with the seconds in front, or from a
capture of datagrams, each after its length as a big-endian 32-bit number.
