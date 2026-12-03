#version 330 core
/*****************************************************************************\
 *                              TrichomeHairForest.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TRICHOME HAIR FOREST: plant hairs: hairs of different kinds (pointed, star-shaped, glandular) cover a surface;
 *  the photo colours them, and a wind from the side lays them down in waves.
 *
 *  A jittered lattice carries one hair per cell: a single spike, a star of three arms or a stalk with a gland at
 *  the tip; every hair leans with the wind wave that runs across the field.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance     -> the wind wave runs across (integrated)
 *    audioSpread      -> the number of waves in the wind (smoothed)
 *
 *  Knobs: sizeP (the size of the hairs), hueP.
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
    float S = 0.09 + 0.07 * clamp( sizeP, 0.0, 1.0 );
    vec2  g = p / S;
    vec2  gi = floor( g );
    vec3  col = imgLod( p * 0.85 + 0.5, 1.0 ) * 0.4;
    float kw = 2.0 + 3.0 * clamp( audioSpread, 0.0, 1.0 );
    for ( int dy = -1; dy <= 1; ++dy )
        for ( int dx = -1; dx <= 1; ++dx )
        {
            vec2  cj = gi + vec2( float( dx ), float( dy ) );
            vec2  h = hash22( cj );
            vec2  B = ( cj + 0.5 + 0.4 * ( h - 0.5 ) * 2.0 ) * S;
            float wind = sin( kw * B.x - 0.1 * audioAdvance - 0.2 * sceneTime + 1.5 * B.y );
            float typ = hash21( cj + 4.0 );
            float L = S * ( 0.7 + 0.6 * h.x );
            vec2  lean = vec2( 0.45 * wind * L, 0.0 );
            vec3  c = imgLod( B * 0.85 + 0.5, 1.3 );
            c = mix( vec3( luma( c ) ), c, 1.4 );
            float d;
            float w = S * 0.045;
            if ( typ < 0.4 )
            {
                vec2 T = B + vec2( 0.0, L ) + lean;
                d = sdSeg( p, B, T );
            }
            else if ( typ < 0.75 )
            {
                d = 1e3;
                for ( int a = 0; a < 3; ++a )
                {
                    float an = 1.5707963 + 2.0943951 * float( a - 1 ) + 0.3 * wind;
                    d = min( d, sdSeg( p, B, B + 0.8 * L * vec2( cos( an ), sin( an ) ) ) );
                }
            }
            else
            {
                vec2 T = B + vec2( 0.0, 0.8 * L ) + lean;
                d = min( sdSeg( p, B, T ), length( p - T ) - S * 0.07 );
            }
            float al = 1.0 - smoothstep( w * 0.6, w * 1.4, d );
            vec3  hc = c * 1.35;
            if ( typ >= 0.75 )
                hc = mix( hc, vec3( 1.0, 0.8, 0.4 ), 0.35 );
            col = mix( col, hc, al );
        }
    finish( col * 1.1 );
}
