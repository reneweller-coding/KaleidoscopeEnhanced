// ---- two worlds in one picture: the app's last pass of the 2D chain lab (make_chainpass.py) ----
// The app runs the chain once per world (EffectShader::runChainPasses()): the coordinate where the world's chain ends,
// and for a world of pieces the distance to the nearest joint, the light on the piece and which photo it shows.
uniform sampler2D texPiece;    // the shown world's pieces: joint distance, light, share of the other photo
uniform sampler2D texChainB;   // the coming world's chain coordinate
uniform sampler2D texPieceB;   // the coming world's pieces
uniform vec4 worldA;           // the shown world: 1 with pieces, its photo (0 the first, 1 the second), 1 a tunnel, how far it is the whole photo again
uniform vec4 worldB;           // the coming world, the same
uniform sampler2D texPrevA;    // the shown world's coordinate one frame ago, on a quarter of the grid
uniform sampler2D texPrevB;    // the coming world's coordinate one frame ago
uniform vec2 prevW;            // one over the seconds between the two frames, per world (0: no frame before this one)
uniform vec4 actW;             // the mask between them: its kind 0..10, its seed, how far the new world has come 0..1, the width of its edge
uniform vec4 mouthW;           // the tunnel's mouth (mask 10): where its far end stands (xy), its sides (0 round), its turn there

