# -*- coding: utf-8 -*-
r"""A clock that only grows, times a level of the music -- followed through variables, helper functions and the
presets' formula layer (Tools/SHADER_AUTHORING.md, V7p).

check_phase_products.py sees a clock standing as a factor in the statement itself.  GyroidTriplyPeriodicLabyrinth had
it four steps away: the preset binds scaleP to the swell (<expr name="scaleP" formula="... + 0.425*(swell)">), main()
makes scale of it, the eye flies at ro.z = 2.5 t with t = 0.3 time, and gyroidSDF() multiplies the point on the ray
by the scale -- the eye's place in the labyrinth moved by 2.5 t times every change of the swell: the whole view
another one within a frame wherever the swell moved, minutes into the scene (the bench with the event piece,
03.12.2026).  The same search found 35 more: speeds, spacings, pitches and frequencies on the spread or the swell,
divided into or multiplied by a growing flight.

Per shader stage:
  C  a value that grows without bound: a clock (time, sceneTime, audioAdvance, ...), or a variable / parameter /
     function result into which one enters other than inside a bounded function (sin, fract, mod, normalize, ...)
     and other than as the difference of two grown values.
  K  a value that follows the music: an audio level uniform, a knob the presets bind to a formula with a music term
     (Presets/*.xml <expr>), or a variable / parameter / result that holds one -- not through floor(), a rounding
     or a hash (a cell's number changes by whole steps: the cell class, checked elsewhere).
  A finding: a product with a C factor and a K factor that holds no grown value itself; colour and light variables
  (col, glow, spec, ...) are left out -- light may follow the music.

The tracing is coarse (a variable is grown if any assignment makes it so, a vector if any component does), so the
accepted findings are listed in Tools/clock_music_baseline.tsv, one line per stage, function and statement; the
check is red only for a finding that is not there.  What to do with a real one: the music on an amplitude or a
bounded push, never on the pace of a clock that only grows; a flight that counts in the units the music scales
(z / pitch0 instead of z / pitch); a fixed spacing with the music on the haze.

    python Tools/check_clock_music.py                          # against the baseline; exit code 1 on a new finding
    python Tools/check_clock_music.py TwistLab SelfMapLab      # only these shaders (all of them take a minute and a half)
    python Tools/check_clock_music.py --list                   # every finding with what grows and what follows
    python Tools/check_clock_music.py --write-baseline         # accept the present findings (after reading them)
"""
import collections
import glob
import io
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "Tools"))
import audio_inputs  # noqa: E402
import check_phase_products as cp  # noqa: E402

BASELINE = os.path.join(ROOT, "Tools", "clock_music_baseline.tsv")

ALL = False
CLOCK = re.compile(r'\b(?:audioAdvance|audioPhase|audioHarmAdvance|audioMelAdvance|sceneAdvance|sceneTime|time|iTime)\b')
LEVEL = re.compile(r'\b' + cp.LEVEL + r'\b|\baudioSpectrum(?:Slow)?\s*\[')
# every variable of the formulas that moves while a scene runs
MUSIC_VARS = set(audio_inputs.names(*audio_inputs.SPEEDS, formula=True)) - {'seed1', 'seed2', 'seed3', 'chromaHue'}
if ALL:
    MUSIC_VARS.add('chromaHue')
BOUNDED = {'sin', 'cos', 'fract', 'mod', 'smoothstep', 'step', 'clamp', 'normalize', 'tanh', 'atan', 'sign', 'exp2',
           'texture', 'textureLod', 'texelFetch', 'img', 'imgLod', 'imgB', 'imgPalette', 'luma', 'mirrorUV',
           'stWrap', 'hueRot', 'saturate', 'sat'}
