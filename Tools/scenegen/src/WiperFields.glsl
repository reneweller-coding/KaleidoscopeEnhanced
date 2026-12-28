//@doc
 * @brief WIPER FIELDS: a plane full of windscreen wipers, set so closely that their fields overlap everywhere.  Every arm
 * swings to and fro at its own moment, and with every sweep it wipes a new picture over its field: a piece of the photo's
 * world that at first still goes along with the arm and then comes to rest.  Whoever wiped a place last is seen there.
 * When that was is known exactly: an arm at the angle A sin(t) passes a place twice a round, at asin(angle / A) and half a
 * round less that, and the youngest of all these passes wins.  So the whole plane is cut anew all the time into arcs and
 * straight edges, and none of it is ever remembered.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance, audioPhase -> the arms' swing (integrated)
 *   audioSpectrumSlow        -> how far each arm reaches: every wiper has a part of the sound of its own
 *   audioSwell               -> how broad the blades are
 *
 * Knobs: sizeP (how far apart the wipers stand), swingP (how far they swing), orderP (how much their moments differ), hueP.
//@params sizeP swingP orderP
//@audio audioSwell audioSpectrumSlow[32]
//@body
const vec2  LAMP = vec2(-0.55, 0.835);                        ///< Where the light comes from.
const float PI = 3.1415927;                                   ///< Half a turn.
const float PICK = 5.7;                                       ///< Which colour a wiper begins with.  A constant on purpose: the program's modulation moves
                                                              ///< plain numbers with the music, and the pieces changed colour without being wiped.
const float STEP = 0.382;                                     ///< How far the colour goes on from wipe to wipe (a constant for the same reason).

/**  A piece of the photo's world as a material: its lights held below white, mixed with a colour of the scene.  Its light and
 * dark are drawn most of the way to the picture's mean: the fields are large, and the streaks of the arms shall carry them.
 *
 * @param uv    Where in the world. (in)
 * @param lod   The mip level. (in)
 * @param tint  The colour of the scene. (in)
 * @param k     How much of that colour, 0..1. (in)
 *
 * @return
 *   The material's colour.
 **/
vec3 skin(vec2 uv, float lod, vec3 tint, float k)
{
    vec3  c = richOf(uv, lod);
    float l = luma(c), mean = luma(richOf(vec2(0.5), 9.0)), m = 1.4 * mix(l / (0.45 + l), mean / (0.45 + mean), 0.78);
    c = max(mix(vec3(m), c * (m / max(l, 0.004)), 1.3), 0.0);
    return mix(c, tint * (0.06 + 1.25 * m), k);
}