// The coordinate where a world's chain ends at this pixel: bilinear on a coarser grid (the nearest one across a seam),
// the pixel's own on the frame's grid, its first sub-sample's on the doubled grid.
vec2 acChain(sampler2D t)
{
    vec2 fp = gl_FragCoord.xy - chainOff;
    if (chainScale <= 0.0 || (chainScale >= 0.999 && chainScale < 1.5)) return texelFetch(t, ivec2(fp), 0).xy;
    vec2 q = fp * chainScale - 0.5;
    ivec2 i0 = ivec2(floor(q)), mx = textureSize(t, 0) - 1;
    vec2 f = q - vec2(i0);
    vec2 a = texelFetch(t, clamp(i0, ivec2(0), mx), 0).xy;
    vec2 b = texelFetch(t, clamp(i0 + ivec2(1, 0), ivec2(0), mx), 0).xy;
    vec2 c = texelFetch(t, clamp(i0 + ivec2(0, 1), ivec2(0), mx), 0).xy;
    vec2 d = texelFetch(t, clamp(i0 + ivec2(1, 1), ivec2(0), mx), 0).xy;
    float gap = max(max(length(a - b), length(a - c)), max(length(b - d), length(c - d)));
    if (gap > 0.08) return f.y < 0.5 ? (f.x < 0.5 ? a : b) : (f.x < 0.5 ? c : d);
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
// The texel of a world's textures at this pixel, o texels away.
vec4 acTexel(sampler2D t, ivec2 o)
{
    float s = chainScale > 0.0 ? chainScale : 1.0;
    return texelFetch(t, clamp(ivec2((gl_FragCoord.xy - chainOff) * s) + o, ivec2(0), textureSize(t, 0) - 1), 0);
}
// The shorter of two steps.
vec2 acShort(vec2 a, vec2 b) { return dot(a, a) < dot(b, b) ? a : b; }
// The coordinate's change per pixel in a world of pieces: per axis the longer of the two one-sided steps, and at a
// joint (its distance in ti) the shorter one, which does not cross it.
void acSlope(sampler2D t, sampler2D ti, out vec2 dx, out vec2 dy)
{
    float s = chainScale > 0.0 ? chainScale : 1.0;
    int o = s > 1.5 ? 2 : 1;
    vec2 c = acTexel(t, ivec2(0)).xy;
    vec2 a = wrapGap(acTexel(t, ivec2(o, 0)).xy - c), b = wrapGap(c - acTexel(t, ivec2(-o, 0)).xy);
    vec2 d = wrapGap(acTexel(t, ivec2(0, o)).xy - c), e = wrapGap(c - acTexel(t, ivec2(0, -o)).xy);
    vec2 sx = acShort(a, b), sy = acShort(d, e);
    float in_piece = smoothstep(1.5, 3.0, acTexel(ti, ivec2(0)).x * resolution.y);
    dx = mix(sx, a + b - sx, in_piece) * s / float(o);
    dy = mix(sy, d + e - sy, in_piece) * s / float(o);
}
// The light on a piece: its own shade, the dark joint around it and a bevel lit from the upper left.
float acLight(sampler2D t, vec3 i)
{
    float s = chainScale > 0.0 ? chainScale : 1.0;
    vec2 g = 0.5 * s * resolution.y * vec2(acTexel(t, ivec2(1, 0)).x - acTexel(t, ivec2(-1, 0)).x,
                                           acTexel(t, ivec2(0, 1)).x - acTexel(t, ivec2(0, -1)).x);
    return i.y * pieceJoint(i.x, g);
}
// The light on a tunnel's wall: its lamps (i.w), and on pieces their own shade and dark joints, which grow narrower with the
// distance and softer where a pixel covers more of the wall.  How much it covers is read off the distance to the joint, which
// runs on through a joint while the photo's coordinate leaps there.
float acTubeLight(sampler2D t, vec4 i)
{
    float o = chainScale > 0.0 ? chainScale : 1.0;
    float x = min(abs(acTexel(t, ivec2(1, 0)).x - i.x), abs(acTexel(t, ivec2(-1, 0)).x - i.x));
    float y = min(abs(acTexel(t, ivec2(0, 1)).x - i.x), abs(acTexel(t, ivec2(0, -1)).x - i.x));
    float s = max(0.022, 2.5 * o * max(x, y));
    return i.w * i.y * mix(1.0, mix(0.12, 1.0, smoothstep(0.0, s, i.x)), clamp(0.05 / s, 0.0, 1.0));
}
// How wild a world's coordinate runs here, 0..1: near a pole it leaps over whole photos from pixel to pixel, and where the
// leap happens to be a multiple of the mirrored photo it would look like a flat, blinking patch.  Seam-proof (acShort).
float acWild(sampler2D t)
{
    float s = chainScale > 0.0 ? chainScale : 1.0;      // (steps per pixel of the picture, whatever the chain's grid)
    int o = s > 1.5 ? 2 : 1;
    vec2 c = acTexel(t, ivec2(0)).xy;
    vec2 x = acShort(acTexel(t, ivec2(o, 0)).xy - c, c - acTexel(t, ivec2(-o, 0)).xy);
    vec2 y = acShort(acTexel(t, ivec2(0, o)).xy - c, c - acTexel(t, ivec2(0, -o)).xy);
    return smoothstep(0.3, 0.8, sqrt(max(dot(x, x), dot(y, y))) * s / float(o));
}
// One photo along a world's chain, averaged over the pixel's four sub-samples on the doubled grid; second: the second photo.
// Where the coordinate runs wild (acWild) it is the photo's mean colour, read as the passes leave it there (passInput()).
vec3 acPhoto(sampler2D t, vec2 c0, float lod, bool second, float wild)
{
    ivec2 px = ivec2(gl_FragCoord.xy - chainOff);
    vec2 still = vec2(((px.x + px.y) & 1) == 0 ? 0.25 : 0.75, 0.5);
    vec3 mean = vec3(0.0);
    if (wild > 0.0) mean = second ? imgB(still, chainScale > 1.5 ? 8.0 : 9.0) : imgLod(still, chainScale > 1.5 ? 8.0 : 9.0);
    if (chainScale <= 1.5) return mix(second ? imgB(c0, lod) : imgLod(c0, lod), mean, wild);
    float ls = max(lod - 1.0, 0.0);
    vec3 col = vec3(0.0);
    ivec2 b = px * 2;
    for (int i = 0; i < 4; ++i) {
        vec2 c = texelFetch(t, clamp(b + ivec2(i & 1, i >> 1), ivec2(0), textureSize(t, 0) - 1), 0).xy;
        col += 0.25 * (second ? imgB(c, ls) : imgLod(c, ls));
    }
    return mix(col, mean, wild);
}
// The mip level that keeps a magnified spot calm.  Where a world shows a few texels over a wide area, any edge of the photo
// passing there used to sweep the area within a frame or two, a flash.  tp holds the coordinate one frame ago and rate one
// over the frame's length: where an edge would cross the picture in less than a third of a second, the photo is read as
// coarse as it moves in a quarter of a second.
float acCalmLod(sampler2D tp, float rate, vec2 c0, float slope, float lod)
{
    if (rate <= 0.0) return lod;
    ivec2 mx = textureSize(tp, 0) - 1;
    vec2 q = (gl_FragCoord.xy - chainOff) / resolution * vec2(mx + 1) - 0.5, m0 = mirrorUV(c0);
    ivec2 i0 = ivec2(floor(q));
    float d = 9.0;                        // the smallest step of the four around: a seam that passes is no motion
    for (int k = 0; k < 4; ++k) d = min(d, distance(m0, mirrorUV(texelFetch(tp, clamp(i0 + ivec2(k & 1, k >> 1), ivec2(0), mx), 0).xy)));
    float v = max(d - 3.0 * slope, 0.0) * rate;        // photos per second (less what the coarse grid itself adds)
    float sweep = v / max(slope * resolution.y, 1e-6);  // picture heights per second
    return max(lod, mix(lod, min(log2(max(v * 256.0, 1.0)), 7.0), smoothstep(1.2, 3.5, sweep)));
}
// What one world shows at this pixel: wi what it is (worldA), c0 the end of its chain, dx and dy its change per pixel;
// pd its photo's depth and lit the light on its pieces.
vec3 acWorld(sampler2D tc, sampler2D ti, sampler2D tp, float rate, vec4 wi, vec2 p, vec2 c0, vec2 dx, vec2 dy, float bias, out float pd, out float lit)
{
    float b = wi.y, lod = clamp(log2(max(max(length(dx), length(dy)) * 1024.0, 1.0)) + bias, 0.0, 9.0);
    float wild = acWild(tc);
    lod = acCalmLod(tp, rate, c0, max(length(dx), length(dy)), lod);
    lit = 1.0;
    if (wi.x > 0.5 || wi.z > 0.5) {
        vec4 i = acTexel(ti, ivec2(0));
        lit = mix(wi.z > 0.5 ? acTubeLight(ti, i) : acLight(ti, i.xyz), 1.0, wi.w);
        b = mix(b, 1.0 - b, i.z * (1.0 - wi.w));
    }
    vec3 col = vec3(0.0);
    pd = 0.0;
    if (b < 1.0) {
        col = acPhoto(tc, c0, lod, false, wild);
        pd = photoDepthLod(c0, lod);
        if (depthLook > 0.5 && wi.x < 1.5) col = depthLookCol(int(depthLook + 0.5), int(depthVar + 0.5), p, c0, col, lod, pd);
    }
    if (b > 0.0) {                      // the second photo has no depth of its own here: it lies far
        col = mix(col, acPhoto(tc, c0, lod, true, wild), b);
        pd *= 1.0 - b;
    }
    if (wi.z > 0.5) pd = 1.0;           // a tunnel's wall is near: by its photo's depth the light shafts would fill every joint
    return col;
}
// The mask's own number 0..1 (salt s): fixed while the mask is on.
float acK(float s) { return fract(sin(s * 12.9898 + actW.y * 78.233) * 43758.5453); }
// When the place p comes under the new world, 0 first .. 1 last, by the kind of the mask; every kind is continuous.
float acField(int k, vec2 p)
{
    float T = 0.1 * sceneTime, asp = resolution.x / resolution.y, an = 6.2831853 * acK(1.0) + (k == 9 ? 0.25 * T : 0.0);
    vec2 dir = vec2(cos(an), sin(an)), nor = vec2(-dir.y, dir.x), at = (vec2(acK(5.0), acK(6.0)) - 0.5) * vec2(0.8 * asp, 0.7);
    float wide = 0.5 * (abs(dir.x) * asp + abs(dir.y));       // from the middle to the picture's edge along dir
    float cloud = 0.68 * valueNoise2(p * mix(1.8, 3.6, acK(2.0)) + 40.0 * acK(3.0) + vec2(0.2, 0.13) * T)
                  + 0.32 * valueNoise2(p * 7.0 + 40.0 * acK(4.0) - 0.15 * T);
    cloud = smoothstep(0.12, 0.88, cloud);
    if (k == 1) return clamp(length(p - at) / length(abs(at) + 0.5 * vec2(asp, 1.0)), 0.0, 1.0);          // a growing disc
    if (k == 2) return clamp(0.5 + 0.5 * (dot(p, dir) + 0.06 * sin(9.0 * dot(p, nor) + 2.0 * T)) / (wide + 0.06), 0.0, 1.0);   // a waving front
    if (k == 3)                                               // slats, each opening from its middle
        return 0.72 * abs(fract(0.5 * floor(mix(5.0, 12.0, acK(7.0))) * dot(p, dir) / wide + acK(8.0)) * 2.0 - 1.0)
               + 0.28 * clamp(0.5 + 0.5 * dot(p, nor) / (0.5 * (abs(nor.x) * asp + abs(nor.y))), 0.0, 1.0);
    vec2 u = 0.5 + 0.92 * p * vec2(1.0 / asp, 1.0);
    if (k == 4) return clamp(0.7 * (1.0 - smoothstep(0.08, 0.7, luma(imgLod(u, 5.0)))) + 0.3 * cloud, 0.0, 1.0);   // the photo's bright parts first
    if (k == 5) {                                             // by the photo's depth, near or far first
        float have = interpolation * photoDepthAmt.x + (1.0 - interpolation) * photoDepthAmt.y;
        float d = photoDepthLod(u, 3.0);
        return mix(cloud, clamp(0.8 * (acK(9.0) < 0.5 ? d : 1.0 - d) + 0.2 * cloud, 0.0, 1.0), clamp(have, 0.0, 1.0));
    }
    if (k == 6) {                                             // the arms of a spiral
        vec2 q = p - 0.6 * at;
        float r = length(q), arms = floor(mix(1.0, 4.99, acK(7.0))), turn = acK(8.0) < 0.5 ? 1.0 : -1.0;
        float s = abs(fract(arms * atan(q.y, q.x) / 6.2831853 + turn * (2.2 * log(r + 0.12) - 0.04 * T)) * 2.0 - 1.0);
        return clamp(0.8 * s + 0.2 * r / asp, 0.0, 1.0);
    }
    if (k == 7 || k == 8) {                                   // drops or squares growing from many places, one after another
        float n = mix(2.0, 4.5, acK(7.0)), best = 9.0;
        vec2 q = rot2(k == 8 ? 0.7854 * floor(2.0 * acK(8.0)) : 0.0) * p * n + 40.0 * acK(9.0), c0 = floor(q);
        for (int j = -1; j <= 1; ++j) for (int i = -1; i <= 1; ++i) {
            vec2 c = c0 + vec2(i, j), h = hash22(c * 1.31 + 60.0 * acK(10.0)), o = abs(q - c - 0.5 - 0.5 * (h - 0.5));
            best = min(best, 0.6 * h.x + (k == 8 ? max(o.x, o.y) : length(o)));
        }
        return clamp((best - 0.05) / 0.95, 0.0, 1.0);
    }
    if (k == 10) {                                            // the mouth of a tunnel, coming nearer at an even pace
        vec2 q = p - mouthW.xy;
        float r = length(q);
        if (mouthW.z > 2.5) {
            float seg = 6.2831853 / mouthW.z, a = atan(q.y, q.x) + 1.5707963 + mouthW.w;
            r *= cos(a - seg * floor(a / seg + 0.5));
        }
        return clamp(log(max(r, 1e-3) / 0.012) / log((0.5 * length(vec2(asp, 1.0)) + length(mouthW.xy)) / 0.012), 0.0, 1.0);
    }
    if (k == 9) return clamp(abs(dot(p, dir) + 0.3 * at.x) / (wide + 0.3 * abs(at.x)), 0.0, 1.0);          // a band, slowly turning
    return cloud;                                             // drifting clouds
}
// What the lab shows at p: the shown world, and the coming one where the mask has opened.
vec3 worldCol(vec2 p, float bias, out vec2 grad, out float pd, out float lit)
{
    vec2 cA = acChain(texChain), dxA = wrapGap(dFdx(cA)), dyA = wrapGap(dFdy(cA));
    if (worldA.x > 0.5) acSlope(texChain, texPiece, dxA, dyA);
    gChainM = mirrorUV(cA); gChainDx = dxA; gChainDy = dyA;
    float w = 0.0, shade = 1.0;
    vec3 col = vec3(0.0);
    pd = 0.0; lit = 1.0;
    if (actW.z > 0.0) {
        vec2 cB = acChain(texChainB), dxB = wrapGap(dFdx(cB)), dyB = wrapGap(dFdy(cB));
        if (worldB.x > 0.5) acSlope(texChainB, texPieceB, dxB, dyB);
        float e = max(actW.w, 1e-3), d = actW.z * (1.0 + e) - acField(int(actW.x + 0.5), p);
        w = smoothstep(0.0, e, d);
        // a narrow edge lies over the old world and throws a soft shadow on it
        shade = 1.0 - 0.5 * smoothstep(-0.06, 0.0, d) * (1.0 - w) * smoothstep(0.0, 0.12, actW.z) * (1.0 - smoothstep(0.04, 0.12, e));
        gMirror = mirrorW.y;
        if (w > 0.0) col = acWorld(texChainB, texPieceB, texPrevB, prevW.y, worldB, p, cB, dxB, dyB, bias, pd, lit);
    }
    if (w < 1.0) {
        float pdA, litA;
        gMirror = mirrorW.x;
        vec3 a = acWorld(texChain, texPiece, texPrevA, prevW.x, worldA, p, cA, dxA, dyA, bias, pdA, litA);
        col = mix(a, col, w); pd = mix(pdA, pd, w); lit = mix(litA * shade, lit, w);
    }
    float l = luma(col);
    grad = vec2(dFdx(l), dFdy(l)) * 1.5;
    return col;
}
