//@doc
 * @brief KALEIDO RELIEF: a goldsmith's bowl without a bottom.  Wreath lies round wreath, worked out of the
 * ground: broad petals with a rounded back, pointed leaves with a sharp ridge, beads, cords and plain
 * fillets, each a whole number of times round the middle, so that two mirrors would show nothing new.  Every
 * petal and every leaf holds a piece of the photo as enamel, sharp and in its own colours, mirrored at the
 * petal's rib; beads and fillets are metal in the photo's brightest colour.  The wreaths grow out of the
 * middle and wander outwards without end, and one low lamp goes round the bowl: it lights the backs that
 * face it, leaves long shadows behind them and runs along the rims.
 *
 * Audio Reactivity (structure, not only light):
 *   sceneAdvance     -> the wreaths wander outwards, the lamp goes round (integrated)
 *   audioPhase       -> the photo turns in its enamel (integrated)
 *   audioSwell       -> the gloss
 *   audioKick, audioSnare -> petals and beads each light up with one of them
 *   voiceP           -> the voices' roles behind the mirrors (mirrorVoices()): kick, snare, hi-hat, melody,
 *                       stereo, build-up and bar phase each light a part of the chamber; 0 = none
 *
 * Knobs: petalsP (how many petals), orderP (how the wreaths follow each other), pieceP (how much of the
 * photo a petal holds), depthP (how high the forms stand), lampP (where the lamp begins), hueP.  Distinct
 * from KaleidoPetalBloom (flat petals of light) and ShadedReliefPhoto (the photo itself in relief).
//@params petalsP orderP pieceP depthP lampP
//@audio audioSwell audioKick audioSnare
//@body
/** Half the angle of a petal: the angle between the two mirrors. */
float gHalf = 0.5;
/** How the wreaths follow each other: a turn of their order. */
float gOrder = 0.0;

/**  The form of a wreath: what kind it is and how broad, in the logarithm of the radius, in which every wreath keeps its size while it grows.
 *
 * @param i  The wreath in the row of eight. (in)
 *
 * @return
 *   x the kind (0 petals, 1 leaves, 2 beads, 3 a fillet, 4 a cord), y the breadth in units of a petal's half angle.
 **/
vec2 wreath(int i)
{
    if (i == 0) return vec2(0.0, 1.55);
    if (i == 1) return vec2(3.0, 0.16);
    if (i == 2) return vec2(2.0, 0.40);
    if (i == 3) return vec2(3.0, 0.16);
    if (i == 4) return vec2(1.0, 1.45);
    if (i == 5) return vec2(4.0, 0.34);
    if (i == 6) return vec2(0.0, 0.95);
    return vec2(2.0, 0.26);
}

/**  The ground at a place of the bowl.
 *
 * @param q     x the logarithm of the radius plus the way of the wreaths, y the angle. (in)
 * @param cell  Returns the place in its form: xy from the form's middle, along the radius and across, z the form's breadth, w the wreath's
 *              number, which stays with it on its way. (out)
 * @param kind  Returns the wreath's kind. (out)
 *
 * @return
 *   The height in units of a petal's half angle.
 **/
float bowl(vec2 q, out vec4 cell, out float kind)
{
    float all = 0.0, x, y = abs(mod(q.y + gHalf, 2.0 * gHalf) - gHalf) / gHalf, id;
    for (int i = 0; i < 8; ++i) all += wreath(i).y;
    x = q.x / gHalf;
    id = 8.0 * floor(x / all);
    x = mod(x, all);
    vec2 w = vec2(0.0);
    for (int i = 0; i < 8; ++i) {
        w = wreath((i + int(gOrder)) % 8);
        if (x < w.y || i == 7) { id += float(i); break; }
        x -= w.y;
    }
    kind = w.x;
    float t = clamp(x / w.y, 0.0, 1.0), h = 0.0;                    // 0 at the wreath's inner edge .. 1 at the outer one
    bool other = mod(id, 2.0) > 0.5;                              // every other wreath stands on the other mirror
    if (other) y = 1.0 - y;
    cell = vec4(x - 0.5 * w.y, y, w.y, id);
    if (kind < 0.5 || (kind > 0.5 && kind < 1.5)) {
        // petals and leaves: one row in front, the next one between them and lower
        for (int k = 0; k < 2; ++k) {
            float v = k == 0 ? y : 1.0 - y, s = k == 0 ? t : t - 0.10, b, g;
            if (kind < 0.5) {
                b = 0.99 * sqrt(max(sin(3.14159265 * pow(clamp(s, 0.0, 1.0), 0.72)), 0.0)) * smoothstep(1.0, 0.93, s);
                g = v < b ? sqrt(1.0 - v * v / (b * b)) * (0.30 + 0.70 * s) * (1.0 - 0.10 * exp(-v * v / 0.004)) : 0.0;
            } else {
                b = 0.97 * pow(clamp(1.0 - s, 0.0, 1.0), 0.62);
                g = v < b ? (1.0 - v / b) * (0.40 + 0.35 * s) + 0.10 : 0.0;
            }
            g = k == 0 ? (g > 0.0 ? 0.22 + 0.62 * g : 0.0) : 0.45 * g;
            if (g > h) { h = g; if (k == 1) cell = vec4(x - 0.5 * w.y, 1.0 - y, w.y, id + 0.5); }
        }
    } else if (kind < 2.5) {
        float m = floor(1.0 / w.y + 0.5), b = 0.5 / m, z = abs(mod(y + b, 2.0 * b) - b);    // m beads to a half petal
        vec2 d = vec2(x - 0.5 * w.y, z) / (0.5 * w.y * 0.94);
        h = 0.52 * w.y * sqrt(max(1.0 - dot(d, d), 0.0));
    } else if (kind < 3.5) {
        h = 0.62 * w.y * sqrt(max(1.0 - (2.0 * t - 1.0) * (2.0 * t - 1.0), 0.0)) + 0.06;
    } else {
        float s = 2.0 * t - 1.0, c = abs(fract(y * floor(2.6 / w.y + 0.5) * 0.5 + 0.35 * s) - 0.5) * 2.0;
        h = 0.55 * w.y * sqrt(max(1.0 - s * s, 0.0)) * (0.72 + 0.28 * sqrt(max(1.0 - (2.0 * c - 1.0) * (2.0 * c - 1.0), 0.0)));
    }
    return h;
}

