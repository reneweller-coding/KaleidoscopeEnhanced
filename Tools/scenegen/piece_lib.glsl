// ---- pieces: the photo cut into parts, every part under a matrix of its own (stage P of the 2D chain lab) ----
// No class of this stage mirrors anything.  Each takes a place on the screen (y -0.5 .. 0.5) and returns the photo
// coordinate shown there; gPcD is the distance to the nearest joint (in screen heights), gPcS the light on the piece and
// gPcB how far the piece shows the second photo instead of the first.
uniform vec4 pieceW;   // the world's cut (seed), the view of the pieces shown (seed), the next view (seed), the change to it 0..1
uniform vec4 pieceBeat[16];   // what the music does to the parts of each sixteenth of the bar: the low, the middle, the high hit that falls there (it arrives
                              // with the hit and lets go after it), and in calm music how loud the layer of the sound is that these parts belong to
float gPcD = 9.0, gPcS = 1.0, gPcB = 0.0;
// The pieces' own clock (follows the chain's time gT, integrated).
float pcT() { return 9.0 * gT; }
// Width of the picture in heights.
float pcAsp() { return resolution.x / resolution.y; }
// A number 0..1 of part c, salt s, that never changes while the world stands (the cut).
float pcK(vec2 c, float s) { return hash21(c * 1.37 + s * 7.31 + pieceW.x * 3.17); }
// Two such numbers.
vec2 pcK2(vec2 c, float s) { return hash22(c * 1.13 + s * 5.17 + pieceW.x * 2.71); }
// How far part c has come on its way to the next view: the parts change one after another, each on its own smooth fade.
float pcGo(vec2 c) { return pieceW.w <= 0.0 ? 0.0 : smoothstep(0.0, 1.0, clamp(pieceW.w * 1.7 - 0.7 * hash21(c * 2.11 + 5.5), 0.0, 1.0)); }
// A number 0..1 of part c, salt s, that glides to another one when the pieces take their next view.
float pcH(vec2 c, float s) { return mix(hash21(c * 1.37 + s * 7.31 + pieceW.y * 3.17), hash21(c * 1.37 + s * 7.31 + pieceW.z * 3.17), pcGo(c)); }
// Two such numbers.
vec2 pcH2(vec2 c, float s) { return mix(hash22(c * 1.13 + s * 5.17 + pieceW.y * 2.71), hash22(c * 1.13 + s * 5.17 + pieceW.z * 2.71), pcGo(c)); }
// What the music does to part id: every part has a place of its own in the bar, for as long as the world stands, so the pattern of
// the drums wanders through the parts instead of moving them all at once.
vec4 pcBeat(vec2 id) { return pieceBeat[int(15.99 * pcK(id, 61.0))]; }
// Its turn: the middle hit tilts the part one way or the other.
float pcTilt(vec2 id, vec4 b) { return 0.11 * b.y * (pcK(id, 62.0) < 0.5 ? -1.0 : 1.0); }
// Its closeness: the low hit and the layer bring the picture in the part nearer.
float pcNear(vec4 b) { return 1.0 - 0.08 * b.x - 0.06 * b.w; }
// Its light: the high hit and the layer.
float pcLit(vec4 b) { return 1.0 + 0.28 * b.z + 0.26 * b.w; }
// How far the picture is taken apart, 0.3 (nearly whole) .. 1: a slow breath, so a broken photo finds together again.
float pcBr() { return 0.65 - 0.35 * cos(0.05 * pcT() + 2.0 + 6.2832 * pcK(vec2(9.0, 4.0), 90.0)); }
// Which photo part id shows: in every second world some of the parts take the second one (gPcB).
void pcPhoto(vec2 id)
{
    float w = pcK(vec2(5.0, 8.0), 92.0), s = w < 0.45 ? 0.0 : w < 0.8 ? 0.34 : 0.5;
    if (s <= 0.0) return;
    float a = hash21(id * 1.37 + 340.0 + pieceW.y * 3.17) < s ? 1.0 : 0.0, b = hash21(id * 1.37 + 340.0 + pieceW.z * 3.17) < s ? 1.0 : 0.0;
    gPcB = mix(a, b, pcGo(id));
}
// The whole photo on the whole screen.
vec2 pcWhole(vec2 p) { return 0.5 + p * vec2(1.0 / pcAsp(), 1.0) * 0.92; }
// A window of its own somewhere in the photo for part id: s the place inside the part, r the part's radius.
vec2 pcCrop(vec2 id, vec2 s, float r)
{
    pcPhoto(id);
    vec2 a = vec2(1.0 / pcAsp(), 1.0);
    float z = mix(0.45, 1.2, pcH(id, 35.0)), T = pcT();
    vec2 e = min(r * z * a, vec2(0.5));
    vec4 b = pcBeat(id);
    gPcS *= pcLit(b);
    vec2 at = 0.06 + 0.88 * pcH2(id, 36.0) + 0.05 * vec2(sin(0.09 * T + 6.2832 * pcK(id, 38.0)), cos(0.08 * T + 6.2832 * pcK(id, 39.0)));
    return mix(e, 1.0 - e, at) + rot2(2.4 * (pcH(id, 37.0) - 0.5) + 0.10 * sin(0.11 * T + 6.2832 * pcK(id, 31.0)) + pcTilt(id, b)) * s * z * pcNear(b) * a;
}
// The photo seen through part id: either a window of its own (pcCrop), or the part's share of the one photo, moved and
// turned about the part's own middle -- the world's cut decides which.
vec2 pcView(vec2 id, vec2 p, vec2 s, float r)
{
    gPcS *= 0.80 + 0.36 * pcH(id, 45.0);
    if (pcK(vec2(7.0, 3.0), 91.0) < 0.6) return pcCrop(id, s, r);
    pcPhoto(id);
    float br = pcBr();
    vec4 b = pcBeat(id);
    gPcS *= pcLit(b);
    float an = br * (2.2 * (pcH(id, 33.0) - 0.5) + 0.12 * sin(0.11 * pcT() + 6.2832 * pcK(id, 31.0))) + pcTilt(id, b);
    vec2 q = p - s + br * 0.34 * (pcH2(id, 32.0) - 0.5) + rot2(an) * s * mix(1.0, mix(0.6, 1.15, pcH(id, 34.0)), br) * pcNear(b);
    return pcWhole(q * 0.94);
}
// A whole picture under a matrix of its own: view id of the full screen, slightly turned, a close or a wide look.
vec2 pcSheet(vec2 id, vec2 p)
{
    pcPhoto(id);
    float z = mix(0.42, 0.84, pcH(id, 41.0)), T = pcT();
    vec4 b = pcBeat(id);
    gPcS *= pcLit(b);
    vec2 at = mix(vec2(0.5 * z + 0.04), vec2(0.96 - 0.5 * z), pcH2(id, 42.0));
    return at + rot2(0.7 * (pcH(id, 43.0) - 0.5) + 0.05 * sin(0.07 * T + 6.2832 * pcK(id, 44.0))) * p * z * pcNear(b) * vec2(1.0 / pcAsp(), 1.0);
}
// The nearest centre of a hexagonal lattice (distance 1 between centres): the centre (xy) and the place in the cell (zw).
vec4 pcHex(vec2 q)
{
    vec2 r = vec2(1.0, 1.7320508), h = 0.5 * r, a = mod(q, r) - h, b = mod(q - h, r) - h;
    vec2 g = dot(a, a) < dot(b, b) ? a : b;
    return vec4(q - g, g);
}
// An axis cut at uneven places: the part's number, its middle and the distance to the nearer cut; m > 0: the numbers
// repeat after m parts (a circle).
vec3 pcCut(float x, float salt, float m)
{
    float k = floor(x), w = m > 0.0 ? m : 65536.0;
    if (x < k + 0.6 * (pcK(vec2(mod(k, w), salt), 8.0) - 0.5)) k -= 1.0;
    float hi = k + 1.0 + 0.6 * (pcK(vec2(mod(k + 1.0, w), salt), 8.0) - 0.5);
    if (x > hi) { k += 1.0; hi = k + 1.0 + 0.6 * (pcK(vec2(mod(k + 1.0, w), salt), 8.0) - 0.5); }
    float lo = k + 0.6 * (pcK(vec2(mod(k, w), salt), 8.0) - 0.5);
    return vec3(mod(k, w), 0.5 * (lo + hi), min(x - lo, hi - x));
}
// The smaller of two components.
float pcMin(vec2 e) { return min(e.x, e.y); }

