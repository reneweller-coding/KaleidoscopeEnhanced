#version 330 core
/*****************************************************************************\
 *                              PlanetaryGearMosaic.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PLANETARY GEAR MOSAIC: a mosaic of planetary gears: a sun wheel, three planets and a ring gear, turning in the
 *  ratio their teeth fix, each wheel with the photo on it at another size; gear teeth run round the wheels' rims.
 *
 *  The ratio follows the harmony (simple ratios, crossing over from one to the next), the whole turning with the
 *  phase of the music.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the gear ratio changes between simple ratios (crossing over)
 *    audioPhase      -> the gears turn (integrated)
 *
 *  Knobs: sizeP (the size of the units), hueP.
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

/**  The picture of one planetary gear unit for a given ratio.
 *
 * @param d     The place relative to the unit's centre. (in)
 * @param cell  The unit's cell, for variety. (in)
 * @param rat   The ratio of the sun's radius to the planets' radius. (in)
 * @param S     The size of the unit. (in)
 *
 * @return
 *   The colour (rgb) and the coverage (a).
 **/
vec4 planetUnit( vec2 d, vec2 cell, float rat, float S )
{
    float beta = 0.15 * audioPhase + 0.04 * sceneTime + 0.9 * hash21( cell ) * 6.2831853;
    float rp = 0.45 * S / ( rat + 2.0 ), rs = rat * rp;
    float rr = rs + 2.0 * rp;
    float sc = 0.42 * S / rr;
    float th_s = -beta * 2.0;
    float car = beta;
    vec3  col = vec3( 0.0 );
    float cov = 0.0;
    float r = length( d );
    vec2  ds = rot2( -th_s ) * d;
    float teeth = 0.5 + 0.5 * cos( 14.0 * atan( d.y, d.x ) + 0.0 );
    if ( r > rr * 0.98 && r < rr * 1.12 + 0.01 * S )
    {
        float th_r = car * 0.0;
        vec2  dq = rot2( -th_r ) * d;
        float tt = 0.5 + 0.5 * cos( 30.0 * atan( dq.y, dq.x ) );
        float ring = smoothstep( rr * 0.98, rr * 1.0, r ) * smoothstep( rr * 1.12, rr * 1.06, r );
        col = imgLod( dq / S * 0.8 + 0.5, 1.0 ) * ( 0.55 + 0.3 * tt );
        cov = ring;
    }
    if ( r < rs )
    {
        float tt = 0.5 + 0.5 * cos( 9.0 * atan( ds.y, ds.x ) );
        col = imgLod( ds / S * 1.5 + 0.5, 0.8 ) * ( 0.7 + 0.3 * tt );
        cov = smoothstep( rs, rs - 0.01 * S, r );
    }
    for ( int k = 0; k < 3; ++k )
    {
        float ak = car + 2.0943951 * float( k );
        vec2  cc = ( rs + rp ) * vec2( cos( ak ), sin( ak ) );
        float thp = -( rs / rp ) * th_s + ( 1.0 + rs / rp ) * car;
        vec2  dp = rot2( -thp ) * ( d - cc );
        float rd = length( dp );
        if ( rd < rp )
        {
            float tt = 0.5 + 0.5 * cos( 7.0 * atan( dp.y, dp.x ) );
            col = imgLod( dp / ( rp * 2.0 ) * 0.6 + 0.5 + 0.15 * float( k ), 0.8 ) * ( 0.8 + 0.25 * tt );
            cov = smoothstep( rp, rp - 0.01 * S, rd );
        }
    }
    return vec4( col, cov );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float S = 0.62 - 0.22 * clamp( sizeP, 0.0, 1.0 );
    vec2  cell = floor( p / S + 0.5 );
    vec2  d = p - cell * S;
    float rk = 1.0 + 2.0 * ( 0.5 + 0.5 * sin( 0.45 * audioHarmAdvance ) );
    float r0 = floor( rk );
    vec4  u0 = planetUnit( d, cell, r0, S ), u1 = planetUnit( d, cell, r0 + 1.0, S );
    float ff = smoothstep( 0.0, 1.0, fract( rk ) );
    vec4  u = mix( u0, u1, ff );
    vec3  bg = vec3( 0.04 ) + 0.1 * imgLod( p * 0.8 + 0.5, 4.0 );
    finish( mix( bg, u.rgb * 1.15, u.a ) );
}
