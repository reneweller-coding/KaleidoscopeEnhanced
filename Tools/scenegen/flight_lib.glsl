// ---- a tunnel as one of the 2D chain lab's worlds (make_chainpass.py: Engine/ChainPass/Tube.frag) ----
// For every pixel the place on the tunnel's wall its view ray meets: there the world's pieces and its chain begin instead of
// on the screen (useStart, as on the bodies of the 3D labs).  Everything after it -- the chain, the masks, the second photo,
// what keeps the picture calm -- is the flat worlds' own.
layout(location = 0) out vec4 startOut;   // where the chain begins (xy), its time offset (z, none), the light on the wall (w)
layout(location = 1) out vec4 pieceOut;   // a wall without pieces: no joint (x), full light (y), the first photo (z), the light (w)
uniform vec2 resolution;    // the picture, pixels
uniform vec2 chainOff;      // the target viewport's origin
uniform float passScale;    // the passes' grid relative to the picture
uniform float sceneTime;    // seconds since the scene began
uniform vec4 flightW;       // how far the flight has got, the seed of the way, the light at the far end, 1: pieces on the wall
uniform vec4 tubeW;         // the tube: its sides (0 round), how round its corners are, its turn per unit of the way, the depth of its ribs
uniform vec2 hallW;         // how far the tube widens into halls (0: nowhere), where the first one lies

// The turn by a.
mat2 rot2(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
// The place mirrored into the photo's square.
vec2 mirrorUV(vec2 uv) { return abs(mod(uv + 1.0, 2.0) - 1.0); }
// The middle of the tube at z: it winds slowly, so the far end wanders.
vec2 axisAt(float z)
{
    float s = flightW.y;
    return vec2(0.8 * sin(z * 0.11 + 1.7 * s) + 0.22 * sin(z * 0.27 + 2.9 * s), 0.62 * sin(z * 0.087 + 0.6 + 2.3 * s) + 0.18 * cos(z * 0.21 + s));
}
// The tube's radius at z: ribs, and now and then a hall.
float radiusAt(float z)
{
    float h = 0.5 - 0.5 * cos(0.21 * z + hallW.y);
    return (1.0 - tubeW.w * (0.5 + 0.5 * cos(2.1 * z))) * (1.0 + hallW.x * h * h * h);
}
// The angle round the tube at d from its middle, the first side below.
float angleAt(vec2 d, float z) { return atan(d.y, d.x) + 1.5707963 + tubeW.z * z; }
// How far q is from the wall (inside positive).
float wallAt(vec3 q)
{
    vec2 d = q.xy - axisAt(q.z);
    float r = length(d), R = radiusAt(q.z);
    if (tubeW.x < 2.5) return R - r;
    float seg = 6.2831853 / tubeW.x, a = angleAt(d, q.z);
    a -= seg * floor(a / seg + 0.5);
    return R - mix(r * cos(a), r, tubeW.y);
}
void main()
{
    vec2 fc = gl_FragCoord.xy / (passScale > 0.0 ? passScale : 1.0) + chainOff;
    vec2 p = (fc / resolution - 0.5) * vec2(resolution.x / resolution.y, 1.0);
    float gz = flightW.x;
    vec3 ro = vec3(axisAt(gz), gz), fw = normalize(vec3(axisAt(gz + 2.5), gz + 2.5) - ro);
    vec3 rt = normalize(cross(vec3(0.0, 1.0, 0.0), fw));
    vec3 rd = mat3(rt, cross(fw, rt), fw) * normalize(vec3(p, 0.95));
    float t = 0.05;
    for (int i = 0; i < 96; ++i) {
        float d = wallAt(ro + rd * t);
        if (d < 0.0008 * t || t > 44.0) break;
        t += 0.8 * d;
    }
    vec3 q = ro + rd * t;
    vec2 d = q.xy - axisAt(q.z);
    float R = radiusAt(q.z), a = angleAt(d, q.z), seg = tubeW.x > 2.5 ? 6.2831853 / tubeW.x : 6.2831853;
    float corner = 9.0;                                   // the way along the wall to the nearest corner
    if (tubeW.x > 2.5) {                                  // even along the sides
        float k = seg * floor(a / seg + 0.5), b = a - k;
        corner = R * (tan(0.5 * seg) - abs(tan(b)));
        a = k + mix(0.5 * seg * tan(b) / tan(0.5 * seg), b, tubeW.y);
    }
    // Pieces go once round the tube and meet at a corner; a chain lies on the wall as two mirrored halves.
    vec2 w = flightW.w > 0.5 ? vec2(fract((a + 0.5 * seg) / 6.2831853), 1.0 - abs(mod(q.z * 0.16, 2.0) - 1.0))
                             : mirrorUV(vec2(a / 3.14159265, q.z * 0.32));
    // the light: a lamp at the camera, a slow one going round, the corners in shade, and the far end's own
    vec2 e = vec2(0.02, 0.0);
    vec3 n = normalize(vec3(wallAt(q + e.xyy) - wallAt(q - e.xyy), wallAt(q + e.yxy) - wallAt(q - e.yxy), wallAt(q + e.yyx) - wallAt(q - e.yyx)) + 1e-6);
    float la = 0.13 * sceneTime, fp = 2.0 * t / resolution.y;
    float l = 0.62 + 0.5 * (0.5 + 0.5 * dot(n, normalize(vec3(cos(la), sin(la), -0.4)))) + 0.25 * max(-dot(n, rd), 0.0);
    l *= mix(0.55, 1.0, smoothstep(0.0, 0.28, corner));
    float s = max(0.03, 2.5 * fp);
    l *= mix(1.0, mix(0.25, 1.0, smoothstep(0.0, s, corner)), clamp(0.06 / s, 0.0, 1.0) * (1.0 - tubeW.y));
    l = mix(l * exp(-0.075 * t), 0.55 * flightW.z, smoothstep(9.0, 26.0, t) * clamp(flightW.z - 0.6, 0.0, 1.0));
    startOut = vec4(w, 0.0, l);
    pieceOut = vec4(9.0, 1.0, 0.0, l);
}