# Between a kaleidoscope's mirrors (mirror_lib.glsl): the place these two are given is folded into a chamber of radius 1, whatever
# grew before the mirrors, and the chamber's way on the photo is added, not multiplied (26.12.2026).
FOLDED = {'mirrorPlay', 'mirrorChamber'}
BOUNDED_PREFIX = ('hash', 'noise', 'fbm', 'snoise', 'vnoise', 'gnoise', 'voronoi', 'cellular', 'worley', 'rand',
                  'mirrorPlay', 'palette', 'pal', 'hsv', 'hsl', 'rot2', 'rot', 'mat2', 'mat3', 'rotate', 'rotation', 'sdf', 'sd')
LIGHTNAME = re.compile(r'^(?:col|color|colour|rgb|glow|light|lum|bright|emis|tint|flash|spark|halo|shine|glint|lit|'
                       r'pal|hue|sat|fog|alpha|expos|diff|spec|shade|atten|irid|tone|ink|paint)\w*$|'
                       r'^\w*(?:_col|_color|_colour|_rgb|_glow|_glint|_light|_tint|_flash|_spark|_hue|Col|Color|Glow|'
                       r'Light|Tone)$|^c$|^fragColor$|^gl_FragColor$')
TYPES = r'(?:const\s+)?(?:highp\s+|mediump\s+|lowp\s+)?(?:float|int|uint|bool|vec[234]|ivec[234]|uvec[234]|mat[234])'


def names_in(expr):
    """The names an expression reads.  What stands behind a dot is a component or a member, not a variable: kv.w does
    not read the variable w of the same function."""
    return set(re.findall(r'(?<![\w.])[A-Za-z_]\w*', expr))


def bounded(name):
    return name in BOUNDED or name.startswith(BOUNDED_PREFIX)


def preset_knobs():
    """shader path (relative, forward slashes) -> {knob: formula} for knobs bound to a formula with music in it."""
    out = collections.defaultdict(dict)
    block = re.compile(r'<(TextureShader|CombineShader|TransitionShader)\b[^>]*\bfile="([^"]+)"[^>]*>(.*?)</\1>', re.S)
    for xml in glob.glob(os.path.join(ROOT, 'Presets', '*.xml')):
        if os.path.basename(xml).startswith('TestJump'):
            continue
        text = io.open(xml, encoding='utf-8', errors='replace').read()
        for m in block.finditer(text):
            rel = m.group(2).replace('\\\\', '/').replace('\\', '/')
            rel = re.sub(r'^\.\./', '', rel)
            for e in re.finditer(r'<expr\s+name="(\w+)"\s+formula="([^"]*)"', m.group(3)):
                words = set(re.findall(r'[A-Za-z_]\w*', e.group(2)))
                if words & MUSIC_VARS:
                    out[rel].setdefault(e.group(1), e.group(2))
    return out


def split_top(s, seps):
    """Splits s at the characters in seps that stand outside every bracket; returns (pieces, separators)."""
    out, ops, depth, cur = [], [], 0, ''
    for i, ch in enumerate(s):
        if ch in '([':
            depth += 1
        elif ch in ')]':
            depth -= 1
        if depth == 0 and ch in seps:
            # a sign after an operator, an opening bracket or 'e' of an exponent is no separator
            prev = cur.rstrip()
            if ch in '+-' and (not prev or prev[-1] in '*/+-,(=?:<>&|!' or re.search(r'\d[eE]$', prev)):
                cur += ch
                continue
            out.append(cur)
            ops.append(ch)
            cur = ''
        else:
            cur += ch
    out.append(cur)
    return out, ops


def calls(expr):
    """(name, [args], start, end) of every call at the top level of expr (its arguments not searched)."""
    out, i = [], 0
    while True:
        m = re.compile(r'\b([A-Za-z_]\w*)\s*\(').search(expr, i)
        if not m:
            return out
        depth, j, args, cur = 1, m.end(), [], ''
        while j < len(expr) and depth:
            ch = expr[j]
            if ch in '([':
                depth += 1
            elif ch in ')]':
                depth -= 1
            if depth == 1 and ch == ',':
                args.append(cur)
                cur = ''
            elif depth >= 1:
                cur += ch
            j += 1
        args.append(cur)
        out.append((m.group(1), args, m.start(), j))
        i = j


