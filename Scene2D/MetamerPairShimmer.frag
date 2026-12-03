#version 330 core
/*****************************************************************************\
 *                              MetamerPairShimmer.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  METAMER PAIR SHIMMER: metamers: two colours that look alike in one light and unlike in another; the picture
 *  shows the photo in two illuminants that merge into each other.
 *
 *  A warm light (tungsten) and a cool one (daylight) are applied to the photo as colour transforms that agree on
 *  greys and part on saturated colours; a diagonal border slides across the picture, and in a band round it the two
 *  lights flicker against each other.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the illuminant glides with the key (integrated)
 *    audioAdvance     -> the border slides (integrated)
 *
 *  Knobs: sizeP (the width of the shimmering band), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;        ///< Seconds since this scene was activated.
uniform float sceneAdvance;     ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;     ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                ///< backwards).
uniform float audioLevel;       ///< Overall loudness, 0..1.
uniform float audioValence;     ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue;   ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).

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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    vec3  c = imgLod( p * 0.85 + 0.5, 0.6 );
    float g = luma( c );
    vec3  sat = c - vec3( g );
    float k = 0.5 + 0.5 * sin( 0.06 * audioHarmAdvance + 0.03 * sceneTime );
    vec3  warm = vec3( g ) * vec3( 1.18, 1.0, 0.72 ) + sat * vec3( 1.3, 0.9, 0.5 ) * ( 0.6 + 0.8 * k );
    vec3  cool = vec3( g ) * vec3( 0.86, 1.0, 1.25 ) + sat * vec3( 0.7, 1.0, 1.5 ) * ( 1.6 - 0.8 * k );
    float ang = 0.6;
    float pos = 0.4 * sin( 0.015 * audioAdvance + 0.02 * sceneTime );
    float d = dot( p, vec2( cos( ang ), sin( ang ) ) ) - pos;
    float wd = 0.08 + 0.18 * clamp( sizeP, 0.0, 1.0 );
    float m = smoothstep( -wd, wd, d );
    float flick = 0.5 + 0.5 * sin( 60.0 * d + 4.0 * sceneTime );
    float inb = 1.0 - smoothstep( 0.0, wd, abs( d ) );
    float mm = mix( m, smoothstep( 0.35, 0.65, flick ), 0.55 * inb );
    vec3  col = mix( warm, cool, mm );
    finish( clamp( col, 0.0, 1.5 ) * 1.05 );
}
