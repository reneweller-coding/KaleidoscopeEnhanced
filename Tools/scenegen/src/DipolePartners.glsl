//@doc
 * @brief DIPOLE PARTNERS: whirls that turn opposite ways go in pairs: each carries the other along, and the pair runs straight
 * across the plane, like a mushroom seen from above.  When two pairs run into each other they change partners, and the new pairs
 * leave in new directions; a slanting blow only bends their ways.  Six whirls move by exactly that law, each driven by all the
 * others, on a plane that closes on itself at its borders.  The fluid takes the photo's world and broad coloured bands along, and
 * rolls them into caps and stems and long bridges; slowly the fresh pattern comes up again below, so nothing ends as mush.
 *
 * Audio Reactivity (structure, not only light):
 *   audioLevel    -> the whirls' strength, and with it the pace of the whole dance (integrated in the field)
 *   audioAdvance  -> the bands move on through the fluid (integrated)
 *   audioBassSlow -> how much of the plane the light bands take
 *   audioSwell    -> how high the bands stand
 *
 * Knobs: bandP (how many bands), freshP (how soon the fresh pattern returns), hueP.
//@params bandP freshP
//@audio audioSwell audioBassSlow
//@state 384 216 60 32
//@body
uniform vec3 startSeed;                                       ///< Three random numbers of this appearance.
const int WHIRLS = 6;                                         ///< Three pairs.

/**  The velocity a whirl gives, on a plane that repeats after one height up and after stateRes.x / stateRes.y across.
 *
 * @param d     From the whirl to the place, in field heights. (in)
 * @param core  The size of its core. (in)
 *
 * @return
 *   The velocity for a whirl of strength one.
 **/
vec2 whirlFlow(vec2 d, float core)
{
    float wide = stateRes.x / stateRes.y;
    d.x -= wide * floor(d.x / wide + 0.5);
    float a = 6.2831853 * d.x, b = 6.2831853 * d.y;
    float down = cosh(a) - cos(b) + 0.5 * pow(6.2831853 * core, 2.0);
    return 0.5 * vec2(-sin(b) / down, sinh(a) / down - 2.0 * d.x / wide);
}

/**  Where a whirl is, from the field's store.
 *
 * @param k  Which. (in)
 *
 * @return
 *   Its place, in field heights.
 **/
vec2 whirlAt(int k) { return texelFetch(texState, ivec2(k, 0), 0).ba; }

/**  A whirl's strength.
 *
 * @param k  Which: even ones turn left, odd ones right. (in)
 *
 * @return
 *   The strength.
 **/
float whirlForce(int k) { return (k % 2 == 0 ? 1.0 : -1.0) * 0.2; }

/**  One step of the field: the world's displacement is carried, and the first cells hold the whirls' places.
 *
 * @return
 *   The displacement (rg), a whirl's place (ba, in the first cells).
 **/
vec4 stateStep()
{
    ivec2 ip = stCell();
    float wide = stateRes.x / stateRes.y;
    bool  store = ip.y == 0 && ip.x < WHIRLS;
    if (stateFrame < 0.5) {
        if (!store) return vec4(0.0);
        float n = float(ip.x / 2), an = 2.1 * n + 0.6 + 5.0 * hash11(n + 17.0 * startSeed.x);
        vec2  middle = vec2((0.2 + 0.3 * n) * wide, 0.3 + 0.35 * mod(n, 2.0));
        return vec4(0.0, 0.0, middle + (ip.x % 2 == 0 ? 0.085 : -0.085) * vec2(cos(an), sin(an)));
    }
    float pace = (0.65 + 1.1 * clamp(audioLevel, 0.0, 1.0)) / 60.0;
    vec2  at = store ? whirlAt(ip.x) : (vec2(ip) + 0.5) / stateRes.y, vel = vec2(0.0);
    for (int k = 0; k < WHIRLS; ++k) {
        if (store && k == ip.x) continue;
        vel += whirlForce(k) * whirlFlow(at - whirlAt(k), store ? 0.045 : 0.055);
    }
    vec4 c = vec4(0.0);
    vec2 place = at + vel * pace;
    if (store) {
        vel = vec2(0.0);
        vec2 cell = (vec2(ip) + 0.5) / stateRes.y;
        for (int k = 0; k < WHIRLS; ++k) vel += whirlForce(k) * whirlFlow(cell - whirlAt(k), 0.055);
    }
    c = stCarry(vel * pace * stateRes.y, 0.0022 + 0.004 * clamp(freshP, 0.0, 1.0));
    c.ba = vec2(0.0);
    if (store) c.ba = vec2(place.x - wide * floor(place.x / wide), place.y - floor(place.y));
    return c;
}

void main()
{
    if (statePass == 1) { fragColor = stateStep(); return; }
    vec2  p = screenP();
    vec2  cc = stView(p + 0.02 * vec2(sceneTime, 0.4 * sceneTime), 0.92);
    vec2  uv = stUV(cc);
    float lod = stLod(cc, resolution.y / (0.92 * stateRes.y));
    float pinch = exp2(lod);                                  // how far the fluid has pulled the world together
    float run = 0.05 * sceneTime + 0.14 * audioAdvance;
    float bands = 2.2 + 1.4 * clamp(bandP, 0.0, 1.0);
    vec2  ax = vec2(cos(6.2831853 * startSeed.y), sin(6.2831853 * startSeed.y));
    float x = bands * dot(uv, ax) + 0.22 * sin(4.0 * dot(uv, vec2(-ax.y, ax.x))) + run, k = floor(x), f = x - k;
    float fh = famHue(), wide = 0.5 + 0.22 * (clamp(audioBassSlow, 0.0, 1.0) - 0.3);
    vec3  photo = richOf(0.8 * uv, max(lod, 1.6));
    photo *= 1.4 / (0.45 + luma(photo));                      // its lights stay below white
    float l = luma(photo), px = bands * pinch / 1024.0 * 1.5;
    float who = mod(k, 3.0);
    vec3  one = who < 0.5 ? famCol(fh, 0.2) : who < 1.5 ? famLight(fract(fh + 0.1), 0.5, 0.7) : famCol(fract(fh + 0.12), 0.9);
    vec3  two = famCol(fract(fh + 0.5), 0.3 + 0.2 * who);
    float soft = max(px, 0.012), on = smoothstep(-soft, soft, f) * smoothstep(wide + soft, wide - soft, f) + smoothstep(1.0 - soft, 1.0 + soft, f);
    float in1 = on > 0.5 ? min(f, wide - f) / wide : min(f - wide, 1.0 - f) / (1.0 - wide);
    vec3  col = mix(photo, one * (0.25 + 1.15 * l), 0.6), low = mix(photo, two * (0.1 + 0.95 * l), 0.6) * 0.6;
    float high = 0.45 + 0.4 * clamp(audioSwell, 0.0, 1.0), crisp = smoothstep(0.3, 0.05, px);
    col *= mix(0.95, 1.12 - high * exp(-max(in1, 0.0) / 0.16), crisp);
    low *= mix(0.9, 0.5 + 0.6 * smoothstep(0.0, 0.35, in1), crisp);
    col = mix(low, col, clamp(on, 0.0, 1.0));
    finish(col);
}