class Stage:
    def __init__(self, rel, code, knobs):
        self.rel = rel
        self.knobs = set(knobs)
        self.funcs = []                                   # (name, params [(type, name)], body)
        for name, text in cp.functions(code):
            if not name:
                continue
            head, _, body = text.partition(';')
            params = []
            for p in head.split(','):
                w = re.findall(r'\w+', p)
                if len(w) >= 2:
                    params.append(w[-1])
            self.funcs.append((name, params, body))
        self.byname = collections.defaultdict(list)
        for f in self.funcs:
            self.byname[f[0]].append(f)
        self.C = collections.defaultdict(set)             # function -> grown variables
        self.K = collections.defaultdict(set)             # function -> music variables
        self.retC, self.retK = set(), set()
        self.KR = collections.defaultdict(dict)           # function -> variable -> the music it follows
        self.retKR = {}                                   # function -> the music its result follows

    def roots(self, fn, expr):
        """The music the expression follows: audio uniforms, knobs bound to music, through variables and results."""
        # a cell's number and its hash change by whole steps where the cell changes: that is the cell class (the
        # modulation's and the steps' checks), not a clock times the music -- what reaches a value only through
        # floor(), a rounding or a hash does not count here
        expr = cut_cells(expr)
        out = set(m.group(0).split('[')[0].strip() for m in LEVEL.finditer(expr))
        names = names_in(expr)
        out |= {'knob ' + n for n in names & self.knobs}
        for n in names:
            out |= self.KR[fn].get(n, set())
        for c in calls_deep(expr):
            out |= self.retKR.get(c[0], set())
        return out

    def is_k(self, fn, expr):
        return bool(self.roots(fn, expr))

    def add_k(self, fn, var, expr):
        """Adds the expression's music to the variable's; True if it grew."""
        r = self.roots(fn, expr)
        have = self.KR[fn].setdefault(var, set())
        if r - have:
            have |= r
            self.K[fn].add(var)
            return True
        return False

    def has_c(self, fn, expr):
        """True if a grown value stands anywhere in the expression (also inside a bounded function)."""
        names = names_in(expr)
        return bool(CLOCK.search(expr) or names & self.C[fn] or any(c[0] in self.retC for c in calls_deep(expr)))

    def is_c(self, fn, expr):
        """True if the expression grows with a clock (outside bounded functions, not as a difference)."""
        expr = expr.strip()
        terms, ops = split_top(expr, '+-')
        if len(terms) > 1:
            grown = [self.is_c(fn, t) for t in terms]
            plus = [g for g, o in zip(grown[1:], ops) if o == '+'] + [grown[0]]
            minus = [g for g, o in zip(grown[1:], ops) if o == '-']
            return any(plus) and not (sum(plus) == 1 and any(minus))
        for f in split_top(expr, '*/')[0]:
            f = f.strip()
            while f.startswith(('-', '+')):
                f = f[1:].strip()
            if not f:
                continue
            if f.startswith('(') and f.endswith(')'):
                if self.is_c(fn, f[1:-1]):
                    return True
                continue
            cs = calls(f)
            if cs and cs[0][2] == 0:
                name, args = cs[0][0], cs[0][1]
                if bounded(name):
                    continue
                if name == 'mix' and len(args) == 3:
                    if self.is_c(fn, args[0]) or self.is_c(fn, args[1]):
                        return True
                    continue
                if name == 'min':
                    if all(self.is_c(fn, a) for a in args):
                        return True
                    continue
                if name in self.byname and name not in ('vec2', 'vec3', 'vec4'):
                    if name in self.retC:
                        return True
                    continue
                if any(self.is_c(fn, a) for a in args):
                    return True
                continue
            m = re.match(r'([A-Za-z_]\w*)', f)
            if m and (CLOCK.fullmatch(m.group(1)) or m.group(1) in self.C[fn]):
                return True
        return False

    def statements(self, body):
        for s in re.split(r'[;{}]', body):
            s = ' '.join(s.split())
            s = re.sub(r'^(?:for|while|if|else|return)\b\s*\(?', '', s).strip()
            if s:
                yield s

    def assignments(self, s):
        m = re.match(TYPES + r'\s+(.*)$', s, re.S)
        decl = m.group(1) if m else s
        for part in split_top(decl, ',')[0]:
            mm = re.match(r'\s*([A-Za-z_]\w*)(?:\s*\[[^\]]*\])?(?:\.\w+)?\s*([+\-*/]?=)(?!=)\s*(.+)$', part, re.S)
            if mm:
                yield mm.group(1), mm.group(2), mm.group(3)

    def propagate(self):
        for _ in range(12):
            changed = False
            for name, params, body in self.funcs:
                for s in self.statements(body):
                    for tgt, op, rhs in self.assignments(s):
                        if op in ('=', '+=') and self.is_c(name, rhs) and tgt not in self.C[name]:
                            self.C[name].add(tgt)
                            changed = True
                        if op in ('*=', '/=') and tgt in self.C[name]:
                            pass
                        if self.add_k(name, tgt, rhs):
                            changed = True
                    for cname, args, _, _ in calls_deep(s):
                        for fname, fparams, _ in self.byname.get(cname, []):
                            for i, a in enumerate(args[:len(fparams)]):
                                if self.is_c(name, a) and fparams[i] not in self.C[fname]:
                                    self.C[fname].add(fparams[i])
                                    changed = True
                                r = self.roots(name, a)
                                have = self.KR[fname].setdefault(fparams[i], set())
                                if r - have:
                                    have |= r
                                    self.K[fname].add(fparams[i])
                                    changed = True
                for r in re.findall(r'\breturn\b([^;]*);', body + ';'):
                    if self.is_c(name, r) and name not in self.retC:
                        self.retC.add(name)
                        changed = True
                    rr = self.roots(name, r)
                    have = self.retKR.setdefault(name, set())
                    if rr - have:
                        have |= rr
                        self.retK.add(name)
                        changed = True
            if not changed:
                break

    def products(self, fn, expr, out, s):
        """Collects the products of a grown and a music factor in expr (every bracket and call searched)."""
        for t in split_top(expr, '+-')[0]:
            factors = [f.strip() for f in split_top(t, '*/')[0] if f.strip()]
            if len(factors) > 1:
                cf = [f for f in factors if self.is_c(fn, f) and not LIGHTNAME.match(re.match(r'\W*(\w*)', f).group(1))]
                # the music factor must hold no grown value itself: length( p ) * sign( p.y ) is the point times a
                # function of itself, not a clock times the music
                kf = [f for f in factors if f not in cf and self.is_k(fn, f) and not self.has_c(fn, f)]
                if cf and kf:
                    out.append((fn, s, cf[0], kf[0]))
            for f in factors:
                g = f.lstrip('+-').strip()
                if g.startswith('(') and g.endswith(')'):
                    self.products(fn, g[1:-1], out, s)
                for _, args, _, _ in calls(g):
                    for a in args:
                        self.products(fn, a, out, s)

    def findings(self):
        out = []
        for name, params, body in self.funcs:
            for s in self.statements(body):
                rhs_all = [rhs for _, op, rhs in self.assignments(s)]
                for tgt, op, rhs in self.assignments(s):
                    if LIGHTNAME.match(tgt):
                        continue
                    if op in ('*=', '/='):
                        if tgt in self.C[name] and self.is_k(name, rhs) and not self.has_c(name, rhs):
                            out.append((name, s, tgt, rhs))
                        elif tgt in self.K[name] and tgt not in self.C[name] and self.is_c(name, rhs):
                            out.append((name, s, rhs, tgt))
                for tgt, op, rhs in list(self.assignments(s)) or [('', '', s)]:
                    if not LIGHTNAME.match(tgt):
                        self.products(name, rhs, out, s)
        seen, uniq = set(), []
        for f in out:
            if (f[0], f[1]) not in seen:
                seen.add((f[0], f[1]))
                uniq.append(f)
        return uniq


