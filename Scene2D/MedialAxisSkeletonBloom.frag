#version 330 core
/*****************************************************************************\
 *                              MedialAxisSkeletonBloom.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MEDIAL AXIS SKELETON BLOOM: the medial axis: to every shape belongs a skeleton of the points with two nearest
 *  points on the edge; the picture shows skeletons of the light areas of the photo, which wander with the threshold
 *  and grow like roots in the areas.
 *
 *  The distance to the edge is estimated from the photo's smoothed brightness (a first-order estimate), and the
 *  skeleton lies where that distance has a ridge.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the threshold: the shapes grow and shrink
 *    audioPhase   -> the threshold wanders with the music (integrated)
 *    audioKick    -> the skeletons and the shapes they stand in flare (light only)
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
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).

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
float sdEst( vec2 uv, float thr, float lod )
{
    float e = 0.006;
    float l = luma( imgLod( uv, lod ) );
    float gx = luma( imgLod( uv + vec2( e, 0.0 ), lod ) ) - luma( imgLod( uv - vec2( e, 0.0 ), lod ) );
    float gy = luma( imgLod( uv + vec2( 0.0, e ), lod ) ) - luma( imgLod( uv - vec2( 0.0, e ), lod ) );
    float g = length( vec2( gx, gy ) ) / ( 2.0 * e ) + 0.02;
    return clamp( ( l - thr ) / g, -0.3, 0.3 );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    vec2  uv = p * 0.85 + 0.5;
    float lod = 2.0 + 1.6 * clamp( sizeP, 0.0, 1.0 );
    float thr = 0.55 + 0.16 * sin( 0.7 * audioPhase + 0.02 * sceneTime ) - 0.16 * clamp( audioSwell, 0.0, 1.0 );
    float h = 0.012;
    float d0 = sdEst( uv, thr, lod );
    float lap = sdEst( uv + vec2( h, 0.0 ), thr, lod ) + sdEst( uv - vec2( h, 0.0 ), thr, lod )
                + sdEst( uv + vec2( 0.0, h ), thr, lod ) + sdEst( uv - vec2( 0.0, h ), thr, lod ) - 4.0 * d0;
    float inside = smoothstep( 0.0, 0.01, d0 );
    float skel = smoothstep( 0.003, 0.015, -lap ) * inside * smoothstep( 0.01, 0.06, d0 );
    vec3  c = imgLod( uv, 0.8 );
    c = mix( vec3( luma( c ) ), c, 1.3 );
    vec3 col = c * ( 0.18 + ( 0.2 + 0.25 * clamp( audioKick, 0.0, 1.0 ) ) * inside ) + vec3( 0.02 );
    col = mix( col, c * ( 1.7 + 0.7 * clamp( audioKick, 0.0, 1.0 ) ) + 0.1, skel );
    col += vec3( 1.0, 0.9, 0.7 ) * exp( -pow( d0 / 0.01, 2.0 ) ) * 0.15;
    finish( col );
}