// -- cut: the picture taken apart --
// Collage: uneven scraps lying side by side, slowly shouldering each other.
vec2 pcCollage(vec2 p, float v)
{
    float n = mix(1.9, 5.0, v), T = pcT(), d1 = 9.0, d2 = 9.0;
    vec2 q = p * n, ip = floor(q), id = vec2(0.0), cc = vec2(0.0);
    for (int j = -1; j <= 1; ++j) for (int i = -1; i <= 1; ++i) {
        vec2 c = ip + vec2(i, j), o = c + 0.5 + 0.36 * sin(6.2832 * pcK2(c, 1.0) + 0.13 * T * (0.6 + pcK(c, 2.0)));
        float d = length(q - o);
        if (d < d1) { d2 = d1; d1 = d; id = c; cc = o; } else d2 = min(d2, d);
    }
    gPcD = 0.5 * (d2 - d1) / n;
    return pcView(id, p, (q - cc) / n, 0.8 / n);
}
// Strips: the photo cut into slanting strips, straight or wavy, each sliding along its neighbour.
vec2 pcStrips(vec2 p, float v)
{
    float an = 3.1416 * pcK(vec2(1.0), 1.0), n = mix(4.0, 14.0, v), T = pcT(), br = pcBr();
    vec2 q = rot2(-an) * p;
    if (pcK(vec2(2.0), 1.0) > 0.5) q.x += 0.06 * sin(5.0 * q.y + 0.05 * T);
    float k = floor(q.x * n), f = q.x * n - k;
    gPcD = min(f, 1.0 - f) / n;
    float sh = 0.6 * br * (pcH(vec2(k, 1.0), 2.0) - 0.5) + 0.12 * sin(T * (0.06 + 0.06 * pcK(vec2(k, 2.0), 1.0)) + 6.2832 * pcK(vec2(k, 3.0), 1.0));
    float z = mix(1.0, mix(0.7, 1.15, pcH(vec2(k, 4.0), 1.0)), br);
    vec4 b = pcBeat(vec2(k, 6.0));
    gPcS *= pcLit(b);
    z *= pcNear(b);
    sh += 0.4 * pcTilt(vec2(k, 6.0), b);
    vec2 l = vec2((k + 0.5 + (f - 0.5) * z) / n + 0.3 * br * (pcH(vec2(k, 5.0), 1.0) - 0.5), q.y * z + sh);
    return pcWhole(rot2(an) * l * 0.86);
}
// Patchwork: squares cut into smaller squares, some once, some three times.
vec2 pcPatch(vec2 p, float v)
{
    float b = mix(1.0, 2.2, v), s = 1.0;
    vec2 q = p * b + vec2(0.012 * pcT(), 0.5 + 0.1 * sin(0.03 * pcT())), c = floor(q);
    for (int i = 0; i < 3; ++i) { if (pcK(c + float(i) * 17.0, 9.0) < 0.42) break; s *= 2.0; c = floor(q * s) / s; }
    vec2 f = (q - c) * s;
    gPcD = pcMin(min(f, 1.0 - f)) / (s * b);
    return pcView(c + 0.31 * s, p, (f - 0.5) / (s * b), 0.72 / (s * b));
}
// Courses of bricks, every course sliding at its own pace.
vec2 pcBricks(vec2 p, float v)
{
    float h = 1.0 / mix(3.5, 9.0, v), L = h * mix(1.5, 2.6, pcK(vec2(1.0), 3.0)), T = pcT();
    float row = floor(p.y / h), x = p.x / L + 0.5 * mod(row, 2.0) + 0.045 * T * (pcK(vec2(row, 1.0), 3.0) - 0.5);
    vec2 f = vec2(fract(x), fract(p.y / h));
    gPcD = pcMin(min(f, 1.0 - f) * vec2(L, h));
    return pcView(vec2(floor(x), row), p, (f - 0.5) * vec2(L, h), 0.5 * length(vec2(L, h)));
}
// Hexagons, or round wheels turning in a photo that stands still.
vec2 pcWheels(vec2 p, float v)
{
    float n = mix(2.0, 6.0, v), T = pcT();
    vec4 h = pcHex(p * n + 0.013 * T * vec2(0.6, 1.0));
    vec2 id = floor(h.xy * vec2(2.0, 1.1547) + 0.5), s = h.zw / n;
    if (pcK(vec2(3.0), 5.0) < 0.5) {
        float r = length(h.zw);
        gPcD = abs(0.455 - r) / n;
        if (r > 0.455) { gPcS = 0.72; return pcWhole(p); }
        vec4 b = pcBeat(id);
        gPcS *= pcLit(b);
        return pcWhole(p - s + rot2(0.22 * T * (pcK(id, 6.0) - 0.5) + 5.0 * pcBr() * (pcH(id, 7.0) - 0.5) + pcTilt(id, b)) * s * pcNear(b));
    }
    gPcD = (0.5 - max(abs(h.z), dot(abs(h.zw), vec2(0.5, 0.8660254)))) / n;
    return pcView(id, p, s, 0.58 / n);
}
// Triangles.
vec2 pcTriangles(vec2 p, float v)
{
    float n = mix(1.7, 5.0, v);
    vec2 q = p * n + 0.02 * pcT() * vec2(1.0, 0.3), u = vec2(q.x - 0.5773503 * q.y, 1.1547005 * q.y), c = floor(u), f = u - c;
    bool lo = f.x + f.y < 1.0;
    vec3 b = lo ? vec3(f, 1.0 - f.x - f.y) : vec3(1.0 - f, f.x + f.y - 1.0);
    gPcD = 0.866 * min(b.x, min(b.y, b.z)) / n;
    vec2 g = f - (lo ? vec2(0.3333333) : vec2(0.6666667));
    return pcView(c + (lo ? 0.0 : 0.37), p, vec2(g.x + 0.5 * g.y, 0.8660254 * g.y) / n, 0.58 / n);
}
// Rings: the picture cut into rings like the dial of a safe, each turned; now and then they all line up.
vec2 pcRings(vec2 p, float v)
{
    float w = 0.9 / mix(5.0, 14.0, v), T = pcT(), br = pcBr();
    vec2 c = 0.22 * vec2(sin(0.021 * T + 6.2832 * pcK(vec2(1.0), 4.0)), 0.7 * cos(0.017 * T)), q = p - c;
    float r = length(q) / w, k = floor(r), f = r - k;
    gPcD = min(f, 1.0 - f) * w;
    vec4 b = pcBeat(vec2(k, 6.0));
    gPcS *= pcLit(b);
    float an = 2.4 * br * (pcH(vec2(k, 1.0), 5.0) - 0.5) + 0.16 * sin(0.09 * T + 2.4 * k) + pcTilt(vec2(k, 6.0), b) + 0.05 * b.x;
    return pcWhole((c + rot2(an) * q) * 0.78);
}
// Broken glass: shards around the place of the blow, pushed outward and tilted.
vec2 pcShards(vec2 p, float v)
{
    float ns = floor(mix(7.0, 16.0, v)), br = pcBr();
    vec2 c0 = vec2(0.5, 0.3) * (pcK2(vec2(1.0), 6.0) - 0.5), q = p - c0;
    float r = max(length(q), 1e-4);
    vec3 a = pcCut(atan(q.y, q.x) * ns / 6.2831853, 1.0, ns), b = pcCut(1.5 * log2(1.0 + r / 0.16), 2.0 + a.x, 0.0);
    float am = a.y * 6.2831853 / ns, rm = 0.16 * (exp2(b.y / 1.5) - 1.0);
    vec2 cm = rm * vec2(cos(am), sin(am)), id = vec2(a.x, b.x), s = q - cm;
    gPcD = min(a.z * 6.2831853 / ns * r, b.z * (r + 0.16) * 0.6931 / 1.5);
    vec2 o = br * (0.10 + 0.14 * pcH(id, 1.0)) * cm / max(rm, 0.05) * 0.8;
    vec4 hit = pcBeat(id);
    gPcS = (0.86 + 0.28 * pcH(id, 2.0)) * pcLit(hit);
    o += 0.035 * hit.x * cm / max(rm, 0.05);
    return pcWhole((c0 + cm - o + rot2(pcTilt(id, hit) + br * 1.3 * (pcH(id, 3.0) - 0.5) + 0.05 * sin(0.1 * pcT() + 9.0 * pcK(id, 4.0))) * s * mix(1.0, 0.75, br)) * 0.96);
}
// Basketwork: bands of the photo passing over and under each other.
vec2 pcWeave(vec2 p, float v)
{
    float n = mix(2.6, 7.0, v), T = pcT(), w = 0.42;
    vec2 q = rot2(1.5708 * pcK(vec2(1.0), 7.0) + 0.06 * sin(0.03 * T)) * p * n, c = floor(q), f = q - c - 0.5;
    bool over = mod(c.x + c.y, 2.0) < 1.0, inv = abs(f.x) < w, inh = abs(f.y) < w, up = inv && (over || !inh);
    if (!inv && !inh) { gPcD = 0.0; gPcS = 0.1; return pcWhole(p); }
    float across = up ? f.x : f.y, along = up ? f.y : f.x;
    gPcD = (w - abs(across)) / n;
    gPcS = up == over ? 0.86 + 0.26 * cos(3.1416 * along) : 0.42 + 0.95 * abs(along);
    vec2 id = up ? vec2(c.x, 1.0) : vec2(c.y, 40.0);
    float sl = 0.22 * sin(0.05 * T * (0.5 + pcK(id, 1.0)) + 6.2832 * pcK(id, 2.0)) + 0.5 * (pcH(id, 5.0) - 0.5);
    vec2 g = up ? vec2(across, q.y) / n : vec2(q.x, across) / n;
    vec2 at = 0.5 + (0.9 * pcH2(id, 3.0) - 0.45) * (up ? vec2(1.0, 0.0) : vec2(0.0, 1.0));
    return at + (g + (up ? vec2(0.0, sl) : vec2(sl, 0.0))) * vec2(1.0 / pcAsp(), 1.0) * 0.8;
}
// Bubbles: round windows of every size over the photo, each another turn and another closeness.
vec2 pcBubbles(vec2 p, float v)
{
    float T = pcT(), n = mix(1.1, 2.0, v);
    gPcS = 0.6;
    float dn = 9.0;
    for (int l = 0; l < 3; ++l) {
        vec2 q = p * n + 0.05 * vec2(sin(0.05 * T + float(l)), cos(0.043 * T + 2.0 * float(l))), ip = floor(q);
        for (int j = -1; j <= 1; ++j) for (int i = -1; i <= 1; ++i) {
            vec2 c = ip + vec2(i, j), id = c + float(l) * 31.0;
            float R = mix(0.20, 0.46, pcK(id, 1.0));
            vec2 o = c + 0.5 + (0.48 - R) * sin(6.2832 * pcK2(id, 2.0) + 0.16 * T * (0.5 + pcK2(id, 3.0))), s = q - o;
            float d = length(s);
            if (d < R) {
                gPcD = min(dn, (R - d) / n); gPcS = 1.12 - 0.34 * d * d / (R * R);
                return pcCrop(id, s / n * (0.8 + 0.35 * d * d / (R * R)), R / n);
            }
            dn = min(dn, (d - R) / n);
        }
        n *= 1.9;
    }
    gPcD = dn;
    return pcWhole(p);
}
// Sliding puzzle: whole rows, then whole columns move by whole tiles, four times, and back again.
vec2 pcSlide(vec2 p, float v)
{
    float n = floor(mix(3.0, 7.99, v)), u = 4.0 * abs(2.0 * fract(0.011 * pcT() + pcK(vec2(1.0), 9.0)) - 1.0);
    vec2 q = p * n, e = q;
    bool first = true;
    for (int j = 3; j >= 0; --j) {
        float g = smoothstep(0.0, 1.0, u - float(j));
        if (g <= 0.0) continue;
        bool row = (j & 1) == 0;
        float sh = floor(pcK(vec2(floor(row ? q.y : q.x), float(j)), 4.0) * 5.0) - 2.0;
        if (row) q.x -= g * sh; else q.y -= g * sh;
        if (first) e = q;
        first = false;
    }
    e = fract(e);
    gPcD = pcMin(min(e, 1.0 - e)) / n;
    return pcWhole(q / n * 0.94);
}
// Paper cut: sheets of paper on top of each other, cut along the heights of a landscape, every sheet another view.
vec2 pcPaper(vec2 p, float v)
{
    float n = mix(5.0, 11.0, v), T = pcT();
    vec3 h;
    for (int i = 0; i < 3; ++i) {
        vec2 q = p + (i == 1 ? vec2(0.004, 0.0) : i == 2 ? vec2(0.0, 0.004) : vec2(0.0)) + 40.0 * pcK2(vec2(1.0), 1.0);
        float w = valueNoise2(q * 1.7 + vec2(0.014 * T, 0.0)) + 0.4 * valueNoise2(q * 4.1 - vec2(0.0, 0.011 * T));
        if (i == 0) h.x = w; else if (i == 1) h.y = w; else h.z = w;
    }
    float g = max(length(h.yz - h.x) / 0.004 * n, 0.6), l = h.x * n, k = floor(l), f = l - k;
    gPcD = min(f, 1.0 - f) / g;
    gPcS = mix(0.45, 1.0, smoothstep(0.0, 0.05, (1.0 - f) / g)) * (0.8 + 0.3 * k / n);   // the sheet above throws its shadow
    return pcSheet(vec2(k, 3.0), p);
}
// Corners: an L of four small Ls, each again of four -- every step a quarter turn.
vec2 pcCorners(vec2 p, float v)
{
    float sc = 1.0, z = 0.94 / pcAsp() * 2.0;
    vec2 q = vec2(1.0, 0.5) + p * z * 0.98 * vec2(1.0, min(1.0, 1.0 / z)), id = vec2(1.0);
    int lv = 2 + int(v * 2.99);
    for (int i = 0; i < lv; ++i) {
        vec2 c = q - 0.5;
        float w = 0.0;
        if (c.x > 0.0 && c.y > 0.0 && c.x < 1.0 && c.y < 1.0 && !(q.x > 1.0 && q.y > 1.0)) { q = c * 2.0; w = 1.0; }
        else if (q.x < 1.0 && q.y < 1.0) q *= 2.0;
        else if (q.x >= 1.0) { q = vec2(q.x - 1.0, q.y) * 2.0; q = vec2(q.y, 2.0 - q.x); w = 2.0; }
        else { q = vec2(q.x, q.y - 1.0) * 2.0; q = vec2(2.0 - q.y, q.x); w = 3.0; }
        sc *= 2.0;
        id = id * 4.0 + w;
    }
    float d = min(pcMin(q), pcMin(2.0 - q));
    d = min(d, length(max(1.0 - q, 0.0)));
    gPcD = d / (sc * z);
    return pcView(mod(id, 977.0), p, (q - 0.9) / (sc * z), 1.2 / (sc * z));
}
// Sunflower: the seeds of a flower head, every seed a window; new ones are born in the middle and drift outward.
vec2 pcSunflower(vec2 p, float v)
{
    float cs = mix(0.10, 0.045, v), t = 0.10 * pcT(), tb = floor(t), fr = t - tb;
    vec2 q = p - vec2(0.45, 0.2) * (pcK2(vec2(1.0), 2.0) - 0.5);
    float n = max(dot(q, q) / (cs * cs) - fr, 0.2), th = atan(q.y, q.x) + 2.3999632 * tb;
    float k = max(2.0, floor(log(4.0 * n * 3.14159265 * 2.236068) / 0.9624237));     // the pair of Fibonacci spirals seen at this radius
    float f0 = floor(exp(0.4812118 * k) / 2.236068 + 0.5), f1 = floor(exp(0.4812118 * (k + 1.0)) / 2.236068 + 0.5);
    float a0 = 6.2831853 * (f0 * 0.38196601 - floor(f0 * 0.38196601 + 0.5)), a1 = 6.2831853 * (f1 * 0.38196601 - floor(f1 * 0.38196601 + 0.5));
    th -= 6.2831853 * floor(th / 6.2831853);
    float de = a0 * f1 - a1 * f0;
    vec2 u = floor(vec2(f1 * th - a1 * n, -f0 * th + a0 * n) / de), cc = vec2(0.0);
    float d1 = 9.0, d2 = 9.0, id = 0.0;
    for (int j = -1; j <= 2; ++j) for (int i = -1; i <= 2; ++i) {
        float m = floor((u.x + float(i)) * f0 + (u.y + float(j)) * f1 + 0.5);
        if (m < 0.0) continue;
        float an = 2.3999632 * (m - tb), r = cs * sqrt(m + fr);
        vec2 o = r * vec2(cos(an), sin(an));
        // a newborn seed starts behind the others and takes its place without a jump
        float d = length(q - o) + 1.15 * cs * (1.0 - smoothstep(0.0, 1.0, m + fr));
        if (d < d1) { d2 = d1; d1 = d; id = m - tb; cc = o; } else if (d > d1 + 1e-5) d2 = min(d2, d);
    }
    gPcD = 0.5 * (d2 - d1);
    gPcS = 1.08 - 0.3 * smoothstep(0.0, 1.0, d1 / cs);
    return pcView(vec2(id, 5.0), p, q - cc, cs);
}
// Jigsaw puzzle.
vec2 pcJigsaw(vec2 p, float v)
{
    float n = mix(2.6, 6.5, v), T = pcT();
    vec2 q = p * n + 0.5, c = floor(q), f = q - c - 0.5, id = c;
    float d = 9.0;
    for (int e = 0; e < 4; ++e) {
        vec2 ax = e < 2 ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
        float sd = (e & 1) == 0 ? -0.5 : 0.5, side = sd > 0.0 ? 1.0 : 0.0;
        vec2 ed = (c + ax * side) * 2.0 + ax;
        float o = pcK(ed, 3.0) < 0.5 ? -1.0 : 1.0;                                          // the knob points along +ax or -ax
        vec2 m = ax * (sd + 0.085 * o) + ax.yx * 0.16 * (pcK(ed, 4.0) - 0.5);
        float l = length(f - m) - 0.13;
        if (sd * o < 0.0) {                                                                 // the neighbour's knob reaches in here
            if (l < 0.0) { id = c + ax * (sd > 0.0 ? 1.0 : -1.0); d = -l; break; }
            d = min(d, min(l, 0.5 - sign(sd) * dot(f, ax)));
        } else if (l > 0.0) d = min(d, 0.5 - sign(sd) * dot(f, ax));                        // its own knob: no joint across the neck
    }
    gPcD = d / n;
    vec2 s = (q - id - 0.5) / n;
    return pcView(id, p, s, 0.8 / n);
}
// Rectangles of every size, their borders slowly moving.
vec2 pcMondrian(vec2 p, float v)
{
    float a = pcAsp(), T = pcT(), id = 1.0;
    vec2 lo = vec2(-0.5 * a, -0.5), hi = -lo, sz = vec2(a, 1.0);
    int lv = 4 + int(v * 3.99);
    for (int i = 0; i < lv; ++i) {
        float h = pcK(vec2(id, 1.0), 9.0), t = mix(0.3, 0.7, pcK(vec2(id, 2.0), 9.0));
        if (i > 2 && h < 0.18) break;
        bool ver = sz.x > 1.25 * sz.y || (sz.y < 1.25 * sz.x && h > 0.55);
        float tm = t + 0.13 * sin(0.08 * T * (0.6 + h) + 6.2832 * pcK(vec2(id, 3.0), 9.0));
        float x = ver ? mix(lo.x, hi.x, tm) : mix(lo.y, hi.y, tm);
        bool up = (ver ? p.x : p.y) > x;
        if (ver) { if (up) lo.x = x; else hi.x = x; sz.x *= up ? 1.0 - t : t; }
        else { if (up) lo.y = x; else hi.y = x; sz.y *= up ? 1.0 - t : t; }
        id = 2.0 * id + (up ? 1.0 : 0.0);
    }
    gPcD = pcMin(min(p - lo, hi - p));
    return pcView(vec2(id, 6.0), p, p - 0.5 * (lo + hi), 0.5 * length(hi - lo));
}
// Turning lamellae: a billboard of square prisms, each turning to its next picture a moment after its neighbour.
vec2 pcLamellae(vec2 p, float v)
{
    float n = mix(3.5, 11.0, v), T = pcT();
    bool fl = pcK(vec2(1.0), 2.0) < 0.4;
    vec2 q = fl ? p.yx : p;
    float x = q.x * n, k = floor(x), t = 0.055 * T - 0.07 * k + 40.0, j = floor(t), ph = 1.5707963 * smoothstep(0.35, 1.0, t - j);
    float c = cos(ph), s = sin(ph), w = c + s, y = (x - k) * w, u;
    bool nx = y > c;
    u = nx ? (y - c) / max(s, 1e-3) : y / max(c, 1e-3);
    gPcD = min(min(x - k, k + 1.0 - x), max(abs(y - c), (1.0 - s) * 0.2)) / n;
    gPcS = mix(0.35, 1.0, nx ? s : c);
    q.x = (k + u) / n;
    return pcSheet(vec2(nx ? float(int(j) + 1) : j, 7.0), fl ? q.yx : q);
}
// Shingles: rows of round scales lying over each other like on a roof or a fish.
vec2 pcShingles(vec2 p, float v)
{
    float n = mix(2.4, 6.5, v), R = 0.57;
    vec2 q = rot2(0.5 * (pcK(vec2(1.0), 3.0) - 0.5)) * p * n + vec2(0.0, 0.03 * pcT()), c = vec2(0.0);
    float r0 = floor(q.y / 0.5) - 1.0;
    for (int j = 0; j < 4; ++j) {
        float r = r0 + float(j), o = 0.5 * mod(r, 2.0);
        c = vec2(floor(q.x - o + 0.5) + o, 0.5 * r);
        if (length(q - c) < R) break;
    }
    vec2 s = q - c;
    gPcD = max(R - length(s), 0.0) / n;
    gPcS = mix(1.12, 0.5, smoothstep(-0.35, 0.5, s.y / R));
    return pcView(c * 2.0, p, s / n, R / n);
}

