# -*- coding: utf-8 -*-
"""score_notes.py -- notes and layers without a synth: a sender with a made-up piece, and a check for real senders.

docs/score-notes.md says how a generator tells Kaleidoscope what it plays: `/<prefix>/note` and `/<prefix>/layer` over
OSC/UDP while it sounds, or the same as lines of `<track>.notes.tsv` beside a rendered track.  This tool does both
with a calm piece of two minutes (a drone, chords, single bells over them, a tune, a bass, four layers), and it reads
what another sender says and names what breaks the rules of that page.  Standard library only.

    python Tools/score_notes.py play [--port 9000] [--prefix noct]   # live; ctrl-C ends all notes, as a stop button would
    python Tools/score_notes.py play --die 40                        # ... after 40 s not another word (a crash)
    python Tools/score_notes.py write DIR/piece                      # piece.cues.tsv and piece.notes.tsv
    python Tools/score_notes.py capture FILE                         # its datagrams, and FILE.txt: what the program
                                                                     # prints for KALEIDO_CUE_DECODE=FILE ... -q
    python Tools/score_notes.py check piece.notes.tsv                # a file against the rules
    python Tools/score_notes.py listen [--port 9000] [--seconds 60]  # a live sender against the rules (it gets the
                                                                     # datagrams, so not while Kaleidoscope listens)

check and listen end with 0 if every rule was kept, with 1 otherwise.
"""
import argparse
import io
import math
import os
import random
import socket
import struct
import sys
import time

PREFIXES = ("phos", "tot", "parh", "eph", "noct")
REPEAT = 5.0        # s: what sounds is said again this often
LATE = 10.0         # s without a word about something that sounds: the check complains (Kaleidoscope waits 30 s)
MOST_NOTES = 24     # notes that sound at once
MOST_RATE = 12      # messages in any one second about one note or layer (the page says 10; two for the jitter)
LENGTH = 120.0      # s of the made-up piece


# ---------------------------------------------------------------------------------------------- OSC 1.0, one message

def osc(address, *args):
    """The datagram of one message: strings ended and padded with nulls to four bytes, numbers big-endian."""
    def text(s):
        b = s.encode("ascii") + b"\0"
        return b + b"\0" * (-len(b) % 4)

    tags, data = ",", b""
    for a in args:
        if isinstance(a, int):
            tags, data = tags + "i", data + struct.pack(">i", a)
        elif isinstance(a, float):
            tags, data = tags + "f", data + struct.pack(">f", a)
        else:
            tags, data = tags + "s", data + text(a)
    return text(address) + text(tags) + data


def parse_osc(data):
    """(address, arguments) of one datagram; ValueError where it is not the specification's."""
    pos = 0

    def text():
        nonlocal pos
        end = data.find(b"\0", pos)
        if end < 0:
            raise ValueError("a string without an end")
        s, stop = data[pos:end], end + 4 - end % 4
        if data[end:stop] != b"\0" * (stop - end):
            raise ValueError("a string that is not padded with nulls to four bytes")
        pos = stop
        return s.decode("ascii")

    def number(form):
        nonlocal pos
        if pos + 4 > len(data):
            raise ValueError("an argument is missing")
        pos += 4
        return struct.unpack(form, data[pos - 4:pos])[0]

    address, tags = text(), text()
    if not tags.startswith(","):
        raise ValueError("no type tags")
    args = [text() if t == "s" else number(">i") if t == "i" else number(">f") if t == "f" else None for t in tags[1:]]
    if None in args or pos != len(data):
        raise ValueError("arguments that do not fit the type tags %s" % tags)
    return address, args


# ---------------------------------------------------------------------------------------------- the made-up piece

