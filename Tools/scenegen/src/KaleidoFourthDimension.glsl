//@doc
 * @brief KALEIDO FOURTH DIMENSION: a kaleidoscope that nobody can build.  Its mirrors stand in a space of four
 * dimensions: sixty of them close to the pattern of the 600-cell, one point between them has 14,400 images, and all of them
 * lie on a sphere without a border.  The picture is a flat cut through it that turns slowly in all four dimensions, so the
 * stars do not only drift: they well up out of a point, part, melt into others and are gone.  Every line of the picture is
 * a piece of a circle and every mirror an exact one.
 *
 * Audio Reactivity (structure, not only light):
 *   sceneAdvance     -> the cut turns through the fourth dimension (integrated)
 *   audioHarmAdvance -> chord changes carry the panes on to another part of the photo (integrated)
 *   audioSpectrumSlow -> every order of reflections glows with bands of its own
 *   audioSwell       -> the light in the lines
 *
 * Knobs: sizeP (how large the stars are), starP (the stars' spikes, from blunt to sharp), depthP (how far the
 * cut lies from the middle), pieceP (how much of the photo a pane shows), hueP.
//@params sizeP starP depthP pieceP
//@audio audioSwell audioHarmAdvance audioSpectrumSlow[32]
//@body
// The walls between which a place of the four-dimensional sphere is folded: the group of the 600-cell, sixty mirrors.
const vec4 mirrorFourWall[4] = vec4[4](
    vec4(-0.5, 0.5, -0.5, 0.5), vec4(-0.5, 0.5, 0.5, -0.5), vec4(0.5, -0.8090170, 0.0, 0.3090170), vec4(0.8090170, 0.3090170, 0.0, -0.5));
// The corner opposite to each of them.
const vec4 mirrorFourCorner[4] = vec4[4](
    vec4(0.2628656, 0.4253254, 0.5257311, 0.6881910), vec4(0.2185080, 0.3535534, 0.7071068, 0.5720614), vec4(0.2886751, 0.2886751, 0.6454972, 0.6454972), vec4(0.5));

/**  The product of two quaternions: a turn of the four-dimensional sphere.
 *
 * @param a  The one. (in)
 * @param b  The other. (in)
 *
 * @return
 *   a times b.
 **/
vec4 mirrorQuat(vec4 a, vec4 b) { return vec4(a.w * b.xyz + b.w * a.xyz + cross(a.xyz, b.xyz), a.w * b.w - dot(a.xyz, b.xyz)); }

/**  A place on the four-dimensional sphere and the two steps to the neighbouring pixels, folded between the four walls.
 *
 * @param x  The place; between the walls afterwards. (in,out)
 * @param a  The step to the right; reflected with it. (in,out)
 * @param b  The step up; reflected with it. (in,out)
 *
 * @return
 *   How many mirrors it took.
 **/
float mirrorFour(inout vec4 x, inout vec4 a, inout vec4 b)
{
    float n = 0.0;
    for (int i = 0; i < 16; ++i) {                                              // the farthest image takes sixty mirrors, fifteen rounds
        float m = n;
        for (int j = 0; j < 4; ++j) {
            vec4 s = mirrorFourWall[j];
            float d = dot(x, s);
            if (d < 0.0) {
                x -= 2.0 * d * s; a -= 2.0 * dot(a, s) * s; b -= 2.0 * dot(b, s) * s;
                n += 1.0;
            }
        }
        if (n == m) break;
    }
    return n;
}

