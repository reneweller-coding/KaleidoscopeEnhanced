#version 330 core
/*****************************************************************************\
 *                              JammingForceChains.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  JAMMING FORCE CHAINS: jammed granular matter: forces run in chains through packings, visible as bright branches
 *  (by photoelasticity); the photo lies as the grains, and the chains shift.
 *
 *  A jittered lattice of round grains in the photo's colours; between touching grains the contact lines light up
 *  where a ridge field (the load) is strong, and the field slowly changes.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the load: more contacts light up and brighter
 *    audioAdvance -> the chains shift (integrated)
 *
 *  Knobs: sizeP (the size of the grains), hueP.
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
/**  Smooth 2D value noise, 0..1.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The noise value, 0..1.
 **/
float valueNoise2( vec2 p )
{
    vec2 i = floor( p ), f = fract( p );
    f = f * f * ( 3.0 - 2.0 * f );
    return mix( mix( hash21( i ), hash21( i + vec2( 1.0, 0.0 ) ), f.x ),
                mix( hash21( i + vec2( 0.0, 1.0 ) ), hash21( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}
/**  Fractal noise: octaves of value noise.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The fractal noise value, about 0..1.
 **/
float fbm( vec2 p )
{
    float v = 0.0, a = 0.5;
    for ( int i = 0; i < 5; ++i )
    {
        v += a * valueNoise2( p );
        p = mat2( 1.6, 1.2, -1.2, 1.6 ) * p + 2.3;
        a *= 0.5;
    }
    return v;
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

/**  A ridge field (the load) from two octaves of absolute noise.
 *
 * @param q  The point. (in)
 * @param t  The time. (in)
 *
 * @return
 *   The ridge value 0..1.
 **/
float ridgeF( vec2 q, float t )
{
    float a = abs( fbm( q * 3.0 + vec2( 0.0, 0.03 * t ) ) - 0.5 ) * 2.0;
    float b = abs( fbm( q * 6.5 + vec2( 4.0, -0.04 * t ) ) - 0.5 ) * 2.0;
    return 1.0 - min( a, b * 1.2 );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float S = 0.06 + 0.04 * clamp( sizeP, 0.0, 1.0 );
    vec2  q = p / S;
    float row = floor( q.y / 0.866 );
    vec2  g = vec2( q.x + 0.5 * mod( row, 2.0 ), q.y / 0.866 );
    vec2  gi = floor( g );
    float t = 0.5 * audioAdvance + 0.5 * sceneTime;
    float load = 0.4 + 0.5 * clamp( audioSwell, 0.0, 1.0 );
    vec3  col = vec3( 0.03, 0.03, 0.04 );
    for ( int dy = -1; dy <= 1; ++dy )
        for ( int dx = -1; dx <= 1; ++dx )
        {
            vec2  cj = gi + vec2( float( dx ), float( dy ) );
            vec2  h = hash22( cj );
            vec2  Cj = vec2( ( cj.x - 0.5 * mod( cj.y, 2.0 ) + 0.5 + 0.18 * ( h.x - 0.5 ) * 2.0 ),
                             ( cj.y + 0.5 + 0.18 * ( h.y - 0.5 ) * 2.0 ) * 0.866 )
                       * S;
            float d = length( p - Cj ) / ( S * 0.46 );
            float inside = 1.0 - smoothstep( 0.92, 1.0, d );
            vec3  c = imgLod( Cj * 0.85 + 0.5, 1.2 );
            c = mix( vec3( luma( c ) ), c, 1.3 );
            vec2  lp = ( p - Cj ) / ( S * 0.46 );
            float lit = 0.5
                        + 0.5
                              * clamp( dot( normalize( vec3( lp, sqrt( max( 1.0 - dot( lp, lp ), 0.0 ) ) ) ),
                                            normalize( vec3( -0.4, 0.5, 0.8 ) ) ),
                                       0.0, 1.0 );
            col = mix( col, c * lit * 0.8, inside );
            for ( int e = 0; e < 3; ++e )
            {
                vec2  o = e == 0 ? vec2( 1.0, 0.0 ) : ( e == 1 ? vec2( 0.5, 1.0 ) : vec2( -0.5, 1.0 ) );
                vec2  cn = cj + o;
                vec2  hn = hash22( cn );
                vec2  Cn = vec2( ( cn.x - 0.5 * mod( cn.y, 2.0 ) + 0.5 + 0.18 * ( hn.x - 0.5 ) * 2.0 ),
                                 ( cn.y + 0.5 + 0.18 * ( hn.y - 0.5 ) * 2.0 ) * 0.866 )
                           * S;
                vec2  mid = 0.5 * ( Cj + Cn );
                float rg = ridgeF( mid, t );
                float on = smoothstep( 1.0 - load * 0.55, 1.0 - load * 0.55 + 0.12, rg );
                float dl = sdSeg( p, Cj, Cn );
                float line = ( 1.0 - smoothstep( S * 0.012, S * 0.045, dl ) ) * on;
                col += vec3( 1.0, 0.85, 0.55 ) * line * 1.1;
            }
        }
    finish( col * 1.1 );
}
