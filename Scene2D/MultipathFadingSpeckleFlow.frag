#version 330 core
/*****************************************************************************\
 *                              MultipathFadingSpeckleFlow.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MULTIPATH FADING SPECKLE FLOW: multipath fading: many reflections overlap and form a field of nodes and
 *  antinodes that shifts with the motion; the picture shows a flowing field of speckles in which the photo stands
 *  bright at constructive overlap.
 *
 *  Twelve paths, each with a direction, a delay and a Doppler shift, add up; where the sum is large the photo
 *  shines, elsewhere the field is dark.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSpread  -> the number of paths (smoothed)
 *    audioAdvance -> the field flows (the Doppler runs) (integrated)
 *
 *  Knobs: sizeP (the grain of the field), hueP.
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
uniform float audioSpread;    ///< Spectral spread, 0..1.

uniform float sizeP; ///< Size knob, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

/**  Pseudo-random number 0..1 from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash21( vec2 p )
{
    vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.x + p3.y ) * p3.z );
}
/**  Pseudo-random 2D vector (each 0..1) from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   Two pseudo-random numbers 0..1.
 **/
vec2 hash22( vec2 p )
{
    vec3 p3 = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.xx + p3.yz ) * p3.zy );
}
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
    float n = 5.0 + 7.0 * clamp( audioSpread, 0.0, 1.0 );
    float kmag = 28.0 + 40.0 * ( 1.0 - clamp( sizeP, 0.0, 1.0 ) );
    float t = 0.05 * audioAdvance + 0.08 * sceneTime;
    float re = 0.0;
    float im = 0.0;
    for ( int k = 0; k < 12; ++k )
    {
        float fk = float( k );
        float on = clamp( n - fk, 0.0, 1.0 );
        vec2  h = hash22( vec2( fk, 21.0 ) );
        float a = 6.2831853 * h.x;
        float km = kmag * ( 0.9 + 0.2 * h.y );
        float dop = ( h.y - 0.5 ) * 6.2831853 * 1.6;
        float ph = km * ( p.x * cos( a ) + p.y * sin( a ) ) + dop * t + 6.2831853 * hash21( vec2( fk, 7.0 ) );
        re += on * cos( ph );
        im += on * sin( ph );
    }
    float I = ( re * re + im * im ) / max( n, 1.0 );
    float br = smoothstep( 0.8, 3.0, I );
    vec3  c = imgLod( p * 0.85 + 0.5, 0.8 );
    c = mix( vec3( luma( c ) ), c, 1.4 );
    vec3 col = c * ( 0.04 + 1.5 * br ) + vec3( 0.2, 0.35, 0.6 ) * smoothstep( 0.0, 1.5, I ) * 0.12;
    finish( col );
}