// -- space: matrices with depth --
// The photo as a dim background behind things in space.
vec2 pcBack(vec2 p, float sh) { gPcS = sh; return pcWhole(p * 0.9); }
// Sheets floating in space, each turned its own way.
vec2 pcSheets(vec2 p, float v)
{
    vec3 rd = vec3(p, 0.9);
    float T = pcT(), tb = 1e9, ds = 9.0;
    int n = 6 + int(v * 7.99);
    vec2 uv = pcBack(p, 0.32);
    for (int k = 0; k < n; ++k) {
        float fk = float(k), z = 0.8 + 1.9 * fk / float(n);
        vec2 id = vec2(fk, 1.0);
        vec3 c = vec3((pcK2(id, 1.0) - 0.5) * vec2(1.9, 1.05) * z + 0.09 * vec2(sin(0.08 * T + fk), cos(0.07 * T + 2.0 * fk)), z);
        float ay = 1.7 * (pcK(id, 2.0) - 0.5) + 0.4 * sin(0.07 * T + 1.3 * fk), ax = 1.1 * (pcK(id, 3.0) - 0.5) + 0.3 * sin(0.06 * T + fk);
        vec3 ex = vec3(cos(ay), 0.0, sin(ay)), ey = vec3(-sin(ax) * sin(ay), cos(ax), sin(ax) * cos(ay)), nn = cross(ex, ey);
        float dn = dot(rd, nn), t = dot(c, nn) / (abs(dn) < 1e-4 ? 1e-4 : dn);
        if (t <= 0.0 || t >= tb) continue;
        vec3 h = rd * t - c;
        vec2 l = vec2(dot(h, ex), dot(h, ey)), e = vec2(0.34, 0.24) - abs(l);
        if (pcMin(e) <= 0.0) continue;
        tb = t;
        ds = pcMin(e) * 0.9 / t * abs(nn.z);
        gPcS = 0.42 + 0.72 * abs(nn.z) - 0.15 * fk / float(n);
        uv = pcCrop(id, l, 0.42);
    }
    gPcD = ds;
    return uv;
}
// Folding screen: panels to and fro in perspective, the picture running over the folds.
vec2 pcScreen(vec2 p, float v)
{
    float n = mix(2.2, 6.0, v), T = pcT(), s = p.x * n + 0.03 * T, k = floor(s), f = s - k;
    float am = 0.34 + 0.16 * sin(0.09 * T), z0 = 1.0 + am * (1.0 - 2.0 * mod(k, 2.0)) * (0.6 + 0.6 * pcK(vec2(k, 1.0), 1.0));
    float z1 = 1.0 - am * (1.0 - 2.0 * mod(k, 2.0)) * (0.6 + 0.6 * pcK(vec2(float(int(k) + 1), 1.0), 1.0));
    float t = f * z0 / (f * z0 + (1.0 - f) * z1), z = 1.0 / ((1.0 - f) / z0 + f / z1);
    gPcD = min(f, 1.0 - f) / n;
    gPcS = 0.84 + 0.36 * (z0 - z1);
    if (pcK(vec2(2.0), 1.0) < 0.5) return pcCrop(vec2(k, 2.0), vec2((t - 0.5) / n, p.y * z * 0.8), 0.6);
    return pcWhole(vec2((k + t - 0.03 * T) / n, p.y * z) * 0.72);
}
// Building blocks: a wall of cubes, every side of every cube another view.
vec2 pcBlocks(vec2 p, float v)
{
    float n = mix(1.3, 3.6, v);
    vec4 h = pcHex(p * n + 0.02 * pcT() * vec2(0.3, 1.0));
    vec2 id = floor(h.xy * vec2(2.0, 1.1547) + 0.5), g = h.zw, a = vec2(0.5, 0.28867513), b = vec2(-0.5, 0.28867513), c = vec2(0.0, -0.57735027);
    float an = atan(g.y, g.x);
    int w = an > 0.5235988 && an < 2.6179939 ? 0 : (an >= 2.6179939 || an < -1.5707963 ? 1 : 2);
    vec2 e1 = w == 0 ? a : w == 1 ? b : c, e2 = w == 0 ? b : w == 1 ? c : a;
    vec2 l = vec2(g.x * e2.y - g.y * e2.x, g.y * e1.x - g.x * e1.y) / (e1.x * e2.y - e1.y * e2.x);
    gPcD = pcMin(min(l, 1.0 - l)) * 0.5 / n;
    gPcS = w == 0 ? 1.12 : w == 1 ? 0.78 : 0.5;
    return pcCrop(id + float(w) * 53.0, (l - 0.5) * 0.7 / n, 0.5 / n);
}
// A corridor hung with pictures on all four walls, walked through.
vec2 pcCorridor(vec2 p, float v)
{
    float T = pcT();
    vec3 rd = vec3(rot2(0.25 * sin(0.031 * T)) * p - 0.06 * vec2(sin(0.05 * T), cos(0.04 * T)), 0.62);
    vec2 w = vec2(0.72, 0.5), c = vec2(0.22 * sin(0.047 * T), 0.12 * cos(0.039 * T));
    vec2 tt = (sign(rd.xy) * w - c) / (abs(rd.xy) + 1e-5) * vec2(rd.x < 0.0 ? -1.0 : 1.0, rd.y < 0.0 ? -1.0 : 1.0);
    bool sw = tt.x < tt.y;
    float t = sw ? tt.x : tt.y, L = mix(0.5, 1.2, v), z = (t * rd.z + 0.10 * T) / L, k = floor(z), f = z - k;
    float la = sw ? c.y + t * rd.y : c.x + t * rd.x, hw = sw ? w.y : w.x;
    vec2 id = vec2(k, sw ? (rd.x > 0.0 ? 1.0 : 2.0) : (rd.y > 0.0 ? 3.0 : 4.0));
    gPcD = min(min(f, 1.0 - f) * L * 0.6, hw - abs(la)) * 0.62 / (t + 0.2);
    gPcS = (sw ? 1.0 : rd.y > 0.0 ? 0.66 : 0.82) * 1.15 / (1.0 + 0.22 * t * t);
    return pcCrop(id, sw ? vec2((f - 0.5) * L, la) : vec2(la, (f - 0.5) * L), 0.7);
}
// Panorama: standing inside a ring of pictures that turns slowly around the viewer.
vec2 pcPanorama(vec2 p, float v)
{
    float n = floor(mix(5.0, 11.99, v)), T = pcT(), st = 6.2831853 / n, hl = sqrt(p.x * p.x + 0.49);
    float th = atan(p.x, 0.7) + 0.045 * T, k = floor(th / st + 0.5), ph = th - k * st;
    float t = 1.0 / (cos(ph) * hl), hw = tan(0.5 * st), u = tan(ph), H = min(hw * 1.3, 0.8);
    float y = p.y * t / H + 0.5 + 0.16 * sin(0.06 * T + 2.4 * mod(k, n)), r = floor(y), f = y - r;
    gPcD = min(hw - abs(u), min(f, 1.0 - f) * H) * 0.8 / t * 0.8;
    gPcS = 0.35 + 0.7 * cos(ph) * cos(ph);
    return pcCrop(vec2(mod(k, n), r + 8.0), vec2(u, (f - 0.5) * H) * 0.6, 0.5 * length(vec2(hw, 0.5 * H)));
}
// Floor and sky: two endless planes laid with pictures, meeting at a dark horizon.
vec2 pcPlanes(vec2 p, float v)
{
    float T = pcT();
    vec2 q = rot2(0.18 * sin(0.04 * T)) * p + vec2(0.0, 0.10 * sin(0.03 * T));
    float up = q.y > 0.0 ? 1.0 : 0.0, t = 0.3 / max(abs(q.y), 0.004), n = mix(0.8, 1.7, v);
    vec2 w = vec2(q.x * t / 0.55 + 0.03 * T * (up > 0.5 ? 1.0 : -0.6), t + 0.09 * T) * n, c = floor(w), f = w - c;
    gPcD = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y) * 0.8) / n * 0.55 / t;
    gPcS = (up > 0.5 ? 0.92 : 1.08) * smoothstep(0.004, 0.12, abs(q.y));
    return pcCrop(c + up * 71.0, (f - 0.5) * 0.7 / n, 0.5 / n);
}
// Drums: lying cylinders one above the other, the photo rolled around them.
vec2 pcDrums(vec2 p, float v)
{
    float n = mix(2.6, 7.5, v), T = pcT();
    vec2 q = pcK(vec2(1.0), 4.0) < 0.35 ? p.yx : p;
    float s = q.y * n + 0.5, k = floor(s), y = 2.0 * (s - k) - 1.0, an = asin(clamp(y * 0.985, -1.0, 1.0));
    float ro = 0.24 * sin(0.07 * T * (0.6 + pcK(vec2(k, 1.0), 1.0)) + 6.2832 * pcK(vec2(k, 2.0), 1.0)) + 0.5 * pcBr() * (pcH(vec2(k, 3.0), 1.0) - 0.5);
    gPcD = 0.5 * (1.0 - abs(y)) / n;
    gPcS = 0.16 + 0.98 * cos(an) - 0.12 * y;
    vec2 r = vec2(q.x + 0.25 * pcBr() * (pcH(vec2(k, 4.0), 1.0) - 0.5), (k + 0.5 * an) / n + ro);
    return pcWhole((q.x == p.x && q.y == p.y ? r : r.yx) * 0.75);
}
// Marbles: glass balls with the photo inside, each rolling about an axis of its own.
vec2 pcMarbles(vec2 p, float v)
{
    float n = mix(1.6, 5.0, v), T = pcT();
    vec4 h = pcHex(p * n + 0.02 * T * vec2(1.0, 0.4));
    vec2 id = floor(h.xy * vec2(2.0, 1.1547) + 0.5), g = h.zw / 0.475;
    float r = length(g);
    if (r > 1.0) { gPcD = (r - 1.0) * 0.475 / n; return pcBack(p, 0.3); }
    vec3 m = vec3(g, sqrt(max(1.0 - r * r, 0.0)));
    float li = dot(m, normalize(vec3(-0.45, 0.6, 0.7)));
    float a = 6.2832 * pcH(id, 1.0) + 0.14 * T * (pcK(id, 2.0) - 0.5), b = 3.0 * (pcH(id, 3.0) - 0.5) + 0.3 * sin(0.08 * T + 6.2832 * pcK(id, 4.0));
    m.yz = rot2(b) * m.yz;
    m.xz = rot2(a) * m.xz;
    gPcD = (1.0 - r) * 0.475 / n;
    gPcS = 0.30 + 0.62 * max(li, 0.0) + 0.5 * pow(max(li, 0.0), 24.0) + 0.16 * r * r;
    pcPhoto(id);
    return 0.5 + 0.48 * m.xy / (1.0 + abs(m.z));
}
// Flap board: a wall of cards, each turning about its axis to the next picture, the turning running over the wall.
vec2 pcFlaps(vec2 p, float v)
{
    float n = mix(2.5, 7.0, v), T = pcT();
    vec2 sz = vec2(1.35, 1.0) / n, c = floor(p / sz), f = p / sz - c - 0.5;
    bool ve = pcK(vec2(1.0), 5.0) < 0.5, own = pcK(vec2(2.0), 5.0) < 0.4;
    float t = 0.045 * T + 0.30 * pcK(c, 1.0) - 0.05 * (c.x + 0.6 * c.y) + 40.0, j = floor(t), ph = 3.14159265 * smoothstep(0.55, 1.0, t - j), co = cos(ph);
    float w = max(abs(co), 1e-3);
    vec2 l = ve ? vec2(f.x / w, f.y) : vec2(f.x, f.y / w), e = 0.475 - abs(l);
    if (pcMin(e) < 0.0) { gPcD = -pcMin(e * (ve ? vec2(w, 1.0) : vec2(1.0, w)) * sz); return pcBack(p, 0.22); }
    gPcD = pcMin(e * (ve ? vec2(w, 1.0) : vec2(1.0, w)) * sz);
    gPcS = 0.35 + 0.65 * w;
    float jn = co < 0.0 ? float(int(j) + 1) : j;
    if (own) return pcCrop(c + 17.0 * jn, l * sz, 0.5 * length(sz));
    return pcSheet(vec2(jn, 9.0), (c + 0.5 + l) * sz);
}
// Cut glass: small pyramids, every facet looking at a place beside its own.
vec2 pcFacets(vec2 p, float v)
{
    float n = mix(1.8, 5.0, v), T = pcT(), am = (0.10 + 0.42 * pcBr()) / sqrt(n);
    bool six = pcK(vec2(1.0), 6.0) < 0.5;
    vec2 q = rot2(0.785 * pcK(vec2(2.0), 6.0)) * p * n + 0.02 * T, g = fract(q) - 0.5;
    if (six) g = pcHex(q).zw;
    float m = six ? 6.0 : 4.0, st = 6.2831853 / m, an = atan(g.y, g.x), k = floor(an / st + 0.5), f = an - k * st, r = length(g);
    float in_ = 0.5 - r * cos(f);
    gPcD = min(in_, r * sin(max(0.5 * st - abs(f), 0.0))) / n;
    float a = k * st + 0.12 * sin(0.05 * T);
    gPcS = 0.86 + 0.34 * cos(k * st - 2.2);
    return pcWhole((p + am * vec2(cos(a), sin(a))) * 0.84);
}
// A hand of cards, fanned out.
vec2 pcFan(vec2 p, float v)
{
    float T = pcT(), n = floor(mix(5.0, 11.99, v)), ds = 9.0;
    vec2 q = rot2(0.5 * (pcK(vec2(1.0), 7.0) - 0.5) + 0.12 * sin(0.05 * T)) * p - vec2(0.0, -0.95);
    for (int i = 0; i < 12; ++i) {
        float k = float(i);
        if (k >= n) break;
        float a = (k - 0.5 * (n - 1.0)) * (2.1 + 0.35 * sin(0.06 * T)) / n + 0.03 * sin(0.17 * T + 1.7 * k);
        vec2 l = rot2(a) * q - vec2(0.0, 1.02 + 0.05 * sin(0.09 * T + 2.3 * k)), e = vec2(0.24, 0.40) - abs(l);
        float d = pcMin(e);
        if (d > 0.0) { gPcD = min(d, ds); gPcS = mix(0.5, 1.05, smoothstep(0.0, 0.07, ds)); return pcCrop(vec2(k, 8.0), l, 0.46); }
        ds = min(ds, length(max(-e, 0.0)));
    }
    gPcD = ds;
    return pcBack(p, 0.30 * mix(0.5, 1.0, smoothstep(0.0, 0.08, ds)));
}
// Boxes tumbling in space, a picture on every side.
vec2 pcBoxes(vec2 p, float v)
{
    float T = pcT(), tb = 1e9;
    vec3 rd = vec3(p, 1.1);
    int n = v < 0.3 ? 1 : 3 + int((v - 0.3) * 8.0);
    vec2 uv = pcBack(p, 0.45);
    gPcD = 9.0;
    for (int k = 0; k < n; ++k) {
        float fk = float(k), hs = n == 1 ? 0.33 : mix(0.17, 0.30, pcK(vec2(fk, 1.0), 2.0));
        vec3 c = n == 1 ? vec3(0.12 * sin(0.05 * T), 0.05 * cos(0.04 * T), 1.35)
                        : vec3((pcK2(vec2(fk, 3.0), 2.0) - 0.5) * vec2(2.0, 1.0) + 0.1 * vec2(sin(0.06 * T + fk), cos(0.05 * T + 2.0 * fk)), 1.3 + 0.25 * fk);
        vec3 w = vec3(0.09, 0.12, 0.05) * T * (0.6 + 0.6 * pcK(vec2(fk, 4.0), 2.0)) + 6.2832 * vec3(pcK2(vec2(fk, 5.0), 2.0), pcK(vec2(fk, 6.0), 2.0));
        mat2 a = rot2(w.x), b = rot2(w.y);
        vec3 o = -c, d = rd;
        o.xz = b * o.xz; d.xz = b * d.xz; o.yz = a * o.yz; d.yz = a * d.yz;
        vec3 iv = 1.0 / (d + vec3(1e-5)), t0 = (-hs * sign(iv) - o) * iv, t1 = (hs * sign(iv) - o) * iv;
        float tn = max(t0.x, max(t0.y, t0.z)), tf = min(t1.x, min(t1.y, t1.z));
        if (tn > tf || tn <= 0.0 || tn > tb) continue;
        tb = tn;
        vec3 h = o + d * tn;
        int ax = tn == t0.x ? 0 : tn == t0.y ? 1 : 2;
        vec2 l = ax == 0 ? h.zy : ax == 1 ? h.xz : h.xy;
        float sd = ax == 0 ? sign(d.x) : ax == 1 ? sign(d.y) : sign(d.z), dn = abs(ax == 0 ? d.x : ax == 1 ? d.y : d.z) / length(d);
        gPcD = pcMin(hs - abs(l)) * 1.1 / tn * (0.3 + 0.7 * dn);
        gPcS = 0.34 + 0.76 * dn;
        uv = pcCrop(vec2(fk * 7.0 + float(ax) + 3.5 * sd, 9.0), l, hs * 1.42);
    }
    return uv;
}

