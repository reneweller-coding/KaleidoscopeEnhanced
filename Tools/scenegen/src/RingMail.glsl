//@doc
 *
 * @brief A mail of soft rubber rings, each threaded through its four neighbours, is drawn from one whirl into the next: where it runs
 * into a whirl, its rings are as small as beads, and above and below the row of whirls they are as large as the picture.
 * Every ring turns in its own bed.  Round each whirl's heart lies one closing ring that gathers the smallest under it.
 *
 * Why it works: the rings of one row lean one way, those of the next row the other way, so two neighbours cross twice and lie
 * once over and once under each other: they are truly linked, and which one lies on top follows from their heights alone.
 * The logarithm of a tangent has a zero and a pole in turn, all along a line, and grows calm on both sides of it; so there are
 * whirls without end, and beside them room for giants.
 *
 * The music: the beats' energy draws the mail along and turns the rings (integrated); the slow bass makes the rings thicker; the
 * swell lets them lean more.
 *
 * Knobs: sizeP how many rings to a whirl, bandP how the rings are banded, seatP how the row lies, schemeP the palette.
//@params sizeP bandP seatP schemeP
//@audio audioSwell audioBassSlow
//@body
uniform vec3 startSeed;                                       ///< Three random numbers of this appearance.
const float TAU = 6.2831853;                                  ///< A turn.
const float RING = 0.427;                                     ///< A ring's radius, in the rings' distance: with rubber up to
                                                              ///< 0.073 thick no ring cuts into another one.
float gFat;                                                   ///< The rubber's radius.
float gLean;                                                  ///< How far a ring leans.

/**  A quotient of complex numbers.
 *
 * @param a  Above. (in)
 * @param b  Below. (in)
 *
 * @return
 *   The quotient.
 **/
vec2 cdiv(vec2 a, vec2 b) { return vec2(dot(a, b), a.y * b.x - a.x * b.y) / max(dot(b, b), 1e-12); }

/**  The sine of a complex number.
 *
 * @param a  The number. (in)
 *
 * @return
 *   Its sine.
 **/
vec2 csin(vec2 a) { return vec2(sin(a.x) * cosh(a.y), cos(a.x) * sinh(a.y)); }

/**  The ring of one row that is nearest to a place.
 *
 * @param q    The place. (in)
 * @param j    The row. (in)
 * @param rel  The place from the ring's middle. (out)
 * @param who  The ring's number in its row. (out)
 *
 * @return
 *   How far inside the rubber the place lies, negative outside.
 **/
float ringOf(vec2 q, float j, out vec2 rel, out float who)
{
    who = floor(q.x - 0.5 * j + 0.5);
    rel = q - vec2(who + 0.5 * j, 0.5 * j);
    return gFat - abs(length(rel) - RING);
}