void main()
{
    vec2 p = screenP();
    float n = floor(mix(6.0, 12.99, petalsP)), rho = max(length(p), 1e-4), turn = 0.010 * sceneTime + 0.05 * audioPhase;
    gHalf = 3.14159265 / n;
    gOrder = floor(7.99 * orderP);
    vec2 er = p / rho, et = vec2(-er.y, er.x), q = vec2(log(rho) - 0.035 * sceneTime - 0.30 * sceneAdvance + 40.0, atan(p.y, p.x) + turn);
    vec4 cell, none;
    float kind, skip, e = 0.75 / resolution.y / rho * 1.4 + 0.0015, high = mix(0.55, 1.05, depthP);
    float h = bowl(q, cell, kind);
    vec2 g = vec2(bowl(q + vec2(e, 0.0), none, skip) - bowl(q - vec2(e, 0.0), none, skip), bowl(q + vec2(0.0, e), none, skip) - bowl(q - vec2(0.0, e), none, skip)) * gHalf / (2.0 * e);
    vec3 nrm = normalize(vec3(-high * (g.x * er + g.y * et), 1.0));
    // the lamp goes round the bowl, low; the way to it in the bowl's own measure, in which all wreaths are of one size
    float lampTurn = 0.05 * sceneTime + 0.9 * sceneAdvance + 6.28 * lampP;
    vec3 lamp = vec3(0.95 * vec2(cos(lampTurn), sin(lampTurn)), 0.50), dl = normalize(lamp - vec3(p, 0.0));
    vec2 to = vec2(dot(dl.xy, er), dot(dl.xy, et));
    float dark = 0.0, up = high * h * gHalf;
    for (int i = 1; i < 9; ++i) {
        float s = gHalf * 0.075 * float(i) * (1.0 + 0.08 * float(i));
        dark = max(dark, (high * gHalf * bowl(q + to * s, none, skip) - up - dl.z * s) / (0.006 + 0.10 * s));
    }
    float lit = max(dot(nrm, dl), 0.0) * (1.0 - 0.85 * smoothstep(0.0, 1.0, dark)), swell = clamp(audioSwell, 0.0, 1.0);
    // the enamel: a piece of the photo of its own for every wreath
    vec3 mean = mirrorMean();
    float k = mirrorPiece(0.20, pieceP);
    vec2 wander = vec2(0.013, 0.011) * sceneTime + 6.28 * vec2(hash11(cell.w), hash11(cell.w + 7.3));
    vec4 r = vec4(cell.xy, 1.0 / (rho * gHalf), 0.0);
    vec3 axis = vec3(0.0, 0.35, 0.95), seen = mirrorSeen(mean, k, wander);
    vec3 c = mirrorShine(mirrorPhoto(mirrorChamber(r, axis, k, 0.02 * sceneTime + 0.12 * audioPhase + 2.4 * cell.w, wander), seen), seen);
    vec3 gold = vec3(0.0);
    for (int i = 0; i < 8; ++i) {
        vec3 t = mirrorTap(fract(0.5 + float(i) * vec2(0.7548777, 0.5698403)), 6.0);
        gold += t * dot(t, t) * exp(6.0 * (t.r - t.b));           // of all colours the photo has, its brightest warm one
    }
    gold = mix(gold / max(max(gold.r, max(gold.g, gold.b)), 1e-6), vec3(1.0), 0.12);
    vec3 back = reflect(vec3(0.0, 0.0, -1.0), nrm);
    float gloss = max(dot(back, dl), 0.0) * (1.0 - 0.8 * smoothstep(0.0, 1.0, dark)), metal = kind > 1.5 ? 1.0 : 0.0, deep = smoothstep(0.0, 0.30, h);
    float hit = metal > 0.5 ? clamp(audioSnare, 0.0, 1.0) : clamp(audioKick, 0.0, 1.0);
    vec3 enamel = c * (0.20 + 0.25 * deep + 1.05 * lit + 0.18 * hit) + 0.35 * (0.6 + 0.6 * swell) * pow(gloss, 40.0);
    vec3 plate = gold * (0.08 + 0.18 * deep + 0.62 * lit + 0.45 * luma(mirrorShine(mirrorTap(0.5 + 0.42 * back.xy, 5.0), mean)) + (1.1 + 0.8 * swell + 0.5 * hit) * pow(gloss, 7.0));
    vec3 col = mix(enamel, plate, metal) * mix(0.35, 1.0, deep);
    finish(mirrorVoices(col, r, axis, 0.20) * smoothstep(0.0, 0.035, rho));
}
