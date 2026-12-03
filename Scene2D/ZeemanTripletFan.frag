#version 330 core
/*****************************************************************************\
 *                              ZeemanTripletFan.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ZEEMAN TRIPLET FAN: the Zeeman effect: spectral lines split in a magnetic field into three or more components;
 *  the picture shows a fan spectrum of parallel lines that run apart in triplets and come together again, with the
 *  photo as colour.
 *
 *  Twelve lines each split into a central line and two satellites whose distance grows with the field, and the
 *  field grows along the picture (from top to bottom) and breathes in time.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the field strength (the size of the splitting)
 *    audioAdvance -> the field's profile runs (integrated)
 *
 *  Knobs: sizeP (the number of lines), hueP.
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
    float asp = resolution.x / resolution.y;
    float N = 8.0 + 8.0 * clamp( sizeP, 0.0, 1.0 );
    float B = ( 0.2 + 0.8 * clamp( audioSwell, 0.0, 1.0 ) )
              * ( 0.55 + 0.45 * sin( 1.5 * ( p.y + 0.5 ) * 3.1416 + 0.04 * audioAdvance + 0.05 * sceneTime ) );
    vec3  col = imgLod( p * 0.85 + 0.5, 2.5 ) * 0.12;
    float xn = p.x / asp * 0.95;
    for ( int i = 0; i < 16; ++i )
    {
        float fi = float( i );
        if ( fi >= N )
            break;
        float x0 = ( ( fi + 0.5 ) / N - 0.5 ) * 0.95;
        float h = hash21( vec2( fi, 3.0 ) );
        float g = 0.5 + 1.0 * h;
        float sp = B * g * 0.5 / N;
        float w = 0.0012 + 0.0015 * h;
        for ( int c = -1; c <= 1; ++c )
        {
            float xc = x0 + float( c ) * sp;
            float d = abs( xn - xc );
            float line = 1.0 - smoothstep( w * 0.5, w * 2.0, d );
            float amp = c == 0 ? 1.0 : 0.6;
            vec3  pc = imgLod( vec2( xc / 0.95 * 0.85 * 1.0 * asp * 0.56 + 0.5, p.y * 0.85 + 0.5 ), 0.8 );
            pc = mix( vec3( luma( pc ) ), pc, 1.4 );
            col += ( pc * 1.5 + 0.12 ) * line * amp * ( c == 0 ? 1.0 : 0.85 )
                   + ( pc + 0.2 ) * exp( -d * d / ( w * w * 40.0 ) ) * 0.12 * amp;
        }
    }
    finish( col );
}
