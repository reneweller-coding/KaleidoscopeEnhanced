// ---- sections of a tunnel: the app's last pass of the tunnel lab (make_chainpass.py) ----
// The app bakes the chain once per section (EffectShader::runChainPasses()): the shown one, and while an act changes the
// coming one, which begins actW.z ahead of the camera and comes towards it.  Every section has a tube of its own.
uniform sampler2D texPiece;    // the shown section's pieces: joint distance, light, share of the other photo
uniform sampler2D texChainB;   // the coming section's chain coordinate
uniform sampler2D texPieceB;   // the coming section's pieces
uniform vec4 worldA;           // the shown section: 1 with pieces, its photo (0 the first, 1 the second), unused, the light at the far end
uniform vec4 worldB;           // the coming section, the same
uniform vec4 tubeA;            // the shown section's tube: its sides (0 round), how round its corners are, its turn per unit of the way, the depth of its ribs
uniform vec4 tubeB;            // the coming section's tube
uniform vec4 actW;             // where the coming section begins: the kind of its edge 0..3, a seed, how far ahead of the camera, 1 while there are two sections
float gSec = 0.0;              // the section wallUV() found last: 0 the shown one, 1 the coming one
float gSeam = 9.0;             // where the pieces close the ring: how far the place wallUV() found last is from that joint
vec2 gAlt = vec2(0.5);         // the same place at the other end of the ring, for pieces without joints
float gAltK = 0.0;             // ... and its share
const float RingLap = 0.08;    // the pieces are baked a little more than once round: so much further at either end (P_MAIN)