// -- nested: the picture inside the picture, spirals and tilings without a mirror --
// The photo in the photo: five small copies on every copy, over and over.
vec2 pcCopies(vec2 p, float v)
{
    float T = pcT(), sc = 1.0, m = 4.0 + floor(v * 3.99), s = mix(0.33, 0.24, v);
    vec2 a = vec2(pcAsp(), 1.0), q = p * 0.98;
    gPcD = 9.0;
    for (int lv = 0; lv < 5; ++lv) {
        bool hit = false;
        for (int k = 0; k < 7; ++k) {
            float fk = float(k);
            if (fk >= m) break;
            float an = 6.2831853 * fk / m + 0.05 * T * (pcK(vec2(1.0), 1.0) < 0.5 ? 1.0 : -1.0) + 0.5 * float(lv);
            vec2 l = rot2(0.5 * sin(1.7 * fk + 0.07 * T)) * (q - 0.31 * a * vec2(cos(an), sin(an))) / s, e = 0.5 * a - abs(l);
            if (pcMin(e) > 0.0) { q = l; sc *= s; hit = true; gPcD = min(gPcD, pcMin(e) * sc); break; }
        }
        if (!hit) break;
    }
    return 0.5 + q / a * 0.98;
}
// The cat map's lattice: one shear and one squeeze that keep every cell's area while they breathe.
vec2 pcLattice(vec2 p, float v)
{
    float T = pcT(), t = 0.55 + 0.5 * sin(0.05 * T), a = 0.8 * sin(0.031 * T), n = mix(1.1, 3.4, v);
    mat2 S = rot2(a) * mat2(exp(0.55 * t), 0.0, 0.0, exp(-0.55 * t)) * rot2(0.6 - a) * mat2(1.0, 0.0, 0.7 * t, 1.0);
    vec2 u = S * p * n + 0.02 * T * vec2(1.0, 0.5), c = floor(u), f = u - c, e = min(f, 1.0 - f);
    gPcD = min(e.x / length(vec2(S[0][0], S[1][0])), e.y / length(vec2(S[0][1], S[1][1]))) / n;
    if (pcK(vec2(3.0), 2.0) < 0.5) c = mod(c, 2.0);
    return pcCrop(c, (f - 0.5) * 0.8 / n * vec2(1.3, 1.0), 0.7 / n);
}
// Spiral wall: bricks or discs on a logarithmic spiral, growing without end.
vec2 pcSpiral(vec2 p, float v)
{
    float n = floor(mix(6.0, 13.99, v)), m = pcK(vec2(1.0), 3.0) < 0.5 ? 2.0 : 3.0, T = pcT(), r = max(length(p), 1e-3);
    vec2 q = vec2(log(r), atan(p.y, p.x) + (pcK(vec2(3.0), 3.0) < 0.5 ? 0.9 : -0.7) * log(r)) * n / 6.2831853;
    q = vec2(q.x + q.y * m / n - 0.055 * T, q.y);
    q.x += 0.5 * mod(floor(q.y), 2.0) * (mod(n, 2.0) < 0.5 ? 1.0 : 0.0);
    vec2 c = floor(q), f = q - c - 0.5;
    float w = floor(c.y / n);
    c -= w * vec2(m, n);
    float px = r * 6.2831853 / n;
    if (pcK(vec2(2.0), 3.0) < 0.35) {
        gPcD = abs(0.46 - length(f)) * px;
        if (length(f) > 0.46) { gPcS = 0.35; return pcWhole(p); }
        gPcS = 1.1 - 0.7 * dot(f, f) * 2.0;
    } else gPcD = pcMin(0.5 - abs(f)) * px;
    return pcCrop(c, f * 0.42, 0.3);
}
// Frames: the picture hanging in its own middle, smaller and a little turned, and so on without end.
vec2 pcFrames(vec2 p, float v)
{
    float T = pcT(), s = mix(0.60, 0.80, pcK(vec2(1.0), 4.0)), a = 0.5 * (v - 0.35), t = 0.035 * T + 40.0, tb = floor(t), f = t - tb, sc = exp(-log(s) * f), lv = 0.0;
    vec2 A = vec2(pcAsp(), 1.0) * 0.5, q = rot2(-a * f) * p / sc;
    gPcD = abs(pcMin(A - abs(q))) * sc;          // the frame that has just left the picture
    float w = 1.0 / sc;
    for (int i = 0; i < 16; ++i) {
        vec2 l = rot2(a) * q / s, e = A - abs(l);
        float d = pcMin(e) * s / w;
        gPcD = min(gPcD, abs(d));
        if (d < 0.0) { gPcS = mix(0.62, 1.0, smoothstep(0.0, 0.05, -d)); break; }
        q = l; w /= s; lv += 1.0;
    }
    return pcSheet(vec2(lv + tb, 11.0), q);
}
// Pinwheel: curved blades around a turning middle, every blade the same picture a step further round, or its own.
vec2 pcPinwheel(vec2 p, float v)
{
    float n = floor(mix(3.0, 9.99, v)), T = pcT(), sw = 3.4 * (pcK(vec2(1.0), 5.0) - 0.5), st = 6.2831853 / n;
    vec2 q = p - 0.16 * vec2(sin(0.043 * T), cos(0.037 * T));
    float r = length(q), an = atan(q.y, q.x) + sw * r + 0.05 * T, k = floor(an / st), f = an / st - k;
    gPcD = min(f, 1.0 - f) * st * r / sqrt(1.0 + sw * sw * r * r);
    gPcS = 0.80 + 0.28 * f;
    vec2 l = rot2(k * st - 0.05 * T) * q, id = vec2(pcK(vec2(2.0), 5.0) < 0.5 ? 1.0 : mod(k, n), 12.0);
    return pcCrop(id, (l - rot2(-0.5 * st) * vec2(0.45, 0.0)) * 0.8, 0.6);
}
// Windmills: small pinwheels side by side, turning against each other.
vec2 pcMills(vec2 p, float v)
{
    float n = mix(1.5, 4.5, v), T = pcT(), m = pcK(vec2(1.0), 6.0) < 0.5 ? 4.0 : 6.0, st = 6.2831853 / m;
    vec2 q = p * n + 0.02 * T, c = floor(q), g = q - c - 0.5;
    float e = 0.5 - max(abs(g.x), abs(g.y));
    if (m > 5.0) { vec4 h = pcHex(q); c = floor(h.xy * vec2(2.0, 1.1547) + 0.5); g = h.zw; e = 0.5 - max(abs(g.x), dot(abs(g), vec2(0.5, 0.8660254))); }
    float di = mod(c.x + c.y, 2.0) < 1.0 ? 1.0 : -1.0, r = length(g), an = atan(g.y, g.x) + di * (0.07 * T + 1.6 * r * (0.4 + pcBr())), k = floor(an / st), f = an / st - k;
    gPcD = min(e, min(f, 1.0 - f) * st * r * 0.8) / n;
    gPcS = 0.78 + 0.30 * (di > 0.0 ? f : 1.0 - f);
    vec2 l = rot2(k * st - di * 0.07 * T) * g;
    return pcCrop(vec2(mod(k, 2.0), 13.0) + c * (pcK(vec2(2.0), 6.0) < 0.5 ? 0.0 : 3.0), (l - vec2(0.2, 0.15)) / n, 0.5 / n);
}
// Pythagoras' floor: large and small squares in turn.
vec2 pcPythagoras(vec2 p, float v)
{
    float n = mix(1.6, 4.6, v), b = mix(0.35, 0.7, pcK(vec2(1.0), 7.0)) + 0.08 * sin(0.06 * pcT());
    vec2 q = p * n + 0.02 * pcT(), w = vec2(q.x + b * q.y, q.y - b * q.x) / (1.0 + b * b), c = floor(w), id = c, s = vec2(0.0);
    float d = -9.0, sz = 1.0;
    for (int j = -1; j <= 1; ++j) for (int i = -1; i <= 1; ++i) {
        vec2 k = c + vec2(i, j), l = q - vec2(k.x - b * k.y, b * k.x + k.y);
        float e1 = 0.5 - max(abs(l.x - 0.5), abs(l.y - 0.5)), e2 = 0.5 * b - max(abs(l.x - 1.0 - 0.5 * b), abs(l.y - 0.5 * b));
        if (e1 > d) { d = e1; id = k; s = l - 0.5; sz = 1.0; }
        if (e2 > d) { d = e2; id = k + 0.4; s = l - vec2(1.0 + 0.5 * b, 0.5 * b); sz = b; }
    }
    gPcD = max(d, 0.0) / n;
    return pcView(id, p, s / n, 0.71 * sz / n);
}
// Two poles: bricks streaming out of one point and into another along double spirals.
vec2 pcPoles(vec2 p, float v)
{
    float n = floor(mix(7.0, 14.99, v)), m = 2.0 + floor(3.0 * pcK(vec2(1.0), 8.0)), T = pcT(), w = 0.03 * T + 6.2832 * pcK(vec2(2.0), 8.0);
    vec2 a = vec2(0.48, 0.20) * vec2(cos(w), sin(w)) * vec2(1.0, 1.4), z = p - a, y = p + a;
    vec2 lg = vec2(log(max(length(z), 1e-3) / max(length(y), 1e-3)), atan(z.y, z.x) - atan(y.y, y.x)) * n / 6.2831853;
    vec2 q = vec2(lg.x + lg.y * m / n - 0.05 * T, lg.y), c = floor(q), f = q - c - 0.5;
    c -= floor(c.y / n) * vec2(m, n);
    float px = length(z) * length(y) / max(2.0 * length(a), 1e-3) * 6.2831853 / n;
    gPcD = pcMin(0.5 - abs(f)) * px;
    return pcCrop(c, f * 0.42, 0.3);
}
// Golden section: square after square, each a quarter turn and a golden step smaller, without end.
vec2 pcGolden(vec2 p, float v)
{
    const float G = 1.6180340;
    float T = pcT(), t = 0.045 * T + 40.0, tb = floor(t), f = t - tb, sc = 0.0557281 * exp(-0.4812118 * f) * mix(1.4, 0.7, v), lv = 0.0;
    vec2 q = vec2(1.1708204, 0.2763932) + rot2(1.5707963 * f) * p * sc;
    for (int i = 0; i < 18; ++i) {
        if (q.x < 1.0) break;
        q = G * vec2(1.0 - q.y, q.x - 1.0);
        sc *= G; lv += 1.0;
    }
    gPcD = max(pcMin(min(q, 1.0 - q)), 0.0) / sc;
    return pcCrop(vec2(lv + tb, 14.0), (q - 0.5) * min(1.0 / sc, 0.9), min(0.71 / sc, 0.6));
}

