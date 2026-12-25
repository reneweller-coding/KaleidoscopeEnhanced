// ---- the photos beyond their edges: the app's last passes of the chain labs (make_chainpass.py) ----
// Beyond its edge a photo goes on with pieces of itself, on a tile of 2 x 2 photos that repeats without a seam
// (Source/EndlessPhotos.h); as long as a photo has no tile it is mirrored there.  These functions replace the library's
// of the same names.
uniform sampler2D texEndless0;   // the photo in tex0 with its surroundings
uniform sampler2D texEndless1;   // the photo in tex1 with its surroundings
uniform sampler2D texEndlessB0;  // the second photo's slot 0 with its surroundings
uniform sampler2D texEndlessB1;  // the second photo's slot 1 with its surroundings
uniform vec4 endlessAmt;         // how much of its tile each of the four shows, 0 (mirrored at the edge) .. 1
uniform vec2 mirrorW;            // how far the shown world (x) and the coming one (y) show their photo mirrored at the edge all the same, 0..1
float gMirror = 0.0;             // ... and the world whose photo is looked up now

// The photo t at uv, e its tile and on how much of that it shows.
vec4 photoTap(sampler2D t, sampler2D e, float on, vec2 uv, float lod)
{
    float w = on * (1.0 - gMirror);
    vec4 c = vec4(0.0);
    if (w < 1.0) c = textureLod(t, mirrorUV(uv), lod) * (1.0 - w);
    if (w > 0.0) c += textureLod(e, 0.5 * uv, lod) * w;
    return c;
}
// The change of a coordinate from one pixel to another; on the tile a leap of two photos is none.
vec2 wrapGap(vec2 d) { return d - 2.0 * round(0.5 * d); }
// The photo at a mip level: lod 0 is full detail, ~4 a soft field, ~7 broad masses.
vec3 imgLod(vec2 uv, float lod)
{
    return (interpolation * photoTap(tex0, texEndless0, endlessAmt.x, uv, lod)
            + (1.0 - interpolation) * photoTap(tex1, texEndless1, endlessAmt.y, uv, lod)).rgb;
}
// The second photo at a mip level.
vec3 imgB(vec2 uv, float lod)
{
    float m = smoothstep(0.0, 1.0, clamp(photoBMix, 0.0, 1.0));
    return mix(photoTap(texPhotoB0, texEndlessB0, endlessAmt.z, uv, lod), photoTap(texPhotoB1, texEndlessB1, endlessAmt.w, uv, lod), m).rgb;
}
// The photos' depth at a point and mip level, 0 far .. 1 near; 0 where neither photo has a map.
float photoDepthLod(vec2 uv, float lod)
{
    return interpolation * photoDepthAmt.x * photoTap(tex0, texEndless0, endlessAmt.x, uv, lod).a
           + (1.0 - interpolation) * photoDepthAmt.y * photoTap(tex1, texEndless1, endlessAmt.y, uv, lod).a;
}
// The photos at a point, each shifted by an offset of its own, and their depth (w).
vec4 imgDepthOff(vec2 uv, vec2 o0, vec2 o1, float lod)
{
    vec4 a = photoTap(tex0, texEndless0, endlessAmt.x, uv + o0, lod), b = photoTap(tex1, texEndless1, endlessAmt.y, uv + o1, lod);
    float w0 = interpolation * photoDepthAmt.x, w1 = (1.0 - interpolation) * photoDepthAmt.y;
    return vec4((interpolation * a + (1.0 - interpolation) * b).rgb, w0 * a.a + w1 * b.a);
}