// How far q lies inside the coming section (negative: in the shown one); its edge is straight, waved, toothed or torn.
float tubeEdge(vec3 q)
{
    if (actW.w < 0.5) return -99.0;
    float e = q.z - gT - actW.z;
    if (abs(e) > 1.0 || actW.x < 0.5) return e;
    vec2 d = normalize(q.xy - axisXY(q.z) + 1e-5);
    float a = atan(d.y, d.x) + actW.y;
    if (actW.x < 1.5) return e + 0.22 * sin(3.0 * a);
    if (actW.x < 2.5) return e + 0.5 * (abs(fract(7.0 * a / 6.2831853) - 0.5) - 0.25);
    return e + 0.55 * (valueNoise2(d * 2.6 + actW.y) - 0.5);
}
// The angle round the tube s at d, the first side below.
float tubeAngle(vec4 s, vec2 d, float z) { return atan(d.y, d.x) + 1.5707963 + s.z * z; }
// How far d is from the wall of tube s: a round one, or one with sides and corners.
float tubeSection(vec4 s, vec2 d, float z)
{
    float r = length(d), R = 1.0 - s.w * (0.5 + 0.5 * cos(2.1 * z));
    if (s.x < 2.5) return R - r;
    float seg = 6.2831853 / s.x, a = tubeAngle(s, d, z);
    a -= seg * floor(a / seg + 0.5);
    return R - mix(r * cos(a), r, s.y);
}
// How far q is from the wall without its relief.  Near the edge of the coming section the two tubes pass into each other,
// and a low rib stands there.
float tubeR(vec3 q)
{
    vec2 d = q.xy - axisXY(q.z);
    float e = tubeEdge(q);
    if (e < -0.9) return tubeSection(tubeA, d, q.z);
    if (e > 0.9) return tubeSection(tubeB, d, q.z);
    float x = e / 0.14;
    return 0.75 * (mix(tubeSection(tubeA, d, q.z), tubeSection(tubeB, d, q.z), smoothstep(-0.9, 0.9, e)) - 0.07 * exp(-x * x));
}
// The way out of the tube at q.
vec3 tubeN(vec3 q)
{
    vec2 e = vec2(0.02, 0.0);
    return normalize(vec3(tubeR(q + e.xyy) - tubeR(q - e.xyy), tubeR(q + e.yxy) - tubeR(q - e.yxy), 1e-4));
}
// The world of the section wallUV() found last.
vec4 wallWorld() { return gSec > 0.5 ? worldB : worldA; }
// Wall units per unit of the way.
float wallScale() { return wallWorld().x > 0.5 ? 0.16 : 0.32; }
// The pieces at w of the section wallUV() found last, as they are baked.
vec3 pieceAt(vec2 w) { return gSec > 0.5 ? textureLod(texPieceB, w, 0.0).xyz : textureLod(texPiece, w, 0.0).xyz; }
// The place on the pieces x turns round (0..1) at the height y.  They run once round and overlap at the floor: there the
// piece lies on top that reaches further, so the ring closes in a joint like any other; pictures without joints fade.
vec2 ringUV(float x, float y, float z)
{
    const float S = 1.0 / (1.0 + 2.0 * RingLap);
    float lo = x < 0.5 ? x : x - 1.0;
    if (abs(lo) >= RingLap) return vec2((x + RingLap) * S, y);
    vec2 a = vec2((lo + RingLap) * S, y), b = vec2((lo + 1.0 + RingLap) * S, y);
    float da = pieceAt(a).x, db = pieceAt(b).x;
    float s = min(da, 0.12) - min(db, 0.12) + 0.36 * (0.5 * lo / RingLap + 0.15 * sin(1.9 * z + 4.0 * sin(0.37 * z)));
    if (min(da, db) > 1.0) { gAlt = s > 0.0 ? b : a; gAltK = 0.5 - 0.5 * smoothstep(0.0, 0.12, abs(s)); }
    else gSeam = 0.5 * abs(s);
    return s > 0.0 ? a : b;
}
// The place on the wall at q, even along the sides of a tube with corners.  A chain lies on it as two mirrored halves, pieces
// once round (ringUV()).
vec2 wallUV(vec3 q)
{
    gSec = tubeEdge(q) > 0.0 ? 1.0 : 0.0;
    vec4 s = gSec > 0.5 ? tubeB : tubeA;
    float a = tubeAngle(s, q.xy - axisXY(q.z), q.z);
    if (s.x > 2.5) {
        float seg = 6.2831853 / s.x, k = seg * floor(a / seg + 0.5), b = a - k;
        a = k + mix(0.5 * seg * tan(b) / tan(0.5 * seg), b, s.y);
    }
    gSeam = 9.0;
    gAltK = 0.0;
    if (wallWorld().x > 0.5) return ringUV(fract(a / 6.2831853), 1.0 - abs(mod(q.z * 0.16, 2.0) - 1.0), q.z);
    return mirrorUV(vec2(a / 3.14159265, q.z * 0.32));
}
// The chain at w on the wall: baked over its square, read mirrored beyond it.
vec2 chain(vec2 w) { return gSec > 0.5 ? textureLod(texChainB, w, 0.0).xy : textureLod(texChain, w, 0.0).xy; }
// The pieces at w on the wall: joint distance, light, share of the other photo.
vec3 wallPiece(vec2 w)
{
    vec3 i = pieceAt(w);
    if (gAltK > 0.0) i.y = mix(i.y, pieceAt(gAlt).y, gAltK);
    i.x = min(max(i.x, 0.0), gSeam);
    return i;
}
// One photo of the wall: at w, where the chain ends at c.
vec3 wallOne(vec2 w, vec2 c, float lod)
{
    vec4 wd = wallWorld();
    float b = wd.y;
    if (wd.x > 0.5) b = mix(b, 1.0 - b, pieceAt(w).z);
    if (b <= 0.0) return imgLod(c, lod);
    if (b >= 1.0) return imgB(c, lod);
    return mix(imgLod(c, lod), imgB(c, lod), b);
}
// The photo on the wall.
vec3 wallPhoto(vec2 w, vec2 c, float lod)
{
    vec3 o = wallOne(w, c, lod);
    return gAltK > 0.0 ? mix(o, wallOne(gAlt, chain(gAlt), lod), gAltK) : o;
}
// The height of the relief: the photo's brightness; pieces stand out of the wall, each as high as it is bright, and end in
// their joints.
float wallRelief(vec2 w, vec2 c, float lod)
{
    float h = luma(wallPhoto(w, c, lod));
    if (wallWorld().x < 0.5) return h;
    return 0.55 * smoothstep(0.0, 0.06, wallPiece(w).x) * (0.35 + 0.65 * h);
}
// How far the relief rises at q: it lies flat where two sections meet.
float wallRise(vec3 q) { return smoothstep(0.0, 0.25, abs(tubeEdge(q))); }
// The light on the wall: the pieces' own shade and their dark joints, softer where a pixel covers more of the wall (fp, wall
// units); the edge of the coming section is a joint as well.
float wallLight(vec3 q, vec2 w, float fp)
{
    float l = 1.0;
    if (wallWorld().x > 0.5) {
        vec3 i = wallPiece(w);
        float s = max(0.022, 3.0 * fp);
        l = i.y * mix(1.0, mix(0.12, 1.0, smoothstep(0.0, s, i.x)), clamp(0.05 / s, 0.0, 1.0));
    }
    return l * mix(0.2, 1.0, smoothstep(0.0, 0.05 + 0.01 * length(q.z - gT), abs(tubeEdge(q))));
}
// The light at the far end of the tunnel.
float farLight() { return actW.w < 0.5 ? worldA.w : mix(worldB.w, worldA.w, smoothstep(12.0, 28.0, actW.z)); }
