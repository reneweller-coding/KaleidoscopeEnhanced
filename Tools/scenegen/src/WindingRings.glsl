//@doc
 * @brief WINDING RINGS: a sheet of rings, each joined to its six neighbours by straight bands that touch both rings and
 * cross from one side to the other.  All rings turn the same way: turning one way each winds its six bands up on itself
 * and pulls its neighbours close, turning back it lets them out.  A band keeps its length -- what the straight piece
 * loses lies on the two rings -- so the turn follows from the distance alone.  Waves of winding cross the plane; the rings
 * take their places from a map that keeps angles, so that the six neighbours always stand evenly round a ring.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance  -> the waves of winding (integrated)
 *   audioSwell    -> how far the sheet stretches as a whole
 *   audioMidSlow  -> how broad the bands are
 *
 * Knobs: sizeP (the rings' distance), hubP (the rings' size), waveP (the waves' direction), hueP.
//@params sizeP hubP waveP
//@audio audioSwell audioMidSlow
//@body
uniform vec3 startSeed;                                       ///< Three random numbers of this appearance.
const vec2 LAMP2 = vec2(-0.59, 0.807);                         ///< The direction to the lamp, in the plane.
vec2  gK;                                                      ///< The waves' number, as a complex one.
vec2  gT;                                                      ///< The two waves' phases.
float gMean;                                                   ///< How far the sheet is stretched without the waves.
float gAmp;                                                    ///< The waves' height.

/**  Multiplies two complex numbers.
 *
 * @param a  The first. (in)
 * @param b  The second. (in)
 *
 * @return
 *   The product.
 **/
vec2 cmul(vec2 a, vec2 b) { return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }

/**  Divides two complex numbers.
 *
 * @param a  The first. (in)
 * @param b  The second. (in)
 *
 * @return
 *   The quotient.
 **/
vec2 cdiv(vec2 a, vec2 b) { return vec2(a.x * b.x + a.y * b.y, a.y * b.x - a.x * b.y) / dot(b, b); }

/**  The map from the stretched sheet to the picture; it keeps angles.
 *
 * @param z  The place on the stretched sheet. (in)
 * @param d  The map's derivative: how much it shrinks and turns there. (out)
 *
 * @return
 *   The place in the picture.
 **/
vec2 sheetMap(vec2 z, out vec2 d)
{
    vec2  k = cmul(gK, z);
    vec2  e1 = gAmp * exp(-k.y) * vec2(cos(k.x - gT.x), sin(k.x - gT.x));
    vec2  e2 = gAmp * exp(k.y) * vec2(cos(-k.x + gT.y), sin(-k.x + gT.y));
    d = vec2(gMean, 0.0) + e1 + e2;
    return gMean * z + cdiv(e1 - e2, vec2(-gK.y, gK.x));
}

/**  A ring's place in the picture.
 *
 * @param j      The ring's whole numbers. (in)
 * @param apart  The rings' distance on the stretched sheet. (in)
 * @param drift  How far the sheet has drifted. (in)
 * @param d      The map's derivative there. (out)
 *
 * @return
 *   The ring's middle.
 **/
vec2 ringAt(vec2 j, float apart, vec2 drift, out vec2 d)
{
    return sheetMap(apart * vec2(j.x + 0.5 * j.y, 0.8660254 * j.y) - drift, d);
}

/**  The six neighbours of a ring, counted round it.
 *
 * @param k  Which one. (in)
 *
 * @return
 *   The step to it, in the lattice's whole numbers.
 **/
vec2 towards(int k)
{
    return k == 0 ? vec2(1.0, 0.0) : k == 1 ? vec2(0.0, 1.0) : k == 2 ? vec2(-1.0, 1.0) : k == 3 ? vec2(-1.0, 0.0) : k == 4 ? vec2(0.0, -1.0) : vec2(1.0, -1.0);
}

void main()
{
    vec2  p = screenP();
    float apart = 0.44 + 0.14 * clamp(sizeP, 0.0, 1.0);        // between two rings on the stretched sheet
    float rho = apart * (0.200 + 0.025 * clamp(hubP, 0.0, 1.0)); // where the bands leave a ring
    float w = apart * (0.110 + 0.024 * clamp(audioMidSlow, 0.0, 1.0));  // a band's width
    float way = 0.29 * sceneTime + 0.34 * audioAdvance + 6.28 * startSeed.x;
    float dirW = 0.22 * (2.0 * clamp(waveP, 0.0, 1.0) - 1.0);
    gK = 1.6 * vec2(cos(dirW), -sin(dirW));
    gT = vec2(1.27 * way, 0.83 * way + 1.0);
    gAmp = 0.066;
    gMean = 0.785 + 0.04 * clamp(audioSwell, 0.0, 1.0) + 0.03 * sin(0.13 * sceneTime);
    vec2  z = p / gMean, d;
    for (int i = 0; i < 4; ++i) {
        vec2 y = sheetMap(z, d);
        z -= cdiv(y - p, d);
    }
    vec2  drift = vec2(-0.027, 0.021) * sceneTime + 5.0 * startSeed.yz;
    // the nearest ring
    vec2  s = (z + drift) / apart;
    vec2  l = vec2(s.x - s.y * 0.57735027, s.y * 1.1547005), i0 = floor(l), f = l - i0, home = i0, mid = vec2(0.0), dm = vec2(1.0, 0.0);
    float near1 = 1e3;
    for (int c = 0; c < 4; ++c) {
        vec2  j = i0 + vec2(float(c & 1), float(c >> 1)), e;
        vec2  m = ringAt(j, apart, drift, e);
        float r = length(p - m);
        if (r < near1) { near1 = r; home = j; mid = m; dm = e; }
    }
    vec2  q = p - mid;
    float r = length(q), ang = atan(q.y, q.x), px = 1.0 / resolution.y;
    float fh = famHue();
    float lod = clamp(log2(1024.0 * 1.25 / resolution.y) + 0.3, 0.5, 5.0);
    float full = sqrt(apart * apart - 4.0 * rho * rho);        // a band's length between two rings, all stretched
    vec3  photo, col, over = vec3(0.0);
    float cover = 0.0, shade = 0.0, wound = 0.0, leave = ang + acos(clamp(rho / max(r, 1e-4), 0.0, 1.0)), next = 1e3;
    vec2  cloth = vec2(0.0);                                   // the cloth between three rings, as three times its middle
    float kindC = 0.0;
    for (int k = 0; k < 6; ++k) {
        vec2  step1 = towards(k);
        vec2  e, other = ringAt(home + step1, apart, drift, e) - mid;
        float far1 = length(other), dirK = atan(other.y, other.x);
        float lean = acos(clamp(2.0 * rho / far1, 0.0, 0.999)); // the line that touches both rings and crosses between
        float at = dirK + lean, half1 = 0.5 * sqrt(max(far1 * far1 - 4.0 * rho * rho, 1e-6));
        float turned = max(0.5 * full - half1, 0.0) / rho;     // so far the band lies on the ring
        wound += turned / 6.0;
        float gone = leave - at;                               // the place lies on the tangent that leaves here: between which bands?
        gone -= 6.2831853 * floor(gone / 6.2831853);
        if (gone < next) { next = gone; cloth = 3.0 * home + step1 + towards((k + 1) % 6); kindC = float(k & 1); }
        vec2  touch = rho * vec2(cos(at), sin(at)), along = vec2(sin(at), -cos(at));
        // the straight piece, from this ring half way to the next
        vec2  b = q - touch;
        float t = dot(b, along), side = dot(b, vec2(cos(at), sin(at)));
        float dS = abs(side) - 0.5 * w, on = half1 - t;        // on: the length counted from the band's middle
        bool  straight = t > 0.0 && t < half1 + 0.02;
        // the wound piece: each layer a band's width deeper for every sixth of a turn
        float x = ang - at;
        x -= 6.2831853 * floor(x / 6.2831853);
        float m = (rho + 0.5 * w - r) / w - 0.95492966 * x;
        bool  coiled = x < turned && m > 0.0 && m < 1.0;
        float inS = straight ? smoothstep(px, -px, dS) : 0.0;
        float inC = x < turned ? smoothstep(0.0, 2.0 * px / w, m) * smoothstep(1.0, 1.0 - 2.0 * px / w, m) : 0.0;
        // shadow on what lies below
        vec2  bs = q + vec2(0.022, -0.03) - touch;
        float ts = dot(bs, along);
        shade = max(shade, smoothstep(0.022, -0.012, abs(dot(bs, vec2(cos(at), sin(at)))) - 0.5 * w) * step(-0.01, ts) * step(ts, half1 + 0.05));
        float in1 = max(inS, inC);
        if (in1 > cover) {
            float len = coiled || !straight ? half1 + rho * x : on, across = coiled || !straight ? 1.0 - 2.0 * m : 2.0 * side / w;
            vec2  pair = 2.0 * home + step1;                   // the same number from either end
            float who = hash21(pair + 0.5), kind = float(k % 3);
            vec3  pic = richOf(vec2(hash21(vec2(who, 17.0)), hash21(vec2(who, 53.0))) + 0.9 * vec2(abs(len), 0.5 * w * across), lod + 1.3);
            pic /= 1.0 + 0.3 * luma(pic);
            vec3  tint = kind < 0.5 ? famCol(fh, 0.3) : kind < 1.5 ? mix(famCol(fract(fh + 0.45), 0.5), vec3(1.0, 0.9, 0.75), 0.2) : famLight(fract(fh + 0.08), 0.5, 0.7);
            vec2  nrm = coiled || !straight ? q / max(r, 1e-4) : vec2(cos(at), sin(at));
            float round1 = clamp(across, -1.0, 1.0);
            over = mix(pic, tint * (0.42 + 0.85 * luma(pic)), 0.78);
            over *= 0.34 + 0.72 * sqrt(max(1.0 - 0.82 * round1 * round1, 0.0)) + 0.55 * round1 * dot(nrm, LAMP2);
            cover = in1;
        }
    }
    // the cloths stretched between the bands, two kinds in turn, each with a piece of the world of its own
    vec2  whereC = sheetMap(apart * vec2(cloth.x + 0.5 * cloth.y, 0.8660254 * cloth.y) / 3.0 - drift, d);
    float whoC = hash21(cloth + 0.5);
    photo = richOf(vec2(hash21(vec2(whoC, 23.0)), hash21(vec2(whoC, 61.0))) + 0.95 * cdiv(p - whereC, d), lod);
    photo /= 1.0 + 0.3 * luma(photo);
    vec3  dye = kindC < 0.5 ? famCol(fract(fh + 0.52), 0.4) : mix(famCol(fract(fh + 0.03), 0.4), vec3(1.0, 0.93, 0.82), 0.25);
    col = mix(photo, dye * (0.2 + 1.15 * luma(photo)), 0.62) * (kindC < 0.5 ? 0.52 : 1.0);
    col *= 0.80 + 0.35 * dot(cdiv(p - whereC, d) / (0.4 * apart), LAMP2);
    // the ring's own disc, turned by what it has wound up
    float core = rho + 0.5 * w - 0.35 * w;
    float disc = smoothstep(core + px, core - px, r);
    vec2  sd = q + vec2(0.022, -0.03);
    shade = max(shade, smoothstep(core + 0.03, core - 0.01, length(sd)));
    col *= 1.0 - 0.72 * shade;
    float who = hash21(home + 0.5);
    float face = atan(dm.y, dm.x) + wound + 6.2831853 * who;
    vec2  o = rot2(face) * q / core;
    photo = richOf(vec2(hash21(vec2(who, 29.0)), hash21(vec2(who, 67.0))) + 0.17 * o, lod);
    photo /= 1.0 + 0.3 * luma(photo);
    vec3  plate = mix(photo, famLight(fract(fh + 0.45), 0.6, 0.35) * (0.35 + 0.9 * luma(photo)), 0.75);
    float spoke = cos(3.0 * atan(o.y, o.x)) * smoothstep(0.1, 0.5, length(o));
    plate *= 0.72 + 0.22 * spoke + 0.55 * dot(q / core, LAMP2) * smoothstep(0.0, 1.0, r / core);
    plate *= 1.0 - 0.6 * exp(-abs(r / core - 0.36) / 0.035);
    col = mix(col, plate, disc);
    col *= 1.0 - 0.5 * smoothstep(0.14, 0.0, abs(r / core - 1.0)) * (1.0 - cover);
    col = mix(col, over, cover);
    finish(col * 1.1);
}
