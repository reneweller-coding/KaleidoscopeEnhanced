#version 330 core
/*****************************************************************************\
 *                              NyquistLoopRosette.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  NYQUIST LOOP ROSETTE: Nyquist plots: the photo lies as a plane through which the loops of a transfer function
 *  run; the order and the poles wander, and the picture shows its own loops that wind round the point minus one.
 *
 *  Four loops from four sets of poles, each drawn as a thin curve in the colour of the photo beneath it.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the poles wander (integrated)
 *    audioHarmAdvance -> the gain, and with it the number of windings, glides
 *
 *  Knobs: sizeP (the scale of the plane), hueP.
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
/**  Distance from a point to a line segment.
 *
 * @param p  The point. (in)
 * @param a  One end of the segment. (in)
 * @param b  The other end. (in)
 *
 * @return
 *   The distance.
 **/
float sdSeg( vec2 p, vec2 a, vec2 b )
{
    vec2  pa = p - a, ba = b - a;
    float h = clamp( dot( pa, ba ) / dot( ba, ba ), 0.0, 1.0 );
    return length( pa - ba * h );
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

/**  Complex multiplication.
 *
 * @param a  One complex number. (in)
 * @param b  The other. (in)
 *
 * @return
 *   The product a b.
 **/
vec2 cmul( vec2 a, vec2 b )
{
    return vec2( a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x );
}
/**  Complex division.
 *
 * @param a  The numerator. (in)
 * @param b  The denominator. (in)
 *
 * @return
 *   The quotient a / b.
 **/
vec2 cdiv( vec2 a, vec2 b )
{
    return vec2( a.x * b.x + a.y * b.y, a.y * b.x - a.x * b.y ) / dot( b, b );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float sc = 0.34 + 0.2 * clamp( sizeP, 0.0, 1.0 );
    vec3  col = imgLod( p * 0.85 + 0.5, 1.8 ) * 0.4;
    float t = 0.02 * audioAdvance + 0.02 * sceneTime;
    float gain = 2.5 + 2.0 * ( 0.5 + 0.5 * sin( 0.06 * audioHarmAdvance ) );
    for ( int c = 0; c < 4; ++c )
    {
        float fc = float( c );
        float a = 0.3 + 0.25 * ( 0.5 + 0.5 * sin( t + fc * 1.7 ) );
        float b = 0.8 + 0.6 * ( 0.5 + 0.5 * sin( 1.3 * t + fc * 2.3 ) );
        float d = 1.6 + 1.0 * ( 0.5 + 0.5 * sin( 0.8 * t + fc * 3.1 ) );
        float K = gain * ( 0.8 + 0.2 * fc );
        vec2  q0 = vec2( 0.0 );
        float dm = 1e3;
        for ( int i = 0; i <= 56; ++i )
        {
            float om = 0.04 * exp( 0.1 * float( i ) );
            vec2  s = vec2( 0.0, om );
            vec2  den = cmul( cmul( s + vec2( a, 0.0 ), s + vec2( b, 0.0 ) ), s + vec2( d, 0.0 ) );
            vec2  G = cdiv( vec2( K, 0.0 ), den ) * ( 1.0 + 0.0 );
            vec2  q1 = G * sc;
            if ( i > 0 )
            {
                dm = min( dm, sdSeg( p, q0, q1 ) );
                dm = min( dm, sdSeg( p, vec2( q0.x, -q0.y ), vec2( q1.x, -q1.y ) ) );
            }
            q0 = q1;
        }
        vec3 pc = imgLod( p * 0.85 + 0.5, 0.8 );
        pc = mix( vec3( luma( pc ) ), pc, 1.5 );
        float al = 1.0 - smoothstep( 0.002, 0.007, dm );
        col = mix( col, pc * 1.5 + 0.1, al );
    }
    float cr = 1.0 - smoothstep( 0.0, 0.01, abs( length( p - vec2( -1.0 * sc, 0.0 ) ) - 0.02 ) );
    col = mix( col, vec3( 1.0, 0.3, 0.3 ), cr * 0.8 );
    finish( col );
}
