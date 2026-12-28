//@doc
 * @brief BLASCHKE DISCS: a map that winds a disc onto itself three times round, and then twice round again.  Such a map (a
 * Blaschke product) has a zero for every time it goes round, and all the plane outside the disc is its mirror picture.  What is
 * wound up here is a single blossom: petals over petals, born small in its heart, growing outward until they slip under the
 * disc's rim.  Drawn back through the map there is a blossom at every zero, each bent to fit its neighbours without a gap, and
 * since the zeros wander, blossoms swell, take petals from each other, melt together into one and part again.  The whole
 * tumbles slowly like a ball, so that the rim is sometimes a circle and sometimes a straight line.  The map keeps all angles, so
 * the photo's world on the petals is never squashed, only made larger and smaller.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance     -> the petals' growing and the zeros' wandering (integrated)
 *   audioPhase       -> the blossoms turn (integrated)
 *   audioBassSlow    -> how deep the petals are cut
 *   audioSwell       -> how much the petals curl up at their edges
 *
 * Knobs: petalsP (how many petals), wideP (how far out the zeros go), layersP (how thick the layers are), hueP.
//@params petalsP wideP layersP
//@audio audioSwell audioBassSlow audioPhase
//@body
uniform vec3 startSeed;                                       ///< Three random numbers of this appearance.
/**  The product of two complex numbers.
 *
 * @param a  The first. (in)
 * @param b  The second. (in)
 *
 * @return
 *   a times b.
 **/
vec2 cxMul(vec2 a, vec2 b) { return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }
/**  The quotient of two complex numbers.
 *
 * @param a  The first. (in)
 * @param b  The second. (in)
 *
 * @return
 *   a divided by b.
 **/
vec2 cxDiv(vec2 a, vec2 b) { return vec2(a.x * b.x + a.y * b.y, a.y * b.x - a.x * b.y) / max(dot(b, b), 1e-12); }

/**  One factor of the product: the disc's own map that takes a to the middle; the slope gathers as a sum.
 *
 * @param z      The place. (in)
 * @param a      The zero. (in)
 * @param slope  The derivative of the product's logarithm. (inout)
 *
 * @return
 *   The factor.
 **/
vec2 factorAt(vec2 z, vec2 a, inout vec2 slope)
{
    vec2 up = z - a, down = vec2(1.0, 0.0) - cxMul(vec2(a.x, -a.y), z);
    slope += cxDiv(vec2(1.0 - dot(a, a), 0.0), cxMul(up, down));
    return cxDiv(up, down);
}

/**  A petal's piece of the photo's world.  It is drawn on the petal and bends with it; where the map magnifies it beyond its own
 * fineness the petal is cut from the picture as it lies in the plane instead, which stays crisp and calm there.
 *
 * @param own    Where the piece lies in the photo. (in)
 * @param q      The place on the petal. (in)
 * @param unit   A pixel in the measure of q. (in)
 * @param plane  The place in the plane. (in)
 *
 * @return
 *   The colour.
 **/
vec3 petalOf(vec2 own, vec2 q, float unit, vec2 plane)
{
    float broad = max(unit * resolution.y / 720.0 * 1024.0, 1e-5); // texels to a pixel of a picture 720 high
    float f = smoothstep(1.4, 0.45, broad);
    vec3  c = vec3(0.0);
    if (f < 1.0) c = richOf(own + q, clamp(log2(max(unit * 1024.0, 1e-5)), 1.4, 7.5));
    return f > 0.0 ? mix(c, richOf(own + plane, 1.8), f) : c;
}

