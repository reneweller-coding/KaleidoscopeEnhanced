//@doc
 * @brief CHORD CONSTELLATION: every tone has a star of its own in an endless field of mirrors.  The field is
 * a real kaleidoscope, three mirrors round a piece of the photo, and lies in the dusk; a note that sounds
 * lights the star at its place, in the photo's own colours, and the star opens like a flower.  A chord is a
 * constellation: the stars are laid out as the net of tones (Euler's Tonnetz), where a step up is a fifth, a
 * step up to the right a major third and a step up to the left a minor third, so that what sounds well
 * together lies side by side, a major chord is a triangle that points to the right, a minor chord one that
 * points to the left, and threads of light run along the mirrors between neighbours that sound.  High notes
 * lie high.  A note that ends does not go out: the brightest grains of the photo glow on for some seconds
 * like an ember.
 *
 * Audio Reactivity (structure, not only light):
 *   audioNotes[24], audioNoteCount -> the stars: which one, how bright, how far open, and their embers.  The
 *                         notes come from the instrument itself (docs/score-notes.md); where none says
 *                         them, the analysis guesses a few quiet ones
 *   audioSoundLayerLevel[8], audioSoundLayerBright[8], audioSoundLayerTonal[8] -> the dusk between the stars: every
 *                         layer of the sound is a soft band of light at the height of its brightness
 *   audioHarmAdvance, audioPhase -> the photo wanders and turns behind the mirrors (integrated)
 *   audioSwell         -> how deep the dusk is
 *   voiceP             -> the voices' roles behind the mirrors (mirrorVoices()), for music with drums; 0 =
 *                         none
 *
 * Knobs: tubeP (the mirrors: stars of six or stars of twelve), placesP (how many stars), startP (which part
 * of the field comes by first), pieceP (how much of the photo a mirror holds), glowP (how far a note throws
 * its light), threadP (the threads), secondP (above 0.45 a star that sounds opens the view on the second
 * photo, along the drawing of the first), hueP.
 * Distinct from Tonnetz, which draws the net as dots and lines over a photo and knows twelve pitch
 * classes, and from ChromaKaleidoscope, whose twelve wedges are the classes.
//@params tubeP placesP startP pieceP glowP threadP secondP
//@audio audioSwell audioHarmAdvance audioSoundLayerLevel[8] audioSoundLayerBright[8] audioSoundLayerTonal[8]
//@body
/** The tone in the middle of the picture (D4): two fifths above and below it, with their neighbours, fit into it. */
const float Middle = 62.0;
/** How far the kinds of voices throw their light, in steps of the net (noteVoice()): a drone far, a bell hardly. */
const float Reach[6] = float[6](0.75, 1.10, 0.85, 1.00, 0.55, 0.48);
/** How much of a ring they send out when they begin: a bell most, a drone none. */
const float Stroke[6] = float[6](0.5, 0.0, 0.2, 0.4, 0.8, 1.0);

// ---- the net of tones ----
// its corners are the corners of the mirrors; "mirror" in the names keeps the modulation of the numbers away from it

/**  A place on the net.
 *
 * @param s  The steps: x fifths up, y major thirds up to the right. (in)
 *
 * @return
 *   The place, in lengths of a step.
 **/
vec2 mirrorNet(vec2 s) { return vec2(0.8660254 * s.y, s.x + 0.5 * s.y); }

/**  The steps that lead to a place: mirrorNet() turned round.
 *
 * @param x  The place. (in)
 *
 * @return
 *   Fifths and major thirds.
 **/
vec2 mirrorNetSteps(vec2 x) { return vec2(x.y - 0.5773503 * x.x, 1.1547005 * x.x); }

/**  The triangle of the net that holds a place.
 *
 * @param s     The steps of the place (mirrorNetSteps()). (in)
 * @param tone  Returns the tones at its corners, in semitones from the one at the origin. (out)
 *
 * @return
 *   How near each corner is: three shares that add up to 1.
 **/
vec3 mirrorNetCorners(vec2 s, out vec3 tone)
{
    vec2 c = floor(s), f = s - c;
    bool upper = f.x + f.y > 1.0;
    tone = 7.0 * c.x + 4.0 * c.y + (upper ? vec3(11.0, 4.0, 7.0) : vec3(0.0, 7.0, 4.0));
    return upper ? vec3(f.x + f.y - 1.0, 1.0 - f.x, 1.0 - f.y) : vec3(1.0 - f.x - f.y, f.x, f.y);
}

/**  Where a tone lies, seen from a place: four fifths up and seven thirds down lead to the same tone again, a little
 * over six steps to the side.
 *
 * @param t  The tone, a whole number of semitones from the one at the origin. (in)
 * @param s  The steps of the place (mirrorNetSteps()). (in)
 *
 * @return
 *   The way from the nearest star of the tone to the place, in lengths of a step.
 **/
vec2 mirrorNetTone(float t, vec2 s)
{
    vec2 a = vec2(s.x + t, s.y - 2.0 * t);
    float k = floor((0.5 * a.x - 5.0 * a.y) / 37.0 + 0.5);
    return mirrorNet(a - k * vec2(4.0, -7.0));
}

/**  The same for the tone in whatever octave: three thirds are an octave, four fifths less a third are two.
 *
 * @param t  The tone, a whole number of semitones from the one at the origin. (in)
 * @param s  The steps of the place (mirrorNetSteps()). (in)
 *
 * @return
 *   The way from the nearest star of its name to the place, in lengths of a step.
 **/
vec2 mirrorNetName(float t, vec2 s)
{
    vec2 a = vec2(s.x + t, s.y - 2.0 * t), best = vec2(9.0);
    vec2 c = floor(vec2((a.y + 0.25 * a.x) / 3.0, 0.25 * a.x));
    for (int i = 0; i < 4; ++i) {
        vec2 k = c + vec2(float(i & 1), float(i >> 1)), d = mirrorNet(a - vec2(4.0 * k.y, 3.0 * k.x - k.y));
        if (dot(d, d) < dot(best, best)) best = d;
    }
    return best;
}

/**  The mirrors whose corners are the net's.
 *
 * @param r     The ray. (in)
 * @param s     The length of a step on the screen. (in)
 * @param many  Stars of twelve instead of stars of six. (in)
 * @param axis  Returns the axis and the size of the chamber (mirrorAxis()). (out)
 *
 * @return
 *   The ray between the mirrors.
 **/
vec4 mirrorNetField(vec4 r, float s, bool many, out vec3 axis)
{
    int kind = many ? 2 : 0;
    float d = (many ? 0.5 : 0.8660254) * s;
    axis = mirrorAxis(kind, d);
    return mirrorTriangle(many ? mirrorMove(r, 1.0, 0.5235988, vec2(0.0)) : r, kind, d);
}

void main()
{
    vec2 p = screenP();
    bool many = tubeP >= 0.55;
    float s = mix(0.32, 0.21, placesP);                                 // a step of the net on the screen
    // the field glides on for ever, along the line on which every tone returns at its own height
    vec2 again = mirrorNet(vec2(4.0, -7.0));
    vec2 glide = 0.014 * sceneTime * normalize(again) + s * (startP * again + 0.3 * vec2(0.0, sin(0.031 * sceneTime)));
    vec4 r = mirrorMove(mirrorRay(p), 1.0, 0.12 * sin(0.023 * sceneTime + 6.28 * startP), glide);
    vec2 st = mirrorNetSteps(r.xy / s);
    vec3 tones, b = mirrorNetCorners(st, tones);

    // ---- what the notes do to this place ----
    float light = 0.0, ember = 0.0, core = 0.0, ring = 0.0, open = -9.0, heard = 0.0;
    vec3 lit = vec3(0.0);
    vec2 bulge = vec2(0.0);
    for (int i = 0; i < min(audioNoteCount, 24); ++i) {
        vec4 n = audioNotes[i];
        if (n.y <= 0.0) continue;
        int voice = clamp(noteVoice(n), 0, 5);
        float shine = 1.6 * noteLight(n) / (1.0 + 0.6 * noteLight(n)); // a quiet note has a good light too
        heard += shine;
        float t = notePitch(n) - Middle, low = floor(t), part = smoothstep(0.2, 0.8, t - low);
        float wide = Reach[voice] * mix(1.15, 0.8, n.x) * mix(0.75, 1.25, glowP);
        float away = smoothstep(11.0, 17.0, abs(t));                    // its own star lies outside the picture
        for (int j = 0; j < 2; ++j) {                                   // a pitch between two tones lights both
            float k = j == 0 ? 1.0 - part : part;
            if (k <= 0.0) continue;
            float on = k * shine, glow = k * noteEmber(n), tone = low + float(j);
            vec2 v = mirrorNetTone(tone, st), e = mirrorNetName(tone, st);
            float l = length(v), m = length(e);
            lit += on * step(abs(tones - tone), vec3(0.5));
            float pool = exp(-l * l / (2.0 * wide * wide)) * (1.0 - smoothstep(2.2, 3.0, l));
            pool += mix(0.30, 0.85, away) * exp(-m * m / mix(0.22, 0.5, away)) * (1.0 - smoothstep(1.2, 1.5, m));
            light += on * pool;
            ember += glow * pool;
            float a = l - 0.35 * n.z;                                   // the ring a struck note sends out
            ring += Stroke[voice] * k * n.y * exp(-a * a / 0.03 - n.z / 1.8) * (1.0 - smoothstep(2.2, 3.0, l));
            if (l > 0.86) continue;
            // the star: a small core and six rays along the mirrors; the piece round it grows as a flower opens
            float turn = atan(v.y, v.x + 1e-6) - 1.5707963, ray = 0.5 + 0.5 * cos(6.0 * turn);
            core += (on + 0.4 * glow) * (exp(-l * l / 0.006) + 0.5 * pow(ray, 6.0) * exp(-l / 0.13));
            float w = max(1.0 - l * l / 0.72, 0.0), grown = 1.0 - exp(-n.z / 1.5);
            bulge -= 0.30 * k * n.y * grown * w * w * v;
            float petals = many ? 0.92 - 0.12 * abs(sin(6.0 * turn)) : 0.50 - 0.14 * abs(sin(3.0 * turn));
            float far = petals * min(1.25 * on + glow, 1.0) * (1.0 - exp(-n.z / 0.9));
            open = max(open, mix(-0.4, far - l, smoothstep(0.0, 0.1, far)));
        }
    }
    // the threads along the mirrors between neighbours that sound, and the light in a chord's triangle
    vec3 pair = sqrt(lit.yzx * lit.zxy);
    float thread = dot(pair * smoothstep(0.0, 0.3, 4.0 * b.yzx * b.zxy), exp(-b * b / 0.0021));
    float face = pow(lit.x * lit.y * lit.z, 0.3333333) * 27.0 * b.x * b.y * b.z;

    // ---- the photo behind the mirrors ----
    r.xy += s * bulge;
    vec3 axis;
    r = mirrorNetField(r, s, many, axis);
    vec2 wander = vec2(0.021, 0.015) * sceneTime + 0.12 * audioHarmAdvance + 6.28 * vec2(placesP, pieceP);
    float piece = mirrorWiden(mirrorPiece(axis.z, pieceP), wander);
    vec4 u = mirrorChamber(r, axis, piece, 0.02 * sceneTime + 0.1 * audioPhase, wander);
    vec3 mean = mirrorSeen(mirrorMean(), piece, wander);
    vec3 c = mirrorShine(mirrorPhoto(u, mean), mean), near = mirrorShine(mirrorTap(u.xy, 6.0), mean);
    float grain = luma(c);
    if (secondP > 0.45 && open > -0.6) {
        // the opening follows the drawing of the photo that gives way: the other one comes through its dark parts first
        float way = open + 0.6 * min(0.42 - luma(mirrorShine(mirrorTap(u.xy, 3.0), mean)), 0.1);
        float door = smoothstep(0.0, 0.05, way);
        c = mix(c * (1.0 - 0.45 * smoothstep(-0.12, 0.0, way)), mirrorOther(u), door);
        c *= 1.0 + 0.5 * exp(-way * way / 0.0012);
        near = mix(near, imgB(u.xy, 6.0), door);
    }

    // ---- the light ----
    float dusk = 0.20 + 0.10 * clamp(audioSwell, 0.0, 1.0) + 0.20 * exp(-0.7 * heard); // brighter with hardly a note
    for (int i = 0; i < 8; ++i) {
        float h = p.y - mix(-0.45, 0.45, audioSoundLayerBright[i]);
        dusk += 0.16 * audioSoundLayerLevel[i] * mix(0.5, 1.0, audioSoundLayerTonal[i]) * exp(-h * h / 0.02);
    }
    float g = light + 0.5 * face;
    dusk += (1.0 - dusk) * (1.0 - exp(-1.9 * g * sqrt(g)));
    vec3 col = mirrorShade(mirrorVoices(c, r, axis, axis.z), mean, dusk);
    col *= 1.0 + (0.5 * max(g - 1.0, 0.0) + 0.5 * ring) / (1.0 + luma(col));
    vec3 star = (near + 0.02) / (max(near.r, max(near.g, near.b)) + 0.02);
    col += (0.9 * core + 0.55 * threadP * thread) * mix(star, vec3(1.0, 0.96, 0.9), 0.2);
    // the embers: the brightest grains, each with a slow breath of its own, in the photo's hue made deeper
    vec3 own = mean / max(max(mean.r, max(mean.g, mean.b)), 0.03);
    float breath = 0.55 + 0.45 * sin(1.3 * sceneTime + 6.2831853 * valueNoise2(240.0 * u.xy));
    col += 1.8 * min(ember, 1.2) * smoothstep(0.42, 0.85, grain) * breath
         * mix(own, own * own * vec3(1.0, 0.75, 0.6), 0.6);
    finish(col);
}
