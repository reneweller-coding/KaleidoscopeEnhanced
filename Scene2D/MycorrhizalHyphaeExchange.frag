#version 330 core
/*****************************************************************************\
 *                              MycorrhizalHyphaeExchange.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MYCORRHIZAL HYPHAE EXCHANGE: mycorrhiza: a network of fine fungal threads that exchanges sugar and phosphate
 *  between roots; the photo colours the roots, and pulses of nutrient run on the threads.
 *
 *  A jittered lattice of root nodes is linked by threads to the neighbours on the right, below and on the diagonal;
 *  small bright pulses travel along the threads in both directions.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the rate of the pulses (how many are on their way) and their brightness
 *    audioAdvance -> the pulses run on (integrated)
 *
 *  Knobs: sizeP (the size of the network), hueP.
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float S = 0.1 + 0.08 * clamp( sizeP, 0.0, 1.0 );
    vec2  g = p / S;
    vec2  gi = floor( g );
    vec3  col = imgLod( p * 0.85 + 0.5, 1.5 ) * 0.28;
    float t = 0.1 * audioAdvance + 0.15 * sceneTime;
    float sw = 0.4 + 0.6 * clamp( audioSwell, 0.0, 1.0 );
    for ( int dy = -1; dy <= 1; ++dy )
        for ( int dx = -1; dx <= 1; ++dx )
        {
            vec2 cj = gi + vec2( float( dx ), float( dy ) );
            vec2 h_a = hash22( cj );
            vec2 A = ( cj + 0.5 + 0.42 * ( h_a - 0.5 ) * 2.0 ) * S;
            vec3 c_a = imgLod( A * 0.85 + 0.5, 1.5 );
            c_a = mix( vec3( luma( c_a ) ), c_a, 1.4 );
            float dn = length( p - A ) / S;
            col = mix( col, c_a * 1.4, ( 1.0 - smoothstep( 0.1, 0.16, dn ) ) );
            for ( int e = 0; e < 3; ++e )
            {
                vec2  o = e == 0 ? vec2( 1.0, 0.0 ) : ( e == 1 ? vec2( 0.0, 1.0 ) : vec2( 1.0, 1.0 ) );
                vec2  c_b = cj + o;
                vec2  h_b = hash22( c_b );
                vec2  B = ( c_b + 0.5 + 0.42 * ( h_b - 0.5 ) * 2.0 ) * S;
                float d = sdSeg( p, A, B );
                float th = 0.0025 + 0.002 * hash21( cj + o * 3.0 );
                float line = 1.0 - smoothstep( th * 0.6, th * 1.4, d );
                vec3  c_l = imgLod( 0.5 * ( A + B ) * 0.85 + 0.5, 1.5 );
                col = mix( col, mix( c_l, c_a, 0.4 ) * 0.9 + 0.12, line * 0.85 );
                float s = clamp( dot( p - A, B - A ) / max( dot( B - A, B - A ), 1e-5 ), 0.0, 1.0 );
                float pul = 0.0;
                for ( int k = 0; k < 2; ++k )
                {
                    float pp = fract( t * ( 0.12 + 0.1 * hash21( cj + float( e ) ) ) * ( k == 0 ? 1.0 : -1.0 )
                                      + hash21( cj + float( 10 * k + e ) ) );
                    float ds = ( s - pp ) * length( B - A );
                    pul += exp( -ds * ds / ( 0.0003 + 0.0002 * sw ) ) * line;
                }
                col += vec3( 1.0, 0.95, 0.7 ) * pul * 0.9 * sw;
            }
        }
    finish( col * 1.1 );
}