CELL_CALL = re.compile(r'\b(?:floor|ceil|round|trunc|int|hash\w*|rand\w*)\s*\($')


def cut_cells(expr):
    """The expression with the arguments of floor(), rounding and hash calls blanked out."""
    out, i = [], 0
    for name, args, a, b in calls(expr):
        if CELL_CALL.search(expr[a:a + len(name) + 1] + '(') or re.match(r'(?:floor|ceil|round|trunc|int|hash|rand)',
                                                                          name):
            out.append(expr[i:a] + '0.0')
        else:
            inner = expr[a:b]
            head = inner[:inner.index('(') + 1]
            out.append(expr[i:a] + head + ', '.join(cut_cells(x) for x in args) + ')')
        i = b
    out.append(expr[i:])
    return ''.join(out)


def calls_deep(s):
    out = []
    for c in calls(s):
        out.append(c)
        for a in c[1]:
            out += calls_deep(a)
    return out


def scan():
    """[(stage, function, statement, grown factor, music factor, roots)] over every scene, overlay and transition."""
    knobs = preset_knobs()
    files = []
    for pat in cp.PATTERNS + ("Scene3D/*.geom", "Scene3D/*.tesc"):
        files += glob.glob(os.path.join(ROOT, pat))
    only = [a for a in sys.argv[1:] if not a.startswith("--")]
    if only:
        files = [f for f in files if os.path.splitext(os.path.basename(f))[0] in only]
    out = []
    for path in sorted(set(files)):
        rel = os.path.relpath(path, ROOT).replace(os.sep, "/")
        code = cp.strip_comments(io.open(path, encoding="utf-8", errors="replace").read())
        st = Stage(rel, code, knobs.get(rel, {}))
        st.propagate()
        for fn, s, c, k in st.findings():
            if fn in FOLDED:
                continue
            out.append((rel, fn, " ".join(s.split()), c.strip(), k.strip(), ", ".join(sorted(st.roots(fn, k)))))
    return out, len(files)