void main()
{
    float run = 0.05 * sceneTime + 0.13 * audioAdvance;
    float wide = 0.42 + 0.3 * clamp(wideP, 0.0, 1.0);
    // the ball tumbles: a turn of the sphere the plane is wrapped on
    float t1 = 0.037 * sceneTime + 6.2831853 * startSeed.x, t2 = 0.75 + 0.55 * sin(0.029 * sceneTime + 6.2831853 * startSeed.y);
    vec2  al = cos(0.5 * t2) * vec2(cos(t1), sin(t1)), be = sin(0.5 * t2) * vec2(cos(0.43 * t1 + 2.0), sin(0.43 * t1 + 2.0));
    vec2  p = screenP() * 1.75;
    vec2  down = cxMul(vec2(-be.x, be.y), p) + vec2(al.x, -al.y);
    vec2  z = cxDiv(cxMul(al, p) + be, down);
    float steep = 1.0 / max(dot(down, down), 1e-9);
    vec2  slope = vec2(0.0), w = vec2(1.0, 0.0);
    for (int k = 0; k < 3; ++k) {
        float f = float(k), an = 2.0943951 * f + 0.55 * sin(run * (0.7 + 0.19 * f) + 1.7 * f) + 0.21 * run;
        w = cxMul(w, factorAt(z, wide * (0.8 + 0.35 * sin(run * (0.9 - 0.17 * f) + 2.3 * f + 6.2831853 * startSeed.z)) * vec2(cos(an), sin(an)), slope));
    }
    steep *= length(w) * length(slope);
    vec2  z2 = w;
    slope = vec2(0.0);
    vec2  far1 = (0.3 + 0.35 * clamp(wideP, 0.0, 1.0)) * (0.85 + 0.3 * sin(0.61 * run + 1.0)) * vec2(cos(0.33 * run + 1.0), sin(0.33 * run + 1.0));
    w = cxMul(factorAt(z2, far1, slope), factorAt(z2, -far1, slope));
    float turn = 0.06 * sceneTime + 0.12 * audioPhase;
    w = cxMul(w, vec2(cos(turn), sin(turn)));
    steep *= length(w) * length(slope);
    float rad = clamp(length(w), 1e-5, 1e5);
    float unit = steep / rad * 1.75 / resolution.y;           // one pixel in the coordinate log(w)
    // the blossom: layers in log |w|, each with a scalloped edge, half a petal further round than the one before
    float ln = abs(log(rad)), an = atan(w.y, w.x);
    float many = 5.0 + floor(3.99 * clamp(petalsP, 0.0, 1.0)), thick = 0.52 + 0.22 * clamp(layersP, 0.0, 1.0);
    float cut = 0.42 + 0.1 * clamp(audioBassSlow, 0.0, 1.0);
    float grown = 1.1 * run;
    float x = ln / thick + grown, k = floor(x), edge = 0.0, layer = 0.0, below = 0.0;
    // the topmost layer whose edge lies outside this place: the ones nearer the heart lie on top
    for (int i = 2; i >= -1; --i) {
        float n = float(int(k) + i);
        float s = cos(0.5 * many * an + 1.5707963 * mod(n, 2.0));
        float reach = cut * (1.0 - pow(abs(s), 0.75));        // the edge lies further in between two petals
        float d = (x - n - reach) * thick;                    // above zero: on this layer
        if (d > 0.0) { layer = n; edge = d; break; }
        below = -d;                                           // the edge of the layer above, seen from below
    }
    float half1 = many * an / 6.2831853 + 0.5 * mod(layer, 2.0) + (mod(layer, 2.0) < 0.5 ? 0.5 : 0.0);
    float leaf = floor(half1), fy = half1 - leaf - 0.5;
    leaf = mod(leaf, many);
    float kin = hash11(mod(layer, 64.0) + 0.7);
    float calm = smoothstep(0.45, 0.1, unit);
    float fh = famHue();
    vec2  q = vec2(fy * 6.2831853 / many, edge);
    vec3  photo = petalOf(vec2(kin, fract(kin * 57.1)), 0.42 * vec2(abs(q.x), q.y), 0.42 * unit,
                          0.42 * rot2(6.0 * kin) * p + 0.02 * vec2(sceneTime, -0.7 * sceneTime));
    float side = mod(layer, 3.0);
    vec3  tint = side < 0.5 ? famCol(fh, 0.3) : side < 1.5 ? famLight(fract(fh + 0.44), 0.5, 0.35) : famCol(fract(fh + 0.12), 0.9) * 0.6;
    vec3  col = mix(photo, tint * (0.2 + 1.2 * luma(photo)), 0.55);
    float curl = 0.4 + 0.5 * clamp(audioSwell, 0.0, 1.0);
    // a petal: light at its tip, darker toward the heart where the next layer lies on it, a rib along its middle
    col *= mix(1.0, 0.45 + 0.75 * exp(-edge / 0.35) + curl * exp(-edge / 0.07), calm);
    col *= mix(1.0, 0.45 + 0.55 * smoothstep(0.0, 0.2, below), calm);
    col *= 1.0 - 0.28 * calm * exp(-abs(fy) / 0.035) * smoothstep(0.0, 0.12, edge);
    col *= mix(1.0, 0.35 + 0.65 * smoothstep(0.0, 0.8 * unit + 0.02, edge), calm);
    col *= 0.55 + 0.45 * smoothstep(0.0, 0.12, ln);           // the seam where the blossoms meet their mirror pictures
    finish(col);
}
