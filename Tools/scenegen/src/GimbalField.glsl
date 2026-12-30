//@doc
 *
 * @brief Broad enamelled hoops, five in each other, hung like a ship's compass: every hoop turns on two pins in the next
 * larger one and takes all the smaller ones along, so that ellipses open and shut, line up to a target and fall apart
 * into a cage again, over a plane of turned dishes.
 *
 * Why it works: a hoop is the belt of a ball between two cuts, so it can take any turn inside the next belt without
 * touching it.  Each hoop's stand is that of the one outside times its own turn about the pins, and the pins sit by
 * turns on two axles square to each other, as in a real gimbal.  The look downward is cut exactly with each belt's
 * outside, its two flat sides and its inside; the shadows are the belts seen from the lamp.
 *
 * The music: the beats' energy turns the hoops (integrated); the slow bass broadens the belts; the swell widens the
 * inlay on them.
 *
 * Knobs: sizeP how large; beltP slim or broad hoops; waveP how the turning differs from place to place; schemeP the
 * palette.
//@params sizeP beltP waveP schemeP
//@audio audioSwell audioBassSlow
//@body
uniform vec3 startSeed;                                       ///< Three random numbers of this appearance.
const vec3  LAMP = vec3(-0.4243, 0.5657, 0.7071);              ///< The way to the lamp.
const int   HOOPS = 5;                                         ///< Hoops in a nest.
const float STEP1 = 0.165;                                     ///< From hoop to hoop.
const float WALL = 0.100;                                      ///< A hoop's thickness.
float gClock;                                                  ///< The turning's clock.
float gBelt;                                                   ///< Half a hoop's breadth.

/**  A turn about the x axis.
 *
 * @param a  The angle. (in)
 *
 * @return
 *   The matrix.
 **/
mat3 aboutX(float a) { float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }

/**  A turn about the y axis.
 *
 * @param a  The angle. (in)
 *
 * @return
 *   The matrix.
 **/
mat3 aboutY(float a) { float c = cos(a), s = sin(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }

/**  How a nest begins: turned as a whole by its number.
 *
 * @param who  The nest's number. (in)
 *
 * @return
 *   The frame that the outermost hoop turns in.
 **/
mat3 nest(float who) { float c = cos(6.28 * who), s = sin(6.28 * who); return mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0); }

/**  The next hoop of a nest: each hangs in the one outside it.
 *
 * @param k    The hoop, 0 the outermost.  Hoops are asked for one after another. (in)
 * @param lag  How far this nest is ahead of the others. (in)
 * @param F    The frame of the hoop outside, then this hoop's own: F[2] is its axis, square to its plane. (in, out)
 * @param pin  The way to the pins that carry the next hoop. (out)
 *
 * The hoops stood in three arrays of five until 29.12.2026.  An array that is written and read at a running index lies in
 * the card's memory and not in its registers: 7 ms a picture.
 **/
void hoop(int k, float lag, inout mat3 F, out vec3 pin)
{
    float f = float(k), rate = k == 0 ? 0.62 : k == 1 ? -0.85 : k == 2 ? 0.74 : k == 3 ? -1.02 : 1.2;
    float a = rate * gClock + lag * (1.0 + 0.35 * f) + 1.3 * f;
    a += 0.22 * sin(2.0 * a);
    F = F * ((k & 1) == 0 ? aboutX(a) : aboutY(a));
    pin = (k & 1) == 0 ? F[1] : F[0];
}

