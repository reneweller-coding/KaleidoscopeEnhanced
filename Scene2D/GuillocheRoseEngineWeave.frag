#version 330 core
/*****************************************************************************\
 *                              GuillocheRoseEngineWeave.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  GUILLOCHE ROSE ENGINE WEAVE: the rose engine: two wave discs drive a stylus in curves whose envelope is a weave
 *  of rosettes; here the stylus draws lines of the photo's brightness on a plate, and the discs change their wave
 *  numbers.
 *
 *  Forty rotated copies of a two-wave closed curve, drawn as fine lines in the colour of the photo, make the weave;
 *  two wave sets fade into each other.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the wave numbers glide between two sets (integrated)
 *    audioAdvance     -> the phase of the discs runs on
 *
 *  Knobs: sizeP (the line fineness), hueP.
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

/**  The sum of the line values of forty rotated copies of a two-wave closed curve (the rose engine's weave).
 *
 * @param r   The radius. (in)
 * @param th  The angle. (in)
 * @param k1  The first wave number. (in)
 * @param k2  The second wave number. (in)
 * @param ph  The phase. (in)
 * @param a   The line fineness. (in)
 * @param b   Unused. (in)
 *
 * @return
 *   The accumulated line value.
 **/
float rosette( float r, float th, float k1, float k2, float ph, float a, float b )
{
    float acc = 0.0;
    float lw = 0.0035 + 0.004 * a;
    for ( int j = 0; j < 40; ++j )
    {
        float fj = float( j ) / 40.0;
        float rc = 0.08 + 0.95 * fj + ( 0.05 + 0.06 * fj ) * sin( k1 * th + 3.0 * 6.2831853 * fj + ph )
                   + 0.05 * sin( k2 * th - 2.0 * 6.2831853 * fj + 1.3 * ph );
        acc += 1.0 - smoothstep( lw * 0.5, lw * 1.4, abs( r - rc ) );
    }
    return acc;
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float r = length( p );
    float th = atan( p.y, p.x );
    float ph = 0.05 * audioAdvance + 0.04 * sceneTime;
    float e = smoothstep( 0.2, 0.8, 0.5 + 0.5 * sin( 0.1 * audioHarmAdvance + 0.03 * sceneTime ) );
    float a = clamp( sizeP, 0.0, 1.0 );
    float A = rosette( r, th, 5.0, 8.0, ph, a, 0.0 );
    float B = rosette( r, th, 7.0, 11.0, ph, a, 0.0 );
    float v = mix( A, B, e );
    vec3  c = imgLod( p * 0.85 + 0.5, 0.8 );
    c = mix( vec3( luma( c ) ), c, 1.4 );
    vec3 plate = vec3( 0.04, 0.045, 0.06 ) + imgLod( p * 0.85 + 0.5, 2.5 ) * 0.05;
    finish( plate + c * clamp( v, 0.0, 2.0 ) * 0.9 * 1.3 );
}