def piece():
    """The piece as a generator would say it: sorted [(seconds, "note" | "layer" | "bar" | "key" | "section", args)]."""
    out, count = [], [0]

    def note(voice, pitch, start, end, top, rise=0.0, fall=0.0, glide=None):
        """One note; a swell is followed in steps of 0.05, a glide is one change of the pitch half way."""
        count[0] += 1
        last, k = None, 0
        while start + 0.1 * k < end:
            t = start + 0.1 * k
            level = top * min(1.0, (t - start) / rise if rise else 1.0, (end - t) / fall if fall else 1.0)
            level = max(round(level, 2), 0.02)       # 0 would end it
            now = (pitch if glide is None or t < 0.5 * (start + end) else glide, level)
            if last is None or abs(now[1] - last[1]) >= 0.05 or now[0] != last[0]:
                out.append((t, "note", (count[0], float(now[0]), now[1], voice)))
                last = now
            k += 1
        out.append((end, "note", (count[0], float(last[0]), 0.0, voice)))

    note("drone", 33.0, 0.0, 112.0, 0.6, rise=8.0, fall=8.0)
    note("drone", 40.0196, 4.0, 110.0, 0.45, rise=8.0, fall=8.0)       # a pure fifth over it
    chords = [(12, 28, (57, 60, 64, 71)), (28, 44, (53, 57, 60, 64)), (44, 60, (48, 55, 64, 67)),
              (60, 76, (52, 55, 59, 62)), (76, 92, (57, 60, 64, 67)), (92, 106, (57, 64, 69))]
    for start, end, pitches in chords:
        for i, p in enumerate(pitches):
            note("pad", p, start + 0.35 * i, end + 0.2 * i, 0.45, rise=1.0, fall=2.0)
    bells = [(8.0, 76), (17.5, 81), (22.0, 79), (26.5, 83), (33.0, 84), (38.5, 81), (47.0, 79), (52.0, 88),
             (57.0, 86), (64.0, 83), (70.5, 78.86), (80.0, 81), (84.0, 84), (88.0, 88), (97.0, 81), (103.0, 76)]
    for i, (t, p) in enumerate(bells):
        note("bell", p, t, t + 1.5, 0.5 + 0.1 * (i % 4))
    t = 45.0
    for p, secs, to in ((69, 1.5, None), (72, 1.0, None), (74, 3.0, 76), (72, 1.5, None), (69, 2.5, None),
                        (67, 1.0, None), (71, 3.5, 69), (64, 2.0, None), (67, 1.5, None), (69, 4.0, None)):
        note("lead", p, t, t + 0.9 * secs, 0.7, glide=to)
        t += secs
    for start, end, p in ((44, 60, 36), (60, 76, 28), (76, 92, 33)):
        note("bass", p, start, end - 0.5, 0.6)

    def layer(number, name, level, bright):
        """A layer says how it stands when it has changed by more than 0.01, ten times a second at most."""
        last = None
        for k in range(int(LENGTH * 10) + 1):
            t = 0.1 * k
            now = (min(max(level(t), 0.0), 1.0), min(max(bright(t), 0.0), 1.0))
            if last is None or max(abs(now[0] - last[0]), abs(now[1] - last[1])) > 0.01 or (now[0] == 0.0) != (last[0] == 0.0):
                out.append((t, "layer", (number, now[0], now[1], name)))
                last = now

    def ramp(t, a, b, c, d):
        return min(max((t - a) / (b - a), 0.0), 1.0) * min(max((d - t) / (d - c), 0.0), 1.0)

    layer(0, "Foundation", lambda t: 0.9 * ramp(t, 0, 10, 104, 112), lambda t: 0.08)
    layer(1, "Pads", lambda t: 0.7 * ramp(t, 12, 16, 104, 108), lambda t: 0.35 + 0.1 * math.sin(t / 9.0))
    layer(2, "Bells", lambda t: max([math.exp(-(t - b) / 1.5) for b, _ in bells if t >= b and t < b + 9.0] or [0.0]),
          lambda t: 0.8)
    layer(3, "Air", lambda t: ramp(t, 2, 20, 100, 116) * (0.4 + 0.2 * math.sin(t / 5.0)),
          lambda t: 0.75 + 0.15 * math.sin(t / 7.0))

    out += [(4.0 * k, "bar", (k,)) for k in range(int(LENGTH / 4.0))]
    out += [(0.0, "key", ("A Aeolian",)), (0.0, "section", ("Intro", 0.2)), (44.0, "section", ("Groove", 0.4)),
            (92.0, "section", ("Outro", 0.2))]
    return sorted(out, key=lambda e: e[0])


# ---------------------------------------------------------------------------------------------- a sender, as it should be