void main()
{
    float px = 1.0 / resolution.y, t = 0.11 * sceneTime + 0.20 * audioAdvance;
    gFat = 0.067 + 0.006 * clamp(audioBassSlow, 0.0, 1.0);
    gLean = 1.30 + 0.35 * clamp(audioSwell, 0.0, 1.0);
    // the row of whirls lies at a slant and wanders through itself
    float slant = mix(-0.55, 0.55, seatP) + 0.10 * sin(0.043 * sceneTime), cs = cos(slant), sn = sin(slant);
    const float KEY = 1.72;                                    // whirls 0.91 apart
    vec2  P = screenP() - vec2(0.0, 0.10 * sin(0.037 * sceneTime + TAU * startSeed.y));
    vec2  z = vec2(cs * P.x + sn * P.y, cs * P.y - sn * P.x) * KEY + vec2(0.022 * sceneTime + 3.0 * startSeed.x, 0.0);
    vec2  one = csin(z), two = csin(z + vec2(0.25 * TAU, 0.0)), tz = cdiv(one, two), g = cdiv(vec2(2.0 * KEY, 0.0), csin(2.0 * z));
    // the rings' own plane: once round a whirl is a whole step in it
    float round1 = 2.0 * floor(mix(1.6, 3.99, sizeP)) + 1.0;     // odd, or the colours would not meet again
    vec2  step1 = vec2(round1 + 1.0, 1.0), c = vec2(step1.y, -step1.x) / TAU, w = vec2(0.5 * log(max(dot(tz, tz), 1e-14)), atan(tz.y, tz.x));
    w.x -= 0.75 * t;
    vec2  q = vec2(w.x * c.x - w.y * c.y, w.x * c.y + w.y * c.x);
    vec2  gz = vec2(g.x * c.x - g.y * c.y, g.x * c.y + g.y * c.x);
    float rate = max(length(gz), 1e-4), turn = slant - atan(gz.y, gz.x), ct = cos(turn), st = sin(turn);
    mat2  back = mat2(ct, st, -st, ct);                       // from the rings' plane to the screen
    float pw = px * rate;
    vec3  T0 = palOf(0.0), T1 = palOf(1.0), T2 = palOf(2.0), T3 = palOf(3.0), T4 = palOf(4.0) * 0.92;
    // the highest ring here
    vec2  lamp = vec2(-0.6, 0.8) * back, best = vec2(0.0), best2 = vec2(0.0);
    float high = -9.0, high2 = -9.0, row0 = floor(q.y * 2.0 + 0.5);
    vec3  tag = vec3(0.0, 0.0, -1.0), tag2 = tag;              // a ring's number, its row, how deep the place lies in it
    for (int k = -1; k <= 1; ++k)
    {
        float j = row0 + float(k), id, d;
        vec2  rel;
        d = ringOf(q, j, rel, id);
        if (d < -pw) continue;
        float lean = mod(j, 2.0) < 0.5 ? gLean : -gLean, h = lean * rel.y + sqrt(max(gFat * gFat - (gFat - d) * (gFat - d), 0.0));
        if (h > high) { high2 = high; best2 = best; tag2 = tag; high = h; best = rel; tag = vec3(id, j, d); }
        else if (h > high2) { high2 = h; best2 = rel; tag2 = vec3(id, j, d); }
    }
    // the mat below: under every ring a stepped square hollow round a stud; round ones looked like eyes
    float low = -0.9 * gLean * RING;
    vec2  seat2 = vec2(floor(q.x - floor(q.y * 2.0 + 0.5) * 0.5 + 0.5) + floor(q.y * 2.0 + 0.5) * 0.5, floor(q.y * 2.0 + 0.5) * 0.5), cell = q - seat2;
    for (int k = -1; k <= 1; k += 2)
    {
        float j = floor(q.y * 2.0 + 0.5) + float(k);
        vec2  m = vec2(floor(q.x - 0.5 * j + 0.5) + 0.5 * j, 0.5 * j);
        if (dot(q - m, q - m) < dot(cell, cell)) { cell = q - m; seat2 = m; }
    }
    float lc = abs(cell.x) + abs(cell.y), rip = lc / 0.0625, fr = fract(rip) - 0.5, fineM = smoothstep(4.0 * px, 11.0 * px, 0.0625 / rate), kind2 = mod(floor(2.0 * seat2.y + 0.5), 2.0);
    vec2  oc = vec2(cell.x < 0.0 ? -0.7071 : 0.7071, cell.y < 0.0 ? -0.7071 : 0.7071), sm = oc * (0.55 * lc / 0.5 - 1.5 * fr * fineM);
    const float STUD = 0.155;
    vec3  col = matGloss(mix(T0, T1, kind2 < 0.5 ? 0.66 : 0.34), matNormal(back * sm), 0.60);
    col *= mix(1.0, 0.6 + 0.4 * smoothstep(0.5, 0.34, abs(fr)), fineM) * mix(0.45, 1.0, smoothstep(STUD, STUD + 0.06, lc));
    // a stud with four faces and a flat top
    float top = smoothstep(0.050 - pw, 0.050 + pw, lc);
    vec3  stud = matGloss(kind2 < 0.5 ? T3 : mix(T3, T2, 0.75), matNormal(back * oc * -0.95 * top), 0.55) * (0.60 + 0.40 * smoothstep(0.0, 0.02, STUD - lc));
    col = mix(stud, col, smoothstep(STUD - pw, STUD + pw, lc));
    float here = low;
    // the second highest first: it shows through the rim of the highest
    for (int k = 0; k < 2; ++k)
    {
        vec2  rel = k == 0 ? best2 : best;
        vec3  tg = k == 0 ? tag2 : tag;
        if (tg.z <= -pw || (k == 0 && tag.z > pw)) continue;
        float who = tg.x, bj = tg.y, bd = tg.z, l = length(rel), x = clamp((l - RING) / gFat, -1.0, 1.0), lean = mod(bj, 2.0) < 0.5 ? gLean : -gLean;
        vec2  o = rel / max(l, 1e-4), side = vec2(-o.y, o.x);
        float class1 = mod(2.0 * who + bj, 4.0), spin = (class1 < 1.5 ? 1.0 : -1.0) * 0.9 * t;
        vec3  base = class1 < 0.5 || (class1 > 1.5 && class1 < 2.5) ? T1 : T2, second = class1 > 2.5 ? T3 : T4;
        // bands of the second colour, slanting round the rubber; every other ring is plain
        float n = bandP < 0.5 ? 6.0 : 9.0, b = atan(rel.y, rel.x) / TAU * n + spin + 0.45 * x, f = abs(fract(b) - 0.5), pb = pw * n / (TAU * RING) + 0.01;
        bool  plain = class1 > 0.5 && class1 < 1.5;
        if (!plain) base = mix(base, second, smoothstep(-pb, pb, f - 0.34) * smoothstep(3.0 * px, 8.0 * px, gFat / rate));
        vec2  sl = -o * x / sqrt(max(1.0 - x * x, 0.14)) + vec2(0.0, 0.30 * lean);
        vec3  n3 = matNormal(back * sl);
        vec3  rub = matGloss(base, n3, 0.42) + 0.10 * base * pow(1.0 - n3.z, 2.0);
        rub *= 0.45 + 0.55 * smoothstep(1.0, 0.70, abs(x));
        float on = smoothstep(-pw, pw, bd);
        col = mix(col, rub, on);
        here = mix(here, k == 0 ? high2 : high, on);
    }
    // what stands between the place and the lamp
    float shade = 1.0;
    vec2  q2 = q + lamp * 0.13;
    float row2 = floor(q2.y * 2.0 + 0.5);
    for (int k = -1; k <= 1; ++k)
    {
        float j = row2 + float(k), id, d;
        vec2  rel;
        d = ringOf(q2, j, rel, id);
        float lean = mod(j, 2.0) < 0.5 ? gLean : -gLean, h = lean * rel.y;
        shade *= 1.0 - 0.62 * smoothstep(-0.05, 0.06, d) * smoothstep(0.03, 0.22, h - here);
    }
    col *= shade;
    col = mix(col, 0.36 * T1 + 0.20 * T2 + 0.10 * T0, smoothstep(2.6 * px, 1.0 * px, gFat / rate));
    // round the heart of a whirl one closing ring, banded and turning like the others, and in it a stud of its own
    vec2  heart = vec2(z.x - floor(z.x / (0.25 * TAU) + 0.5) * 0.25 * TAU, z.y) / KEY;
    float hub = clamp(3.3 * px * length(c) / gFat, 0.030, 0.060), lh = length(heart), x4 = (lh / hub - 0.74) / 0.26;
    heart = vec2(cs * heart.x - sn * heart.y, sn * heart.x + cs * heart.y);
    col *= mix(1.0, smoothstep(0.80, 1.75, length(heart - vec2(0.12, -0.16) * hub) / hub), 0.80);
    if (lh < 1.05 * hub)
    {
        vec2  o = heart / max(lh, 1e-5), ax = vec2(cos(0.35 * t), sin(0.35 * t)), lo = vec2(dot(heart, ax), ax.x * heart.y - ax.y * heart.x) / hub;
        float b = atan(heart.y, heart.x) / TAU * 7.0 - 0.8 * t + 0.35 * clamp(x4, -1.0, 1.0), pb = 0.012 + 7.0 * px / (TAU * hub), x5 = clamp(x4, -1.0, 1.0);
        vec3  ring = mix(T1, T4, smoothstep(-pb, pb, abs(fract(b) - 0.5) - 0.32)), bed = mix(T0, T1, 0.45) * 0.55;
        ring = matGloss(ring, matNormal(-o * x5 / sqrt(max(1.0 - x5 * x5, 0.14))), 0.42) * (0.45 + 0.55 * smoothstep(1.0, 0.70, abs(x5)));
        // the stud: four faces and a flat top, like those of the mat
        float ls = max(abs(lo.x), abs(lo.y)), e = px / hub;
        vec2  face = abs(lo.x) > abs(lo.y) ? sign(lo.x) * ax : sign(lo.y) * vec2(-ax.y, ax.x);
        bed *= mix(0.55, 1.0, smoothstep(0.30, 0.44, ls));
        bed = mix(bed, matGloss(mix(T3, T2, 0.25), matNormal(-0.95 * face * smoothstep(0.13 - e, 0.13 + e, ls)), 0.55), smoothstep(e, -e, ls - 0.31));
        col = mix(col, mix(bed, ring, smoothstep(-e, e, lh / hub - 0.48)), smoothstep(e, -e, lh / hub - 1.0));
    }
    matFinish(1.12 * col);
}
