#version 330 core
/*****************************************************************************\
 *                              TintinnabuliBellDrone.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TINTINNABULI BELL DRONE: the tintinnabuli style: a melody in steps and a triad as accompaniment; in the picture
 *  stairs of photo strips run through calm circles whose centres are the notes of the triad.
 *
 *  The strips' direction steps along a staircase (smoothed), and three large rings ripple like bells, in time with
 *  the slow stepping of the melody.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the stair of directions climbs (integrated)
 *    audioSwell       -> the bells' ring amplitude
 *
 *  Knobs: sizeP (the width of the strips), hueP.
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
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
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
    float u = 0.08 * audioHarmAdvance + 0.02 * sceneTime;
    float th = 0.35 * ( floor( u ) + smoothstep( 0.25, 0.75, fract( u ) ) );
    vec2  n = vec2( cos( th ), sin( th ) );
    float sw = 10.0 + 14.0 * ( 1.0 - clamp( sizeP, 0.0, 1.0 ) );
    float s = dot( p, n ) * sw + 0.2 * sceneTime;
    float stripe = smoothstep( 0.1, 0.4, 0.5 + 0.5 * sin( 6.2831853 * s ) );
    vec3  c = imgLod( p * 0.85 + 0.5 + 0.03 * floor( s ) * vec2( sin( th ), cos( th ) ) * 0.3, 0.6 );
    vec3  col = c * ( 0.3 + 0.7 * stripe );
    float bell = 0.0;
    for ( int k = 0; k < 3; ++k )
    {
        float ak = th * 0.5 + 2.0943951 * float( k ) + 0.03 * sceneTime;
        vec2  cen = 0.28 * vec2( cos( ak ), sin( ak ) ) * vec2( 1.4, 1.0 );
        float rr = length( p - cen );
        float rings = 0.5 + 0.5 * cos( 6.2831853 * ( rr * 5.0 - 0.1 * sceneTime - 0.2 * float( k ) ) );
        float disc = 1.0 - smoothstep( 0.21, 0.23, rr );
        float outer = exp( -rr * 5.0 ) * 0.5;
        bell += disc * ( 0.3 + 0.3 * rings * ( 0.5 + clamp( audioSwell, 0.0, 1.0 ) ) ) + outer * rings * 0.4;
        col = mix( col, imgLod( p * 0.85 + 0.5, 0.5 ) * ( 1.1 + 0.25 * rings ), disc * 0.96 );
    }
    finish( col + bell * vec3( 0.18, 0.17, 0.14 ) );
}
