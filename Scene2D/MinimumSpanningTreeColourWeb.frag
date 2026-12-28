#version 330 core
/*****************************************************************************\
 *                              MinimumSpanningTreeColourWeb.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MINIMUM SPANNING TREE COLOUR WEB: the minimal spanning tree: points from the photo are joined by edges so that
 *  the total length is minimal, colour distance counting as length; the picture shows a net of lines in the photo's
 *  colours that rebuilds as the points wander.
 *
 *  Every point on a jittered lattice joins the one of its four forward neighbours whose colour is nearest, so the
 *  lines follow areas of one colour and break at colour edges.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSpread  -> the number of points (the size of the lattice) (smoothed)
 *    audioAdvance -> the points wander (integrated)
 *
 *  Knobs: sizeP (the size of the lattice), hueP.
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
uniform float audioChromaHue; ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                              ///< 0..1 level.
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSpread;    ///< Spectral spread, 0..1 (0 a single tone .. 1 the whole range).

uniform float sizeP; ///< Size knob, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
/**  The photo's picture at a place with its light and shade drawn apart and its colours further from grey: about 1 on
 * the mean.
 *
 * @param uv   Coordinate in the photo. (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The colour, about 1 on the mean.
 *
 * A material: multiplied with a light, or as it is.
 **/
vec3 richOf( vec2 uv, float lod )
{
    vec3  c = imgLod( uv, lod );
    float l = max( luma( c ), 0.004 ), x = log2( l / max( luma( imgLod( vec2( 0.5 ), 9.0 ) ), 0.04 ) );
    c = c / l * exp2( 1.5 * x / ( 1.0 + 0.22 * abs( x ) ) );
    return max( mix( vec3( luma( c ) ), c, 1.4 ), 0.0 );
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

/**  The place of a wandering point on the jittered lattice.
 *
 * @param cj  The lattice cell. (in)
 * @param S   The cell size. (in)
 * @param t   The time. (in)
 *
 * @return
 *   The position.
 **/
vec2 pt( vec2 cj, float S, float t )
{
    vec2 h = hash22( cj );
    return ( cj + 0.5 + 0.38 * ( h - 0.5 ) * 2.0
             + 0.2 * vec2( sin( t * ( 0.7 + h.x ) + 6.28 * h.y ), cos( t * ( 0.6 + h.y ) + 6.28 * h.x ) ) )
           * S;
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float S = ( 0.08 + 0.07 * clamp( sizeP, 0.0, 1.0 ) ) * ( 1.0 + 0.25 * clamp( audioSpread, 0.0, 1.0 ) );
    vec2  g = p / S;
    vec2  gi = floor( g );
    float t = 0.03 * audioAdvance + 0.04 * sceneTime;
    vec3  col = richOf( p * 0.85 + 0.5, 3.0 ) * 0.25;
    for ( int dy = -2; dy <= 1; ++dy )
        for ( int dx = -2; dx <= 2; ++dx )
        {
            vec2  cj = gi + vec2( float( dx ), float( dy ) );
            vec2  A = pt( cj, S, t );
            vec3  c_a = richOf( A * 0.85 + 0.5, 4.6 );
            float best_c = 1e3;
            vec2  best_b = A;
            vec3  best_col = c_a;
            for ( int e = 0; e < 4; ++e )
            {
                vec2  o = e == 0 ? vec2( 1.0, 0.0 )
                                 : ( e == 1 ? vec2( 1.0, 1.0 ) : ( e == 2 ? vec2( 0.0, 1.0 ) : vec2( -1.0, 1.0 ) ) );
                vec2  B = pt( cj + o, S, t );
                vec3  c_b = richOf( B * 0.85 + 0.5, 4.6 );
                float cost = length( B - A ) / S + 3.0 * length( c_b - c_a );
                if ( cost < best_c )
                {
                    best_c = cost;
                    best_b = B;
                    best_col = c_b;
                }
            }
            float d = sdSeg( p, A, best_b );
            float line = 1.0 - smoothstep( S * 0.012, S * 0.032, d );
            vec3  lc = mix( c_a, best_col,
                            clamp( dot( p - A, best_b - A ) / max( dot( best_b - A, best_b - A ), 1e-5 ), 0.0, 1.0 ) );
            lc = mix( vec3( luma( lc ) ), lc, 1.5 );
            col = mix( col, lc * 1.6 + 0.1, line );
            float dn = length( p - A );
            col = mix( col, c_a * 1.7, 1.0 - smoothstep( S * 0.045, S * 0.06, dn ) );
        }
    finish( col );
}
