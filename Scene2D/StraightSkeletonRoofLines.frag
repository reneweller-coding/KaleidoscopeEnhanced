#version 330 core
/*****************************************************************************\
 *                              StraightSkeletonRoofLines.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  STRAIGHT SKELETON ROOF LINES: the straight skeleton: a polygon shrinks with equal speed of its edges, and the
 *  corners draw ridge lines; roofs lie over the areas of the photo, and their height wanders.
 *
 *  The distance to the edge (estimated from the photo's smoothed brightness) gives the height of the roof, whose
 *  level lines are eaves and whose slope is lit from one side like roof tiles.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the height wanders (the level lines run inwards) (integrated)
 *    audioSwell   -> the steepness of the roofs
 *
 *  Knobs: sizeP (the smoothing of the shapes), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;      ///< Seconds since this scene was activated.
uniform float sceneAdvance;   ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float sizeP; ///< Size knob, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

/**  Mirror-repeat in the shader (the engine's textures mirror, the editor's repeat -- doing it here makes both
 * identical).
 *
 * @param uv  The coordinate, any range. (in)
 *
 * @return
 *   The coordinate mirror-repeated into 0..1.
 *
 * Identity inside [0,1].
 **/
vec2 mirrorUV( vec2 uv )
{
    return 1.0 - abs( fract( uv * 0.5 ) * 2.0 - 1.0 );
}
/**  The photo at a mip level: lod 0 is full detail, ~4 a soft field, ~7 broad masses.
 *
 * @param uv   Coordinate in the photo (mirror-repeated outside 0..1). (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The cross-faded photo colour (RGB).
 **/
vec3 imgLod( vec2 uv, float lod )
{
    uv = mirrorUV( uv );
    return ( interpolation * textureLod( tex0, uv, lod ) + ( 1.0 - interpolation ) * textureLod( tex1, uv, lod ) ).rgb;
}
/**  Luminance of a colour (Rec. 601 weights).
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The luminance.
 **/
float luma( vec3 c )
{
    return dot( c, vec3( 0.299, 0.587, 0.114 ) );
}
/**  Centred coordinates: y in -0.5..0.5, x scaled by the aspect.
 *
 * @return
 *   The pixel's centred coordinate (y in -0.5..0.5, x scaled by the aspect).
 **/
vec2 screenP()
{
    return ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( resolution.x / resolution.y, 1.0 );
}
/**  House finish: loudness brightness and the soft highlight roll-off.
 *
 * @param col  The scene's colour; written to fragColor after the finish. (in)
 **/
void finish( vec3 col )
{
    col *= 0.9 + 0.2 * audioLevel;
    vec3 t = max( col, 0.0 );
    t /= 1.0 + 0.35 * max( t.r, max( t.g, t.b ) );
    fragColor = vec4( clamp( t, 0.0, 1.0 ), 1.0 );
}

/**  A first-order estimate of the signed distance to the edge of the photo's light areas (brightness over gradient).
 *
 * @param uv   The photo coordinate. (in)
 * @param thr  The brightness threshold. (in)
 * @param lod  The mip level. (in)
 *
 * @return
 *   The distance, clamped.
 **/
float sdE( vec2 uv, float thr, float lod )
{
    float e = 0.006;
    float l = luma( imgLod( uv, lod ) );
    float gx = luma( imgLod( uv + vec2( e, 0.0 ), lod ) ) - luma( imgLod( uv - vec2( e, 0.0 ), lod ) );
    float gy = luma( imgLod( uv + vec2( 0.0, e ), lod ) ) - luma( imgLod( uv - vec2( 0.0, e ), lod ) );
    float g = length( vec2( gx, gy ) ) / ( 2.0 * e ) + 0.02;
    return clamp( ( l - thr ) / g, -0.4, 0.4 );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    vec2  uv = p * 0.85 + 0.5;
    float lod = 2.2 + 1.6 * clamp( sizeP, 0.0, 1.0 );
    float thr = 0.5;
    float d = sdE( uv, thr, lod );
    float e = 0.008;
    float dx = sdE( uv + vec2( e, 0.0 ), thr, lod ) - sdE( uv - vec2( e, 0.0 ), thr, lod );
    float dy = sdE( uv + vec2( 0.0, e ), thr, lod ) - sdE( uv - vec2( 0.0, e ), thr, lod );
    vec2  gr = vec2( dx, dy ) / ( 2.0 * e );
    float steep = 0.5 + 1.0 * clamp( audioSwell, 0.0, 1.0 );
    vec3  n = normalize( vec3( -gr * 0.08 * steep, 1.0 ) );
    float lit = 0.35 + 0.9 * max( dot( n, normalize( vec3( -0.5, 0.6, 0.65 ) ) ), 0.0 );
    float H = d * 28.0 - 0.02 * audioAdvance - 0.03 * sceneTime;
    float eave = 1.0 - smoothstep( 0.0, 0.08, abs( fract( H ) - 0.5 ) * 2.0 - 0.0 ) * 0.0;
    float lines = 1.0 - smoothstep( 0.0, 0.09, abs( fract( H ) - 0.5 ) * 2.0 - 0.82 ) * 1.0;
    float roof = smoothstep( -0.005, 0.01, d );
    vec3  c = imgLod( uv, 0.8 );
    c = mix( vec3( luma( c ) ), c, 1.3 );
    vec3 tiles = c * lit * 1.2 * ( 0.85 + 0.2 * ( 1.0 - abs( fract( H ) - 0.5 ) * 0.6 ) );
    vec3 ground = c * 0.28 + vec3( 0.02 );
    vec3 col = mix( ground, tiles, roof );
    col *= 1.0 - 0.3 * smoothstep( 0.7, 1.0, abs( fract( H ) - 0.5 ) * 2.0 ) * roof;
    finish( col * 1.1 );
}