void main()
{
    float space = 0.42 + 0.14 * clamp(sizeP, 0.0, 1.0);       // from wiper to wiper on the screen
    float lean = 0.2 + 0.009 * sceneTime;
    vec2  p = (rot2(lean) * screenP() + vec2(0.012, -0.015) * sceneTime) / space, lamp = rot2(lean) * LAMP;
    float run = 0.26 * sceneTime + 0.07 * audioAdvance + 0.02 * audioPhase;
    float px = 1.0 / (space * resolution.y);
    float fh = famHue();
    float swing = 1.45 + 0.75 * clamp(swingP, 0.0, 1.0);
    float row0 = floor(p.y / 0.8660254 + 0.5);

    float best = 1e3, bestWho = 0.0, bestNo = 0.0, bestDir = 1.0, bestR = 1.0, bestReach = 1.0;
    vec2  bestV = vec2(0.0);
    float blade = 1e3, bladeAlong = 0.0, bladeSide = 0.0, bladeWho = 0.0, shadow = 1e3, cap = 1e3;
    vec2  capV = vec2(0.0), bladeN = vec2(0.0);
    for (int j = -2; j <= 2; ++j) {
        float row = row0 + float(j), shift = 0.5 * mod(row, 2.0), col0 = floor(p.x - shift + 0.5);
        for (int i = -1; i <= 1; ++i) {
            vec2  g = vec2(col0 + float(i), row), c = vec2(g.x + shift, row * 0.8660254), v = p - c;
            float r = length(v);
            if (r > 1.45) continue;
            float who = hash21(g + 0.5);
            float reach = 1.12 + 0.15 * clamp(1.4 * audioSpectrumSlow[int(2.0 + 22.0 * who)], 0.0, 1.0);
            float home = 2.0 * PI * fract(who * 7.31), beat = run + (g.x * 1.9 + g.y * 1.1) * 0.55 + 6.2831853 * clamp(orderP, 0.0, 1.0) * fract(who * 91.3);
            float now = home + swing * sin(beat);
            vec2  arm = vec2(cos(now), sin(now));
            if (r < reach) {
                float an = atan(v.y, v.x) - home;
                an -= 2.0 * PI * floor(an / (2.0 * PI) + 0.5);
                if (abs(an) < swing) {
                    float x = asin(an / swing);
                    float n1 = floor((beat - x) / (2.0 * PI)), n2 = floor((beat - PI + x) / (2.0 * PI));
                    float a1 = beat - x - 2.0 * PI * n1, a2 = beat - PI + x - 2.0 * PI * n2;
                    float age = min(a1, a2);
                    if (age < best) {
                        best = age;
                        bestWho = who;
                        bestNo = a1 < a2 ? 2.0 * n1 : 2.0 * n2 + 1.0;
                        bestDir = a1 < a2 ? 1.0 : -1.0;
                        bestV = v;
                        bestR = r;
                        bestReach = reach;
                    }
                }
            }
            // the arm: slim at the pivot, a blade further out
            float t = clamp(dot(v, arm), 0.0, reach - 0.02), s = dot(v, vec2(-arm.y, arm.x));
            float wide = mix(0.018, 0.032 + 0.024 * clamp(audioSwell, 0.0, 1.0), smoothstep(0.2, 0.34, t));
            float d = length(v - t * arm) - wide;
            if (d < blade) { blade = d; bladeAlong = t; bladeSide = s / wide; bladeWho = who; bladeN = vec2(-arm.y, arm.x); }
            vec2  w = v + 0.05 * lamp;
            shadow = min(shadow, length(w - clamp(dot(w, arm), 0.0, reach - 0.02) * arm) - wide);
            if (r < cap) { cap = r; capV = v; }
        }
    }
    vec3  col = skin(0.2 * p, 3.2, famCol(fract(fh + 0.24), 0.3), 0.75) * 0.75;
    if (best < 1e2) {
        float pick = fract(bestWho * PICK + STEP * bestNo);
        vec3  tint = pick < 0.27 ? famCol(fract(fh + 0.02), 0.5) * 0.85 : pick < 0.54 ? famCol(fract(fh + 0.46), 0.4) : pick < 0.78 ? famLight(fh, 0.5, 0.75) : famCol(fract(fh + 0.56), 0.6) * 0.6;
        float still = -bestDir * 0.5 * exp(-1.5 * best);     // the picture still goes along with the arm, then comes to rest
        vec2  own = vec2(hash21(vec2(bestWho * 71.0, bestNo)), hash21(vec2(bestNo, bestWho * 53.0)));
        vec2  z = rot2(-still) * bestV;
        col = skin(own + 0.3 * z, 4.0, tint, 0.78);
        col *= 0.72 + 0.55 * exp(-0.9 * best);                // wet, then dry
        // streaks along the way of the arm, and the rim of drops where the blade's end went
        float ring = 0.5 + 0.5 * cos(2.0 * PI * bestR * 9.0 + 6.0 * bestWho);
        col *= 1.0 - ring * (0.14 + 0.2 * exp(-0.8 * best));
        col *= 1.0 - 0.55 * exp(-(bestReach - bestR) / 0.008);
        col *= 0.75 + 0.25 * smoothstep(0.0, 0.12, bestReach - bestR);
    }
    col *= 0.66 + 0.34 * smoothstep(-0.05, 0.13, shadow);
    float on = smoothstep(px, -px, blade);
    vec3  rod = skin(vec2(bladeWho, fract(bladeWho * 17.0)) + 0.2 * vec2(bladeAlong, 0.1 * bladeSide), 2.0, famLight(fh, 0.5, 0.6), 0.7);
    rod *= 0.72 + 0.38 * bladeSide * dot(bladeN, lamp) - 0.22 * exp(-abs(bladeSide) / 0.2);
    rod *= 0.45 + 0.55 * smoothstep(0.0, 2.0 * px, -blade);
    col = mix(col, rod, on);
    float dc = 0.085 - cap;
    vec3  nut = famLight(fract(fh + 0.46), 0.4, 0.35) * (0.6 + 0.55 * dot(capV / 0.085, lamp));
    nut *= 1.0 - 0.7 * exp(-abs(cap - 0.045) / 0.006);
    col = mix(col, nut * (0.12 + 0.88 * smoothstep(0.0, 2.5 * px, dc)), smoothstep(-px, px, dc));
    finish(col);
}