// -- whole: the one photo in motion, bent but never folded --
// Their clock: quicker than the pieces', or an act would end before a slow sway had come round once.
float pcTw() { return 1.8 * pcT(); }
// Flight over the photo, tilted this way and that.
vec2 pcFlight(vec2 p, float v)
{
    float T = pcTw(), ax = mix(0.25, 0.62, v) * sin(0.075 * T + 6.2832 * pcK(vec2(1.0), 1.0)), ay = mix(0.25, 0.62, v) * cos(0.062 * T + 6.2832 * pcK(vec2(2.0), 1.0));
    float z = 1.0 / max(1.0 + ax * p.y * 0.9 + ay * p.x * 0.7, 0.25);
    gPcS = clamp(1.25 - 0.25 * z, 0.5, 1.1);
    vec2 q = rot2(0.35 * sin(0.049 * T)) * p * z;
    return 0.5 + 0.18 * vec2(sin(0.068 * T), cos(0.055 * T)) + q * vec2(1.0 / pcAsp(), 1.0) * 0.52;
}
// Brush: at every place the photo turned another way, so it runs like wet paint.
vec2 pcBrush(vec2 p, float v)
{
    float T = pcTw(), st = mix(0.010, 0.026, v), k = mix(1.6, 3.0, pcK(vec2(1.0), 2.0));
    vec2 q = p, o = 20.0 * pcK2(vec2(2.0), 2.0);
    for (int i = 0; i < 14; ++i) {
        float a = 6.2832 * (valueNoise2(q * k + o + vec2(0.0, 0.020 * T)) + 0.5 * valueNoise2(q * k * 2.3 - o - 0.015 * T));
        q += st * vec2(cos(a), sin(a));
    }
    return pcWhole(q * 0.8);
}
// Cloth: the photo on a cloth in the wind, lit from the side.
vec2 pcCloth(vec2 p, float v)
{
    float T = pcTw(), am = mix(0.5, 1.2, v), an = 6.2832 * pcK(vec2(1.0), 3.0);
    vec2 g = vec2(0.0);
    for (int i = 0; i < 5; ++i) {
        float k = 3.5 + 2.3 * float(i);
        vec2 d = vec2(cos(an + 1.1 * float(i) * float(i)), sin(an + 1.1 * float(i) * float(i)));
        g += d * cos(dot(d, p) * k + 0.8 * sin(1.7 * dot(d.yx, p)) + T * (0.16 + 0.035 * float(i)) + 2.0 * float(i)) * (1.0 - 0.13 * float(i));
    }
    g *= 0.5 * am;
    gPcS = clamp(0.98 + 0.75 * dot(g, vec2(-0.7, 0.7)) - 0.10 * dot(g, g), 0.22, 1.5);
    return pcWhole((p + 0.095 * g) * 0.80);
}
// Folded map: the photo creased into zigzag facets that open and close.
vec2 pcMap(vec2 p, float v)
{
    float n = mix(2.2, 6.0, v), T = pcTw(), am = 0.62 + 0.36 * sin(0.07 * T);
    vec2 q = rot2(0.4 * (pcK(vec2(1.0), 4.0) - 0.5)) * p, u = q * vec2(n, n * 0.8) + 0.02 * T, k = floor(u), f = u - k;
    vec2 tr = abs(mod(u, 2.0) - 1.0), sg = 1.0 - 2.0 * mod(k, 2.0);
    q += am * vec2(0.28 * (tr.y - 0.5), 0.38 * (tr.x - 0.5)) * 2.0 / n;
    gPcS = 1.0 + am * (0.40 * sg.x + 0.22 * sg.y) - 0.12 * am;
    gPcS *= mix(0.82, 1.0, smoothstep(0.0, 0.03, pcMin(min(f, 1.0 - f)) / n));
    return pcWhole(q * 0.82);
}
// Shear and squeeze: a matrix that wanders, never changing the area.
vec2 pcSqueeze(vec2 p, float v)
{
    float T = pcTw(), s = mix(0.7, 1.3, v) * (0.7 + 0.3 * sin(0.08 * T)), a = 0.035 * T + 6.2832 * pcK(vec2(1.0), 5.0);
    vec2 c = 0.25 * vec2(sin(0.043 * T), 0.7 * cos(0.051 * T)), q = rot2(a) * (p - c);
    float r = exp(-1.6 * dot(q, q));                                             // strongest in the middle, the edge stays at rest
    q = rot2(-a + 1.2 * r * sin(0.05 * T)) * (q * vec2(exp(-s * r), exp(s * r)));
    return pcWhole((c + q) * 0.78);
}
// Swaying: every height of the picture sways at its own pace, like grass or water.
vec2 pcSway(vec2 p, float v)
{
    float T = pcTw(), am = mix(0.05, 0.13, v), an = 1.5707963 * floor(2.0 * pcK(vec2(1.0), 6.0)) + 0.5 * (pcK(vec2(2.0), 6.0) - 0.5);
    vec2 q = rot2(-an) * p;
    q.x += am * (sin(4.0 * q.y + 0.11 * T) + 0.6 * sin(9.0 * q.y - 0.17 * T + 1.3) + 0.35 * sin(17.0 * q.y + 0.23 * T));
    q.y += 0.6 * am * (sin(3.0 * q.x - 0.09 * T) + 0.5 * sin(7.0 * q.x + 0.13 * T + 2.0));
    return pcWhole(rot2(an) * q * 0.76);
}
// Eddies: loose lenses and whirls wandering over the photo, each a smooth matrix of its own.
vec2 pcEddies(vec2 p, float v)
{
    float T = pcTw();
    int n = 4 + int(v * 5.99);
    vec2 q = p;
    for (int k = 0; k < n; ++k) {
        float fk = float(k);
        vec2 id = vec2(fk, 7.0), c = vec2(0.5 * pcAsp(), 0.45) * sin(6.2832 * pcK2(id, 1.0) + T * (0.03 + 0.05 * pcK2(id, 2.0))), s = q - c;
        float R = mix(0.12, 0.34, pcK(id, 3.0)), w = exp(-dot(s, s) / (R * R));
        q = c + rot2(w * 4.6 * (pcK(id, 4.0) - 0.5) * (0.8 + 0.3 * sin(0.07 * T + fk))) * s * (1.0 - w * 0.75 * (pcK(id, 5.0) - 0.25));
    }
    return pcWhole(q * 0.84);
}
// ---- the photo cut along its own outlines (group motif) ----
// Which part of the photo a place belongs to cannot be told here: the app works it out once per photo (Source/PhotoParts.h)
// and hands it over as a texture: each part's middle, its number and the distance to the nearest outline.
uniform sampler2D texParts0;   // the parts of the photo in tex0
uniform sampler2D texParts1;   // the parts of the photo in tex1
uniform vec3 partsW;           // 1 where the photo in tex0 (x) and tex1 (y) has such parts, and the first photo's share (z)
float gPtR = 0.3, gPtZ = 0.5;  // of the part pcPart() found last: its radius, its depth (1 near)
// The part of photo k (0: tex0, 1: tex1) at the place p: its middle (xy), its number (z), the distance to its outline (w).
vec4 pcPart(int k, vec2 p)
{
    if ((k == 0 ? partsW.x : partsW.y) < 0.5) {               // none known (a live picture): the cells of a honeycomb
        vec4 h = pcHex(p * 3.2 + pieceW.x);
        vec2 q = abs(h.zw);
        gPtR = 0.18; gPtZ = pcK(h.xy, 60.0);
        return vec4((h.xy - pieceW.x) / 3.2, floor(40.0 * pcK(h.xy, 61.0)), (0.5 - max(q.x, dot(q, vec2(0.5, 0.8660254)))) / 3.2);
    }
    ivec2 z = k == 0 ? textureSize(texParts0, 0) : textureSize(texParts1, 0);
    vec2 u = clamp(pcWhole(p), 1.5 / vec2(z), 1.0 - 1.5 / vec2(z));
    ivec2 i = ivec2(u * vec2(z));
    vec4 t = k == 0 ? texelFetch(texParts0, i, 0) : texelFetch(texParts1, i, 0);
    ivec2 id = ivec2(int(t.z * 255.0 + 0.5), 0);              // the bottom row holds what is true of the whole part
    vec4 m = k == 0 ? texelFetch(texParts0, id, 0) : texelFetch(texParts1, id, 0);
    gPtR = 1.25 * m.x; gPtZ = m.y;
    float d = k == 0 ? textureLod(texParts0, u, 0.0).w : textureLod(texParts1, u, 0.0).w;
    return vec4((t.xy - 0.5) * vec2(pcAsp(), 1.0) / 0.92, float(id.x), max(d * 0.25 / 0.92 - 0.001, 0.0));
}
// What part t shows at p, by the class: 0 turned about its own middle, 1 turning half round now and then, 2 moved as far as it is
// near, 3 the near and some other parts stay as they are and the rest shows another place; k how strongly.
vec2 pcMotifView(int how, vec4 t, vec2 p, float k)
{
    vec2 id = vec2(t.z, 3.0), s = p - t.xy;
    float T = pcT(), br = k * pcBr();
    gPcS = 0.86 + 0.26 * pcH(id, 45.0);
    if (how == 0) {
        float an = br * (2.4 * (pcH(id, 33.0) - 0.5) + 0.14 * sin(0.11 * T + 6.2832 * pcK(id, 31.0)));
        return pcWhole(t.xy + 0.2 * br * (pcH2(id, 32.0) - 0.5) + rot2(an) * s * mix(1.0, mix(0.62, 1.1, pcH(id, 34.0)), min(br, 1.0)));
    }
    if (how == 1) {
        float x = 0.022 * T + pcK(id, 47.0), f = fract(x);    // half a turn, then a rest, each part at its own time
        float an = 3.14159265 * (floor(x) + smoothstep(0.3, 0.7, f)) * (pcK(id, 46.0) < 0.5 ? -1.0 : 1.0);
        gPcS *= 1.0 + 0.18 * sin(an);                         // the light on it turns along
        return pcWhole(t.xy + rot2(an + 0.05 * sin(0.09 * T + 6.2832 * pcK(id, 31.0))) * s * (1.0 - 0.12 * smoothstep(0.2, 0.5, f) * smoothstep(0.8, 0.5, f)));
    }
    float z = gPtZ - 0.5;
    if (how == 2) {
        vec2 way = vec2(sin(0.10 * T + 6.2832 * pcK(vec2(1.0), 48.0)), 0.6 * cos(0.083 * T));
        gPcS = 0.72 + 0.4 * gPtZ;
        return pcWhole(t.xy + (s + 0.42 * k * z * way) * (1.0 - 0.45 * k * z * (0.6 + 0.4 * sin(0.07 * T))));
    }
    float go = smoothstep(0.42, 0.58, 0.45 * gPtZ + 0.55 * pcH(id, 49.0));
    gPcS = mix(0.78, 1.0, go);
    vec2 other = pcCrop(id + 11.0, s, gPtR);
    gPcB *= 1.0 - go;
    return mix(other, pcWhole(p), go);
}
// A class of the group motif.  While one photo fades into the next, both photos' parts are seen, each as far as its photo.
vec2 pcMotif(vec2 p, float v, int how)
{
    vec2 o = vec2(0.0);
    vec3 i = vec3(0.0);
    for (int k = 0; k < 2; ++k) {
        float w = k == 0 ? partsW.z : 1.0 - partsW.z;
        if (w <= 0.0) continue;
        vec4 t = pcPart(k, p);
        gPcB = 0.0;
        o += w * pcMotifView(how, t, p, mix(0.7, 1.25, v));
        i += w * vec3(t.w, gPcS, gPcB);
    }
    gPcD = i.x; gPcS = i.y; gPcB = i.z;
    return o;
}
// The motif's parts, each turned and moved about its own middle.
vec2 pcMotifTurn(vec2 p, float v) { return pcMotif(p, v, 0); }
// The motif's parts turning half round one after another.
vec2 pcMotifHalf(vec2 p, float v) { return pcMotif(p, v, 1); }
// The motif's parts floating in front of each other, the near ones farther out.
vec2 pcMotifDepth(vec2 p, float v) { return pcMotif(p, v, 2); }
// The near parts stay where they are; what surrounds them shows other places, or the second photo.
vec2 pcMotifStay(vec2 p, float v) { return pcMotif(p, v, 3); }
// The dark joint around a piece and the light on its bevel: d the distance to the joint and g its slope, in screen
// heights; the light comes from the upper left.
float pieceJoint(float d, vec2 g)
{
    g /= max(1.0, length(g));
    return mix(0.18, 1.0, smoothstep(0.0, max(0.006, 1.6 / resolution.y), d)) * mix(0.8, 1.0, smoothstep(0.0, 0.03, d))
           * (1.0 + 0.5 * dot(g, vec2(0.6, -0.8)) * (1.0 - smoothstep(0.004, 0.022, d)));
}
