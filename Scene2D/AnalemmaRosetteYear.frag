#version 330 core
/*****************************************************************************\
 *                              AnalemmaRosetteYear.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ANALEMMA ROSETTE YEAR: the analemma: the figure of eight that the sun draws over a year at the same hour of the
 *  day; the picture shows many figures of eight, shifted and turned, in a lattice of rosettes, with the photo as
 *  the sky.
 *
 *  Twenty-four lemniscates of Gerono stand on a ring, each turned outwards, and the ring turns slowly; every figure
 *  is drawn as a fine line in the photo's colour with a bright dot that runs round it.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the number of figures in force glides (integrated)
 *    audioAdvance     -> the rosette turns and the dots run round (integrated)
 *
 *  Knobs: sizeP (the size of the figures), hueP.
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
/**  2D rotation matrix.
 *
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The rotation matrix.
 **/
mat2 rot2( float a )
{
    float c = cos( a ), s = sin( a );
    return mat2( c, -s, s, c );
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
    float rot = 0.02 * audioAdvance + 0.015 * sceneTime;
    float S = 0.12 + 0.12 * clamp( sizeP, 0.0, 1.0 );
    float R0 = 0.28 + 0.06 * sin( 0.04 * audioHarmAdvance + 0.02 * sceneTime );
    vec3  col = imgLod( p * 0.85 + 0.5, 1.8 ) * 0.25;
    float cnt = 14.0 + 10.0 * ( 0.5 + 0.5 * sin( 0.05 * audioHarmAdvance ) );
    for ( int k = 0; k < 24; ++k )
    {
        float fk = float( k );
        float on = clamp( cnt - fk, 0.0, 1.0 );
        if ( on <= 0.0 )
            continue;
        float a = 6.2831853 * fk / cnt + rot;
        vec2  cen = R0 * vec2( cos( a ), sin( a ) );
        vec2  q = rot2( -a ) * ( p - cen ) / S;
        float F = q.x * q.x * q.x * q.x - q.x * q.x + q.y * q.y * 2.0;
        vec2  gr = vec2( 4.0 * q.x * q.x * q.x - 2.0 * q.x, 4.0 * q.y );
        float d = abs( F ) / max( length( gr ), 1e-3 ) * S;
        float line = 1.0 - smoothstep( 0.002, 0.007, d );
        float tp = 0.4 * audioAdvance * 0.1 + 0.2 * sceneTime + fk;
        vec2  dot_ = S * vec2( sin( tp ), 0.5 * sin( 2.0 * tp ) * 0.7071 );
        float dd = length( q * S - dot_ );
        float bl = exp( -dd * dd / 0.00012 );
        vec3  c = imgLod( cen * 0.85 + 0.5, 1.0 );
        c = mix( vec3( luma( c ) ), c, 1.5 ) * 1.5 + 0.1;
        col = mix( col, c, line * 0.9 * on );
        col += vec3( 1.0, 0.9, 0.6 ) * bl * on * 0.8;
    }
    finish( col );
}
