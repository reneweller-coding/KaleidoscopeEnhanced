//@doc
 * @brief KNIT AND RAVEL: knitting as large as a hand.  Loops are pulled through loops, thick twisted yarn, correctly over
 * and under: the legs of every loop lie before the heads of the row below, its feet behind them.  Long needles sweep
 * slowly across the plane; behind a needle new fabric of another colour grows, loop by loop along the row, and in front
 * of it the old fabric ravels, its loops slipping up and out one after the other.  Both edges are one number, the row
 * minus the needle's place, so a loop is born, lives and goes without ever starting over.
 *
 * Audio Reactivity (structure, not only light):
 *   audioAdvance  -> the needles' way (integrated)
 *   audioSwell    -> how plump the yarn is
 *   audioMidSlow  -> how tightly the yarn is twisted
 *
 * Knobs: sizeP (the loops' size), skewP (how steeply the needles lie), bandP (how many rows between two needles), hueP.
//@params sizeP skewP bandP
//@audio audioSwell audioMidSlow
//@body
uniform vec3 startSeed;                                       ///< Three random numbers of this appearance.
const vec3  LAMP = vec3(-0.46, 0.60, 0.655);                   ///< The direction to the lamp.
const float PI = 3.14159265;
const float HIGH = 5.0;                                        ///< Half a loop's height; a loop is 2 pi wide.
const float ROW = 4.7;                                         ///< From row to row.
const float NONE = 0.15;                                       ///< So many rows are open in front of a needle.
const int   PARTS = 11;                                        ///< Straight pieces per half loop.
float gWay;                                                    ///< The needles' way, in rows.
float gSkew;                                                   ///< How many rows a needle climbs per loop.
float gBand;                                                   ///< Rows from needle to needle.

/**  A row's life at a place.
 *
 * @param j     The row. (in)
 * @param x     Along the row. (in)
 * @param born  0..1: how far its loops have been pulled up. (out)
 * @param gone  0..1: how much of them has not slipped out yet. (out)
 *
 * @return
 *   The number of the fabric it belongs to.
 **/
float lifeOf(float j, float x, out float born, out float gone)
{
    float a = (j - gWay - gSkew * x / (2.0 * PI)) / gBand, n = floor(a), at = (a - n) * gBand;
    born = clamp((gBand - at) / 1.3, 0.0, 1.0);
    gone = clamp((at - NONE) / 1.3, 0.0, 1.0);
    born = born * born * (3.0 - 2.0 * born);
    gone = gone * gone * (3.0 - 2.0 * gone);
    return n;
}

void main()
{
    vec2  p = screenP();
    float wide = 0.215 + 0.075 * clamp(sizeP, 0.0, 1.0);       // a loop's width on the screen
    float unit = 2.0 * PI / wide;
    gBand = 5.0 + floor(2.99 * clamp(bandP, 0.0, 1.0));
    gSkew = 0.22 + 0.30 * clamp(skewP, 0.0, 1.0);
    gWay = 0.42 * sceneTime + 0.50 * audioAdvance + 30.0 * startSeed.x;
    float thick = 0.93 + 0.17 * clamp(audioSwell, 0.0, 1.0);
    float slant = 0.24;
    vec2  x = (rot2(slant) * p + vec2(0.021, 0.034) * sceneTime + 5.0 * startSeed.yz) * unit;
    float c = floor(x.x / (2.0 * PI) + 0.5), side = x.x - 2.0 * PI * c < 0.0 ? -1.0 : 1.0;
    vec2  q = vec2(abs(x.x - 2.0 * PI * c), x.y);
    float r0 = floor(x.y / ROW + 0.5);
    float top = -1e3, bestT = 0.0, bestN = 0.0, bestR = 1.0, bestZ = -1.0;
    vec2  bestD = vec2(0.0);
    vec3  dist = vec3(1e3), high = vec3(-1e3);
    for (int i = 0; i < 3; ++i) {
        float j = r0 + float(i - 1), dMin = 1e3, zMin = -1.0;
        vec2  before = vec2(0.0);
        float rBefore = 0.0;
        for (int k = 0; k <= PARTS; ++k) {
            float t = PI * float(k) / float(PARTS), born, gone;
            float ax = t + 1.16 * sin(2.0 * t);
            float n = lifeOf(j, 2.0 * PI * c + side * ax, born, gone);
            float lowY = j * ROW - HIGH + 2.0 * HIGH * (1.0 - gone), highY = j * ROW + HIGH - 2.0 * HIGH * (1.0 - born);
            vec2  at = vec2(ax, mix(lowY, highY, 0.5 + 0.5 * cos(t)));
            float rad = thick * smoothstep(0.0, 0.30, min(born, gone));
            if (k > 0 && rad + rBefore > 0.0) {
                vec2  s = at - before, w = q - before;
                float f = clamp(dot(w, s) / max(dot(s, s), 1e-4), 0.0, 1.0), rr = mix(rBefore, rad, f);
                vec2  off = w - f * s;
                float d = length(off), tt = t - PI / float(PARTS) * (1.0 - f), z = -0.95 * cos(2.0 * tt);
                if (d - rr < dMin) { dMin = d - rr; zMin = z; }
                if (d < rr) {
                    float up = z + sqrt(rr * rr - d * d);
                    if (up > top) { top = up; bestT = tt; bestN = n; bestR = rr; bestD = off; bestZ = z; }
                }
            }
            before = at;
            rBefore = rad;
        }
        dist[i] = dMin;
        high[i] = zMin;
    }
    float fh = famHue(), px = unit / resolution.y;
    float lod = clamp(log2(1024.0 * 0.62 / resolution.y) + 0.4, 0.5, 5.0);
    // the needle that carries the newest heads
    float rowHere = gWay + gSkew * x.x / (2.0 * PI);
    float lineY = (x.y - HIGH + 1.9) / ROW - rowHere + 1.55;
    lineY -= gBand * floor(lineY / gBand + 0.5);
    float steep = gSkew * ROW / (2.0 * PI);
    float dN = lineY * ROW / sqrt(1.0 + steep * steep), rN = 0.92;
    vec3  col;
    vec3  photo = richOf(0.5 * p + vec2(0.017, -0.013) * sceneTime, lod + 1.0);
    photo /= 1.0 + 0.3 * luma(photo);
    col = famCol(fract(fh + 0.5), 0.5) * (0.06 + 0.24 * luma(photo));
    float upN = abs(dN) < rN ? 0.05 + sqrt(rN * rN - dN * dN) : -1e3;
    vec3  n = vec3(0.0, 0.0, 1.0);
    float z = -2.2, cover = 0.0;
    vec3  half1 = normalize(LAMP + vec3(0.0, 0.0, 1.0));
    if (top > upN && top > -1e2) {
        // the yarn: round, twisted of three plies, its fabric's picture on it
        vec2  nd = bestD / max(bestR, 1e-3);
        n = vec3(side * nd.x, nd.y, sqrt(max(1.0 - dot(nd, nd), 0.0)));
        vec2  way = normalize(vec2(1.0 + 2.32 * cos(2.0 * bestT), -HIGH * sin(bestT)));
        float across = dot(nd, vec2(-way.y, way.x)), at = 4.2 * bestT;
        float ply = sin((1.15 + 0.35 * clamp(audioMidSlow, 0.0, 1.0)) * at + 2.6 * asin(clamp(across, -1.0, 1.0)) + 1.0);
        float kind = bestN - 3.0 * floor(bestN / 3.0), who = hash11(bestN * 0.61 + 2.3);
        photo = richOf(vec2(hash21(vec2(who, 19.0)), hash21(vec2(who, 47.0))) + 0.50 * x / unit, lod + 1.2);
        photo /= 1.0 + 0.3 * luma(photo);
        vec3  tint = kind < 0.5 ? famCol(fh, 0.5) : kind < 1.5 ? mix(famCol(fract(fh + 0.46), 0.5), vec3(1.0, 0.92, 0.78), 0.15) : famLight(fract(fh + 0.07), 0.5, 0.68);
        col = mix(photo, tint * (0.24 + 1.15 * luma(photo)), 0.66) * (kind < 0.5 ? 0.9 : 1.0);
        col *= 1.0 + 0.17 * ply;
        n = normalize(n + vec3(side * -way.y, way.x, 0.0) * 0.16 * ply);
        z = bestZ;
        cover = smoothstep(0.0, 2.5 * px, bestR - length(bestD));
        col *= 0.42 + 0.58 * smoothstep(-1.1, 0.7, z);
        for (int i = 0; i < 3; ++i)                             // whatever lies higher throws its shadow
            if (high[i] > z + 0.5) col *= 0.42 + 0.58 * smoothstep(0.0, 0.85, dist[i]);
        if (z < 0.0) col *= 0.45 + 0.55 * smoothstep(rN, rN + 0.7, abs(dN));
        col *= 0.24 + 0.98 * max(dot(n, LAMP), 0.0);
        col += tint * 0.10 * pow(max(dot(n, half1), 0.0), 16.0);
        col *= 0.55 + 0.45 * cover;
    } else if (upN > -1e2) {
        // the needle
        vec2  nn = normalize(vec2(-steep, 1.0));
        float s = dN / rN;
        n = vec3(nn * s, sqrt(max(1.0 - s * s, 0.0)));
        col = famLight(fract(fh + 0.03), 0.5, 0.75) * (0.18 + 0.72 * max(dot(n, LAMP), 0.0));
        col += vec3(1.0, 0.97, 0.9) * 0.55 * pow(max(dot(n, half1), 0.0), 40.0);
        for (int i = 0; i < 3; ++i)
            if (high[i] > 0.4) col *= 0.45 + 0.55 * smoothstep(0.0, 0.8, dist[i]);
    } else {
        col *= 0.35 + 0.65 * smoothstep(0.0, 1.3, min(min(dist.x, dist.y), min(dist.z, abs(dN) - rN)));
    }
    finish(col * 1.22);
}