class Sender:
    """What docs/score-notes.md asks of a generator: every change at once, and what sounds again every five seconds."""

    def __init__(self, put, prefix):
        self.put, self.prefix = put, prefix
        self.first = random.randrange(1 << 30)      # so that two programs, or two runs, do not share their numbers
        self.said = {}                              # what sounds: ("note", id) or ("layer", number) -> [when, args]
        self.all_off()

    def all_off(self):
        """At the start, at a stop, on a panic, before a jump: every note of this sender ends."""
        self.put("/%s/note" % self.prefix, -1, 0.0, 0.0, "all")
        self.said = {k: v for k, v in self.said.items() if k[0] == "layer"}

    def say(self, now, what, args):
        """A note begins, changes or ends (velocity 0); a layer has changed."""
        if what in ("note", "layer"):
            key = (what, args[0])
            if what == "note":
                args = (self.first + args[0],) + tuple(args[1:])
            alive = args[2] > 0.0 if what == "note" else args[1] > 0.0
            if alive:
                self.said[key] = [now, args]
            else:
                self.said.pop(key, None)
            self.put("/%s/%s" % (self.prefix, what), *args)
        else:
            self.put("/phos/%s" % what, *args)      # the other cues, in the words every generator's files use

    def tick(self, now):
        """Called some times a second: whatever was last named five seconds ago is named again."""
        for (what, _), entry in self.said.items():
            if now - entry[0] >= REPEAT:
                entry[0] = now
                self.put("/%s/%s" % (self.prefix, what), *entry[1])


def play(a):
    """The piece live."""
    out = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    sent = [0]

    def put(address, *args):
        out.sendto(osc(address, *args), (a.host, a.port))
        sent[0] += 1

    events, start = piece(), time.monotonic()
    sender = Sender(put, a.prefix)
    until = min(a.seconds or LENGTH, LENGTH)
    print("%s for %.0f s to %s:%d%s" % (a.prefix, until, a.host, a.port, ", then not another word" if a.die else ""))
    try:
        i = 0
        while True:
            now = time.monotonic() - start
            if a.die and now >= a.die:
                print("dead after %d messages, %d notes and layers left hanging" % (sent[0], len(sender.said)))
                return 0
            if now >= until:
                break
            while i < len(events) and events[i][0] <= now:
                sender.say(now, *events[i][1:])
                i += 1
            sender.tick(now)
            time.sleep(0.005)
    except KeyboardInterrupt:
        pass
    sender.all_off()
    for (what, number), entry in list(sender.said.items()):
        put("/%s/layer" % a.prefix, number, 0.0, entry[1][2], entry[1][3])
    print("%d messages" % sent[0])
    return 0


# ---------------------------------------------------------------------------------------------- files

def line(t, what, args):
    """One line of a cue file: the seconds, the address, the arguments, with tabs between them."""
    return "\t".join(["%.3f" % t, "/phos/" + what] + ["%.3f" % x if isinstance(x, float) else str(x) for x in args])


def write(a):
    """The piece as NAME.cues.tsv and NAME.notes.tsv."""
    events = piece()
    for name, kinds, what in ((a.name + ".cues.tsv", ("bar", "key", "section"), "the cues"),
                              (a.name + ".notes.tsv", ("note", "layer"), "the notes and layers")):
        lines = [line(*e) for e in events if e[1] in kinds]
        with io.open(name, "w", encoding="ascii", newline="\n") as f:
            f.write("# %s of a made-up piece (Tools/score_notes.py); docs/score-notes.md\n" % what)
            f.write("\n".join(lines) + "\n")
        print("%s: %d lines" % (name, len(lines)))
    return 0