void main()
{
    vec2 p = screenP();
    float zoom = mix(0.85, 1.35, sizeP), go = 0.016 * sceneTime + 0.22 * sceneAdvance;
    // the plane as a sphere (stereographic), the sphere as a cut through the one of four dimensions
    vec2 q = zoom * p;
    float l = dot(q, q), g = 1.0 / (1.0 + l), h = mix(-0.35, 0.35, depthP), c = sqrt(1.0 - h * h);
    vec4 x = vec4(c * vec3(2.0 * q, l - 1.0) * g, h);
    float px = zoom / resolution.y, k = 2.0 * g * g * c * px;
    vec4 a = k * vec4(1.0 + l - 2.0 * q.x * q.x, -2.0 * q.x * q.y, 2.0 * q.x, 0.0), b = k * vec4(-2.0 * q.x * q.y, 1.0 + l - 2.0 * q.y * q.y, 2.0 * q.y, 0.0);
    vec4 u = vec4(sin(go) * normalize(vec3(0.31, 0.52, 0.80)), cos(go)), v = vec4(sin(0.618 * go + 1.0) * normalize(vec3(0.71, -0.42, 0.33)), cos(0.618 * go + 1.0));
    x = mirrorQuat(mirrorQuat(u, x), v); a = mirrorQuat(mirrorQuat(u, a), v); b = mirrorQuat(mirrorQuat(u, b), v);
    float n = mirrorFour(x, a, b);
    // the place between the walls by its distance to each, 1 in the corner opposite
    vec4 w, wa, wb;
    for (int i = 0; i < 4; ++i) {
        vec4 s = mirrorFourWall[i];
        float o = 1.0 / dot(s, mirrorFourCorner[i]);
        w[i] = o * dot(x, s); wa[i] = o * dot(a, s); wb[i] = o * dot(b, s);
    }
    // three stars, each a plane between the walls: the great one round the corner 3, the small one in it, the one round the corner 1
    float sharp = mix(0.6, 2.2, starP);
    vec4 e0 = vec4(0.0, -sharp, -1.2 * sharp, 1.0), e1 = vec4(-1.4, -1.4, -1.4, 1.0), e2 = vec4(-1.1, 1.0, 0.0, -1.1 * sharp);
    float f0 = dot(e0, w), f1 = dot(e1, w), f2 = dot(e2, w);
    vec3 s = vec3(length(vec2(dot(e0, wa), dot(e0, wb))), length(vec2(dot(e1, wa), dot(e1, wb))), length(vec2(dot(e2, wa), dot(e2, wb))));
    vec3 f = vec3(f0, f1, f2) / max(s, 1e-6);                                 // in pixels
    // each star its own piece of the photo
    int part = f1 > 0.0 ? 0 : f0 > 0.0 ? 1 : f2 > 0.0 ? 2 : 3;
    vec3 mean = mirrorMean(), col = vec3(0.0);
    vec2 wander = vec2(0.0171, 0.0143) * sceneTime + 0.3 * audioHarmAdvance + 6.28 * vec2(pieceP, starP) + 1.7 * float(part);
    vec4 o = mirrorFourCorner[(part < 2 ? 3 : part == 2 ? 1 : 0)];
    vec4 e = normalize(mirrorFourCorner[(part < 2 ? 0 : 3)] - dot(o, mirrorFourCorner[(part < 2 ? 0 : 3)]) * o);
    vec4 t = mirrorFourCorner[2]; t = normalize(t - dot(t, o) * o - dot(t, e) * e);
    float big = mix(0.25, 0.6, pieceP) / 0.45;
    mat2 m = rot2(0.02 * sceneTime + 1.3 * float(part));
    vec2 uv = 0.5 + 0.22 * sin(wander) + big * m * vec2(dot(x, e), dot(x, t)), ua = big * m * vec2(dot(a, e), dot(a, t)), ub = big * m * vec2(dot(b, e), dot(b, t));
    vec3 pic = interpolation >= 1.0 ? textureGrad(tex0, uv, ua, ub).rgb : interpolation <= 0.0 ? textureGrad(tex1, uv, ua, ub).rgb
             : mix(textureGrad(tex1, uv, ua, ub).rgb, textureGrad(tex0, uv, ua, ub).rgb, interpolation);
    col = mirrorShine(pic, mean) * (part == 0 ? 1.15 : part == 1 ? 0.9 : part == 2 ? 0.75 : 0.45);
    float line = min(abs(f.y), f1 > 0.0 ? 1e6 : min(abs(f.x), f0 > 0.0 ? 1e6 : abs(f.z))) / resolution.y;
    float gold = 1.0 - smoothstep(0.0012, 0.0012 + 1.5 / resolution.y, line);
    col = mix(col, vec3(1.0, 0.82, 0.5) * (0.7 + 0.5 * audioSwell), gold);
    finish(col * mirrorOrder(0.12 * n, 0.5));
}
