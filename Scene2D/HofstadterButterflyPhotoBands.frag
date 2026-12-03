#version 330 core
/*****************************************************************************\
 *                              HofstadterButterflyPhotoBands.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  HOFSTADTER BUTTERFLY PHOTO BANDS: Hofstadter's butterfly: the spectrum of electrons in a lattice at rational
 *  magnetic flux, a fractal of bands and gaps; the picture shows the butterfly of bands in the photo's colours, and
 *  the flux wanders through the rationals.
 *
 *  For every pixel the nearest rational p/q (q up to sixteen) is taken, and the band is drawn where the trace of
 *  the transfer matrices of Harper's equation lies in the allowed range; the photo colours the bands.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the flux window wanders through the rationals (integrated)
 *    audioSpread      -> the resolution (the largest denominator) (smoothed)
 *
 *  Knobs: sizeP (the width of the flux window), hueP.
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
uniform float audioSpread;      ///< Spectral spread, 0..1.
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

/**  The trace of the product of the transfer matrices of Harper's equation for the flux p/q at an energy.
 *
 * @param E  The energy. (in)
 * @param p  The numerator of the flux. (in)
 * @param q  The denominator of the flux. (in)
 *
 * @return
 *   The trace in x.
 **/
vec2 harper( float E, float p, float q )
{
    vec2 u0 = vec2( 1.0, 0.0 );
    vec2 v0 = vec2( 0.0, 1.0 );
    vec2 U = u0;
    vec2 V = v0;
    for ( int n = 0; n < 17; ++n )
    {
        if ( float( n ) >= q )
            break;
        float v = E - 2.0 * cos( 6.2831853 * p / q * float( n ) );
        vec2  n_u = vec2( v * U.x - U.y, U.x );
        vec2  n_v = vec2( v * V.x - V.y, V.x );
        U = n_u;
        V = n_v;
    }
    return vec2( U.x + V.y, 0.0 );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float asp = resolution.x / resolution.y;
    float wd = 0.35 + 0.45 * clamp( sizeP, 0.0, 1.0 );
    float ac = 0.5 + 0.35 * sin( 0.03 * audioHarmAdvance + 0.015 * sceneTime );
    float alpha = clamp( ac + p.x / asp * wd, 0.0, 1.0 );
    float E = p.y * 8.4;
    // The largest denominator follows the spread; the picture blends between the best fluxes with denominators up
    // to floor(Q) and up to one more, by Q's fraction -- until 02.12.2026 a column switched to a new flux in a frame
    // whenever Q crossed a whole number (the jump screening of that day).
    float Q = 6.0 + 10.0 * clamp( audioSpread, 0.0, 1.0 );
    float qa = min( floor( Q ), 15.0 );
    float f_q = smoothstep( 0.0, 1.0, clamp( Q - qa, 0.0, 1.0 ) );
    float best_d = 9.0;
    float best_p = 0.0;
    float best_q = 1.0;
    float next_d = 9.0;
    float next_p = 0.0;
    float next_q = 1.0;
    for ( int q = 1; q <= 16; ++q )
    {
        float fq = float( q );
        if ( fq > qa + 1.0 )
            break;
        float pp = floor( alpha * fq + 0.5 );
        float dd = abs( alpha - pp / fq );
        if ( fq <= qa && dd < best_d - 1e-5 )
        {
            best_d = dd;
            best_p = pp;
            best_q = fq;
        }
        if ( dd < next_d - 1e-5 )
        {
            next_d = dd;
            next_p = pp;
            next_q = fq;
        }
    }
    float best_a = 1.0 - smoothstep( 3.8, 4.15, abs( harper( E, best_p, best_q ).x ) );
    float best_b = 1.0 - smoothstep( 3.8, 4.15, abs( harper( E, next_p, next_q ).x ) );
    vec3  c = imgLod( vec2( alpha, p.y + 0.5 ) * 0.85 + 0.075, 0.8 );
    c = mix( vec3( luma( c ) ), c, 1.45 );
    float br = mix( best_a * ( 0.55 + 0.7 * ( 1.0 - best_q / 17.0 ) ),
                    best_b * ( 0.55 + 0.7 * ( 1.0 - next_q / 17.0 ) ), f_q );
    vec3  bg = imgLod( p * 0.85 + 0.5, 2.5 ) * 0.08 + vec3( 0.01, 0.01, 0.025 );
    vec3  col = bg + c * br * 1.5;
    finish( col );
}