def capture(a):
    """The piece's datagrams, each after its length, and what the program should print for them."""
    single = lambda x: struct.unpack(">f", struct.pack(">f", x))[0]          # noqa: E731  as it arrives
    records, text = [], []

    def put(address, *args):
        records.append(osc(address, *args))
        what = address.split("/")[2]
        v = [single(x) if isinstance(x, float) else x for x in args]
        text.append({"note": lambda: "note %d %.4f %.4f %s" % tuple(v), "layer": lambda: "layer %d %.4f %.4f %s" % tuple(v),
                     "bar": lambda: "bar %d" % v[0], "section": lambda: "section %s %.4f" % tuple(v),
                     "key": lambda: "key %s 9" % v[0]}[what]())

    sender = Sender(put, a.prefix)
    for t, what, args in piece():
        sender.tick(t)
        sender.say(t, what, args)
    sender.all_off()
    with open(a.file, "wb") as f:
        f.write(b"".join(struct.pack(">I", len(r)) + r for r in records))
    with io.open(a.file + ".txt", "w", encoding="ascii", newline="\n") as f:
        f.write("\n".join(text) + "\n")
    print("%s: %d datagrams, %d bytes" % (a.file, len(records), sum(map(len, records))))
    return 0


# ---------------------------------------------------------------------------------------------- the rules

class Rules:
    """Hears a sender's notes and layers and keeps what breaks the rules of docs/score-notes.md."""

    def __init__(self, live):
        self.live = live
        self.notes, self.layers = {}, {}        # what sounds: (prefix, id) -> [last word, args, recent times]
        self.broken = {}                        # what was broken -> [how often, when first]
        self.starts = []                        # when the notes of the last second began
        self.count = {"note": 0, "layer": 0, "begun": 0, "most": 0, "rush": 0}

    def complain(self, t, what):
        entry = self.broken.setdefault(what, [0, t])
        entry[0] += 1

    def take(self, t, address, args):
        """One message; anything but notes and layers passes."""
        part = address.split("/")
        if len(part) != 3 or part[2] not in ("note", "layer"):
            return
        prefix, what = part[1], part[2]
        if prefix not in PREFIXES:
            return self.complain(t, "%s: the prefix is none of %s" % (address, ", ".join(PREFIXES)))
        if [type(x) for x in args] != [int, float, float, str]:
            return self.complain(t, "%s: the arguments are not i f f s" % address)
        number, first, second, word = args
        if not (math.isfinite(first) and math.isfinite(second)):
            return self.complain(t, "%s: a number that is none" % address)
        if not word or not word.isascii() or len(word) > 39 or (what == "note" and " " in word):
            self.complain(t, "%s: '%s' is not a word of 1 to 39 ASCII characters" % (address, word))
        self.count[what] += 1
        table = self.notes if what == "note" else self.layers
        self.old(t)
        if what == "note":
            if not 0.0 <= first <= 136.0 or not 0.0 <= second <= 1.0 or number < -1 or (number == -1 and second > 0.0):
                return self.complain(t, "note: a pitch outside 0..136, a velocity outside 0..1 or a number below 0")
            if number == -1:
                for k in [k for k in table if k[0] == prefix]:
                    del table[k]
                return None
        elif not 0 <= number <= 7 or not 0.0 <= first <= 1.0 or not 0.0 <= second <= 1.0:
            return self.complain(t, "layer: a number outside 0..7, a level or a brightness outside 0..1")
        key, now = (prefix, number), table.get((prefix, number))
        ends = second <= 0.0 if what == "note" else first <= 0.0
        if now is None:
            if ends:
                if what == "note":
                    self.complain(t, "note: the end of a note that does not sound")
                return None
            table[key] = now = [t, args, []]
            if what == "note":
                self.count["begun"] += 1
                self.count["most"] = max(self.count["most"], len(table))
                self.starts = [x for x in self.starts if x > t - 1.0] + [t]
                self.count["rush"] = max(self.count["rush"], len(self.starts))
                if len(table) > MOST_NOTES:
                    self.complain(t, "note: more than %d sound at once" % MOST_NOTES)
        elif what == "note" and not ends and abs(first - now[1][1]) > 24.0:
            self.complain(t, "note: the same number jumps more than two octaves; a new note needs a number of its own")
        elif what == "note" and word != now[1][3]:
            self.complain(t, "note: the voice changes while the note sounds")
        now[2] = [x for x in now[2] if x > t - 1.0] + [t]
        if len(now[2]) > MOST_RATE:
            self.complain(t, "%s: more than ten messages a second about the same one" % what)
        now[0], now[1] = t, args
        if ends:
            del table[key]
        return None

    def old(self, t):
        """Live, what sounds has to be named again; a file says it once."""
        if not self.live:
            return
        for what, table in (("note", self.notes), ("layer", self.layers)):
            for entry in table.values():
                if t - entry[0] > LATE:
                    self.complain(t, "%s: sounds, and was not named again for more than %.0f s" % (what, LATE))
                    entry[0] = t

    def report(self, t):
        """Prints what was heard and what was broken; the exit code."""
        self.old(t)
        if not self.live and self.notes:
            self.complain(t, "note: %d of them never end" % len(self.notes))
        c = self.count
        print("%d messages about %d notes (at most %d at once, %d begun in a second), %d about layers, in %.1f s"
              % (c["note"], c["begun"], c["most"], c["rush"], c["layer"], t))
        for what, (n, first) in sorted(self.broken.items(), key=lambda e: e[1][1]):
            print("  %4d x from %8.3f s  %s" % (n, first, what))
        print("every rule kept" if not self.broken else "%d rules broken" % len(self.broken))
        return 1 if self.broken or not c["note"] + c["layer"] else 0