def key(f):
    return "%s\t%s\t%s" % (f[0], f[1], f[2][:200])


def main():
    found, n = scan()
    if "--write-baseline" in sys.argv:
        if any(not a.startswith("--") for a in sys.argv[1:]):
            raise SystemExit("check_clock_music: the baseline is written from all shaders, not from some")
        io.open(BASELINE, "w", encoding="utf-8", newline="\n").write(
            "# Accepted findings of Tools/check_clock_music.py: stage, function, statement (read one by one, 04.12.2026)\n"
            + "".join(sorted({key(f) + "\n" for f in found})))
        print("check_clock_music: %d findings written to the baseline" % len(found))
        return 0
    known = set()
    if os.path.exists(BASELINE):
        known = {l.rstrip("\n") for l in io.open(BASELINE, encoding="utf-8") if l.strip() and not l.startswith("#")}
    new = [f for f in found if key(f) not in known]
    for f in (found if "--list" in sys.argv else new):
        print("%s  %s():  %s\n    grows: %s   follows: %s   <- %s" % (f[0], f[1], f[2][:150], f[3][:50], f[4][:50], f[5][:80]))
    print("check_clock_music: %d files, %d finding(s), %d known, %d new" % (n, len(found), len(found) - len(new), len(new)))
    return 1 if new else 0


if __name__ == "__main__":
    sys.exit(main())