void main()
{
    gClock = 0.18 * sceneTime + 0.12 * audioAdvance + 6.28 * startSeed.x;
    gBelt = mix(0.135, 0.20, beltP) * (0.97 + 0.08 * clamp(audioBassSlow, 0.0, 1.0));
    float scale = mix(2.7, 3.7, sizeP), px = scale / resolution.y, tilt = 0.18 + 0.010 * sceneTime + 6.28 * startSeed.y;
    mat2  turn = rot2(tilt), back = rot2(-tilt);
    vec2  go = vec2(-0.047, 0.056) * sceneTime + 20.0 * startSeed.yz;
    vec3  sum = vec3(0.0);
    for (int i = 0; i < 4; ++i)
    {
        vec2  jit = vec2(i == 0 || i == 3 ? 0.25 : -0.25, i < 2 ? 0.125 : -0.375) + vec2(0.0, i == 1 || i == 3 ? 0.25 : 0.0);
        vec2  p = turn * (screenP() * scale + jit * px) + go;
        const vec2 S = vec2(2.02, 3.4987426);
        vec2  a = floor(p / S + 0.5) * S, b = (floor(p / S) + 0.5) * S, mid = dot(p - a, p - a) < dot(p - b, p - b) ? a : b;
        float who = hash21(floor(mid * 2.0 + 0.5) + 9.0), pw = 1.3 * px;
        vec2  q = back * (p - mid);
        float rr = dot(q, q);
        float lag = 0.45 * dot(mid, vec2(cos(6.2831853 * waveP), sin(6.2831853 * waveP))) + 0.8 * who;
        mat3  start = nest(who), F = start;
        vec3  axle = vec3(0.0, 0.0, 1.0), run = vec3(1.0, 0.0, 0.0), pin;
        float best = -1e3;
        int   part = 0, which = 0;                             // 1 outside, 2 a flat side, 3 inside, 4 a ball
        vec3  n = vec3(0.0, 0.0, 1.0);
        for (int k = 0; k < HOOPS; ++k)
        {
            float Ro = 1.0 - STEP1 * float(k), Ri = Ro - WALL, w = gBelt * (1.0 - 0.09 * float(k)), z = -1e3;
            if (rr > Ro * Ro) break;                          // the hoops further in are smaller still
            hoop(k, lag, F, pin);
            vec3  c = F[2], m = vec3(0.0);
            float zo = sqrt(Ro * Ro - rr), s = dot(vec3(q, zo), c), sg = s < 0.0 ? -1.0 : 1.0;
            int   what = 0;
            if (abs(s) <= w) { z = zo; what = 1; m = vec3(q, zo) / Ro; }
            else
            {
                float zc = (sg * w - dot(q, c.xy)) / (abs(c.z) < 1e-4 ? 1e-4 : c.z), e = rr + zc * zc;
                if (sg * c.z > 0.0 && e >= Ri * Ri && e <= Ro * Ro) { z = zc; what = 2; m = sg * c; }
                else if (rr < Ri * Ri)
                {
                    float zi = -sqrt(Ri * Ri - rr);
                    if (abs(dot(vec3(q, zi), c)) <= w) { z = zi; what = 3; m = -vec3(q, zi) / Ri; }
                }
            }
            if (what > 0 && z > best) { best = z; part = what; which = k; n = m; axle = c; run = F[0]; }
            // the pins that carry the next hoop
            if (k < HOOPS - 1)
            {
                vec3  at = pin * (Ri - 0.5 * (STEP1 - WALL));
                for (int j = 0; j < 2; ++j)
                {
                    vec2  d = q - (j == 0 ? at.xy : -at.xy);
                    float g = 0.0030 - dot(d, d);
                    if (g > 0.0)
                    {
                        float zp = (j == 0 ? at.z : -at.z) + sqrt(g);
                        if (zp > best) { best = zp; part = 4; which = 9; n = vec3(d, sqrt(g)) / 0.0548; }
                    }
                }
            }
        }
        const float CORE = 0.205;
        if (rr < CORE * CORE && sqrt(CORE * CORE - rr) > best) { best = sqrt(CORE * CORE - rr); part = 4; which = 8; n = vec3(q, best) / CORE; }
        bool  dish = part == 0;
        float r = sqrt(rr);
        if (dish) best = -0.80 - 0.22 * sqrt(max(1.0 - rr, 0.0));
        vec3  P = vec3(q, best);
        // the hoops between the place and the lamp
        float light1 = 1.0;
        F = start;
        for (int k = 0; k < HOOPS; ++k)
        {
            float R = 1.0 - STEP1 * float(k) - 0.5 * WALL, w = gBelt * (1.0 - 0.09 * float(k)), e = dot(P, LAMP), h = e * e - dot(P, P) + R * R;
            hoop(k, lag, F, pin);
            if (h <= 0.0) continue;
            float s = sqrt(h), t1 = -e - s, t2 = -e + s;
            if (t2 > 0.13) { float f = 0.015 + 0.07 * t2; light1 *= 1.0 - smoothstep(w + f, w - f, abs(dot(P + LAMP * t2, F[2]))) * smoothstep(0.13, 0.22, t2); }
            if (t1 > 0.13) { float f = 0.015 + 0.07 * t1; light1 *= 1.0 - smoothstep(w + f, w - f, abs(dot(P + LAMP * t1, F[2]))) * smoothstep(0.13, 0.22, t1); }
        }
        vec3  col;
        if (dish)
        {
            // a turned dish with an inlaid star
            float sec = 0.26179939, f = abs(mod(atan(q.y, q.x) + 0.1 * gClock, 2.0 * sec) - sec);
            vec2  uv = 0.5 + vec2(who, fract(7.7 * who)) + 0.34 * r * vec2(cos(f), sin(f));
            float wave = sin(46.0 * r), petal = f * r - 0.80 * sec * r * sqrt(max(1.0 - pow(abs(2.0 * clamp((r - 0.30) / 0.54, 0.0, 1.0) - 1.0), 2.0), 0.0));
            vec3  c = mix(palOf(0.0), palOf(who < 0.62 ? 2.0 : 1.0), 0.80);
            c = matGrain(mix(c, palOf(who < 0.62 ? 1.0 : 2.0), 0.55 * smoothstep(pw, -pw, petal)), uv, 3.0, 0.3);
            col = matSatin(c, vec2(-q.y, q.x), matNormal(q * 0.55 + q / max(r, 1e-3) * 0.10 * wave), 2.2) * 1.7;
            col = mix(col, matMetal(vec3(1.0, 0.76, 0.36), matNormal(q * 0.5), 0.35), smoothstep(pw, -pw, abs(r - 0.93) - 0.012));
            col *= smoothstep(1.0, 0.97, r) * 0.5 + 0.5;
            if (r > 1.0 - pw)
            {
                // where three dishes meet: a pearl in a golden cup on a ground that all nests share
                float at = (floor(atan(p.y - mid.y, p.x - mid.x) / 1.0471976) + 0.5) * 1.0471976;
                vec2  d = back * (p - mid - 1.1662 * vec2(cos(at), sin(at)));
                float e = length(d), R = 0.112;
                vec3  gap = 0.42 * palOf(1.0) * smoothstep(0.0, 0.10, r - 0.985);
                gap = mix(gap, matMetal(vec3(1.0, 0.76, 0.36), matNormal(d / max(e, 1e-4) * clamp((e - 0.125) * 26.0, -0.9, 0.9)), 0.12), smoothstep(pw, -pw, abs(e - 0.125) - 0.026));
                gap = mix(gap, matGloss(palOf(3.0), vec3(d, sqrt(max(R * R - e * e, 1e-5))) / R, 0.06), smoothstep(pw, -pw, e - R));
                float over = smoothstep(1.0 - pw, 1.0 + pw, r);
                col = mix(col, gap, over);
                light1 = mix(light1, 1.0, over);
            }
        }
        else if (part == 4) col = which == 8 ? matGloss(palOf(3.0), n, 0.04) : matMetal(vec3(1.0, 0.76, 0.36), n, 0.1);
        else
        {
            vec3  c = axle, e1 = run, e2 = cross(c, e1);
            float s = dot(P, c), w = gBelt * (1.0 - 0.09 * float(which)), rim = w - abs(s), sg = s < 0.0 ? -1.0 : 1.0;
            float turnAt = atan(dot(P, e2), dot(P, e1)), role = which == 0 ? 1.0 : which == 1 ? 4.0 : which == 2 ? 2.0 : which == 3 ? 1.0 : 4.0;
            vec3  own = palOf(role) * (role > 3.5 ? 0.86 : 1.0);
            if (part == 2)
            {
                float e = length(P), Ro = 1.0 - STEP1 * float(which), d = min(Ro - e, e - Ro + WALL);
                vec3  o = P / e * (e > Ro - 0.5 * WALL ? 1.0 : -1.0);
                // a little vaulted, so that a glint wanders over it instead of flashing up
                n = normalize(n + 0.8 * o * matRound(d, 0.022) + 0.55 * P / e * (e - Ro + 0.5 * WALL) / (0.5 * WALL));
                col = mix(matMetal(vec3(1.0, 0.78, 0.42), n, 0.45), matSatin(vec3(0.95, 0.66, 0.28), cross(c, P).xy, n, 2.2), 0.45);
            }
            else
            {
                n = normalize(n + 0.55 * sg * c * matRound(rim, max(0.036, 2.5 * px)));
                // an inlaid border: lozenges on one hoop, a zigzag on the next
                float b = 0.036, half1 = w - b, across = clamp(abs(s) / half1, 0.0, 1.0), m = which == 0 ? 18.0 : which == 1 ? 14.0 : which == 2 ? 12.0 : which == 3 ? 8.0 : 6.0;
                float u = turnAt * m / 6.2831853, tri = abs(fract(u) - 0.5) * 2.0, cell = 6.2831853 * (1.0 - STEP1 * float(which)) / m;
                float open = 0.84 + 0.06 * clamp(audioSwell, 0.0, 1.0);
                float fig = (which & 1) == 0 ? (open - tri - across) * 0.5 * cell * half1 / length(vec2(0.5 * cell, half1))
                                             : (s / half1 * 0.8 + 1.0 - 2.0 * tri) * 0.35 * cell * half1 / length(vec2(0.5 * cell, half1));
                vec2  uv = 0.5 + vec2(who + 0.21 * float(which), fract(5.1 * who)) + vec2(abs(turnAt) * 0.12, 0.30 * s);
                vec3  ink = role == 1.0 ? (which == 0 ? palOf(2.0) : 0.86 * palOf(4.0)) : role == 2.0 ? palOf(1.0) : palOf(1.0);
                vec3  c1 = part == 3 ? mix(palOf(role == 2.0 ? 1.0 : 2.0), palOf(0.0), 0.12) : own;
                if (part == 1) c1 = mix(c1, ink, smoothstep(-pw, pw, fig) * smoothstep(b, b + 2.0 * pw, rim));
                c1 = matGrain(c1, uv, 3.4, 0.25);
                col = matGloss(c1, n, 0.13);
                col = mix(col, matMetal(vec3(1.0, 0.76, 0.36), n, 0.2), smoothstep(pw, -pw, abs(rim - b) - 0.010));
            }
        }
        col *= (0.32 + 0.68 * light1) * mix(0.75, 1.1, smoothstep(-0.95, 0.2, best));
        sum += min(col, 1.15);
    }
    matFinish(0.25 * sum);
}