def check(a):
    """A cue file against the rules."""
    rules, cues = Rules(False), []
    for k, text in enumerate(io.open(a.file, encoding="utf-8"), 1):
        f = text.rstrip("\r\n").split("\t")
        if not text.strip() or text.lstrip().startswith("#"):
            continue
        try:
            t = float(f[0])
            args = [int(f[2]), float(f[3]), float(f[4])] + f[5:] if f[1].endswith(("/note", "/layer")) else f[2:]
        except (ValueError, IndexError):
            rules.complain(cues[-1][0] if cues else 0.0, "line %d is no cue: %s" % (k, text.strip()))
            continue
        cues.append((t, f[1], args))
    cues.sort(key=lambda c: c[0])       # as the program does; lines of one time keep their order
    for cue in cues:
        rules.take(*cue)
    return rules.report(cues[-1][0] if cues else 0.0)


def listen(a):
    """A live sender against the rules."""
    inp = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    inp.bind((a.host, a.port))
    inp.settimeout(0.25)
    rules, start, t = Rules(True), None, 0.0
    print("listening on %s:%d for %.0f s after the first message (ctrl-C ends)" % (a.host, a.port, a.seconds))
    try:
        while start is None or t < a.seconds:
            try:
                data = inp.recv(4096)
            except socket.timeout:
                data = None
            start = start if start is not None or data is None else time.monotonic()
            t = 0.0 if start is None else time.monotonic() - start
            rules.old(t)
            if data is None:
                continue
            try:
                address, args = parse_osc(data)
            except (ValueError, UnicodeDecodeError) as e:
                rules.complain(t, "not OSC: %s" % e)
                continue
            if a.verbose:
                print("%8.3f  %s %s" % (t, address, " ".join("%.4f" % x if isinstance(x, float) else str(x) for x in args)))
            rules.take(t, address, args)
    except KeyboardInterrupt:
        pass
    return rules.report(t)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    for name, func, text in (("play", play, "the piece live"), ("listen", listen, "a live sender against the rules")):
        p = sub.add_parser(name, help=text)
        p.set_defaults(func=func)
        p.add_argument("--host", default="127.0.0.1")
        p.add_argument("--port", type=int, default=9000)
        p.add_argument("--seconds", type=float, default=60.0 if name == "listen" else 0.0)
        if name == "play":
            p.add_argument("--prefix", choices=PREFIXES, default="noct")
            p.add_argument("--die", type=float, default=0.0, help="fall silent after this many seconds, ending nothing")
        else:
            p.add_argument("--verbose", action="store_true", help="print every message")
    p = sub.add_parser("write", help="the piece as NAME.cues.tsv and NAME.notes.tsv")
    p.set_defaults(func=write)
    p.add_argument("name")
    p = sub.add_parser("capture", help="the piece's datagrams for KALEIDO_CUE_DECODE")
    p.set_defaults(func=capture)
    p.add_argument("file")
    p.add_argument("--prefix", choices=PREFIXES, default="noct")
    p = sub.add_parser("check", help="a cue file against the rules")
    p.set_defaults(func=check)
    p.add_argument("file")
    a = ap.parse_args()
    return a.func(a)


if __name__ == "__main__":
    sys.exit(main())
