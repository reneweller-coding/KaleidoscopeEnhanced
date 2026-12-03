#version 330 core
/*****************************************************************************\
 *                              EuclidAlgorithmSquares.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  EUCLID ALGORITHM SQUARES: a rectangle with the side ratio x cut into squares by Euclid's algorithm -- the
 *  largest square off one end, then the largest off what is left, and so on -- until the ratio is a fraction in
 *  lowest terms; each square carries the photo.
 *
 *  The ratio x glides from rational to rational with the chords of the music (the intervals' ratios of three to
 *  two, four to three, five to four) and passes the golden section, where the squares wind into the eternal spiral.
 *  The squares change continuously: the little new squares that arise are born at nothing.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the ratio x glides through the intervals and the golden section
 *    audioSwell      -> the light on the squares
 *
 *  Knobs: sizeP (the size of the rectangle), hueP.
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
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).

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
    float asp = resolution.x / resolution.y;
    float hr = 0.82 + 0.17 * clamp( sizeP, 0.0, 1.0 );
    float ratio = 1.2 + 0.78 * ( 0.5 + 0.5 * sin( 0.45 * audioHarmAdvance + 0.01 * sceneTime ) );
    float wr = min( hr * ratio, 0.98 * asp );
    vec2  lo = vec2( -0.5 * wr, -0.5 * hr );
    vec2  sz = vec2( wr, hr );
    vec3  col = imgLod( p * 0.8 + 0.5, 4.0 ) * 0.2;
    float idx = 0.0;
    float found = 0.0;
    vec2  qs = vec2( 0.0 );
    float side = 1.0;
    for ( int i = 0; i < 14; ++i )
    {
        float fi = float( i );
        float s = min( sz.x, sz.y );
        vec2  sq = lo;
        vec2  sq_size = vec2( s );
        bool  horiz = sz.x >= sz.y;
        float par = mod( fi, 4.0 );
        vec2  slo = lo;
        if ( horiz )
        {
            if ( par > 1.5 )
                slo.x = lo.x + sz.x - s;
        }
        else
        {
            if ( par > 1.5 )
                slo.y = lo.y + sz.y - s;
        }
        if ( all( greaterThanEqual( p, slo ) ) && all( lessThan( p, slo + vec2( s ) ) ) )
        {
            found = 1.0;
            idx = fi;
            qs = ( p - slo ) / s;
            side = s;
            break;
        }
        if ( horiz )
        {
            if ( par > 1.5 )
            {
                sz.x -= s;
            }
            else
            {
                lo.x += s;
                sz.x -= s;
            }
        }
        else
        {
            if ( par > 1.5 )
            {
                sz.y -= s;
            }
            else
            {
                lo.y += s;
                sz.y -= s;
            }
        }
        if ( min( sz.x, sz.y ) < 0.004 )
            break;
    }
    if ( found > 0.5 )
    {
        vec2  uv = 0.1 + 0.8 * ( idx > 0.5 && mod( idx, 2.0 ) > 0.5 ? qs.yx : qs )
                   + 0.05 * vec2( sin( idx ), cos( 1.7 * idx ) );
        vec3  c = imgLod( uv, 0.6 + 2.0 * clamp( 0.1 - side * 0.5, 0.0, 1.0 ) );
        float edge = smoothstep( 0.0, 0.012 / max( side, 0.02 ),
                                 min( min( qs.x, 1.0 - qs.x ), min( qs.y, 1.0 - qs.y ) ) );
        col = c * ( 0.6 + 0.4 * edge ) * ( 0.85 + 0.3 * clamp( audioSwell, 0.0, 1.0 ) ) * 1.1;
    }
    finish( col );
}
