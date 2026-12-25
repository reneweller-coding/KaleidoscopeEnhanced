#version 330 core
/*****************************************************************************\
 *                              SphericalHarmonicBloom.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SPHERICAL HARMONIC BLOOM: a sphere whose radius swells with a spherical harmonic Y_lm -- lobes and petals in
 *  rings and segments, like a blooming flower or a mode of a vibrating drop -- seen close up so it fills the frame,
 *  turning slowly, its petals breathing in and out.
 *
 *  Each lobe wears the photo; the nodal lines between them are dark grooves.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> each change of harmony moves to another mode (l, m), the old petals melting into the new
 *    audioSwell      -> the petals' depth
 *    audioPhase      -> the bloom turns (integrated)
 *    audioKick       -> the petal tips flash (light)
 *
 *  Knobs: degreeP (the base degree l), depthP (the base petal depth), photoP (photo share), hueP.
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
uniform float audioChromaHue;   ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                                ///< 0..1 level.
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).

uniform float degreeP; ///< Degree knob: the base degree l, 0..1.
uniform float depthP;  ///< Depth knob, 0..1.
uniform float photoP;  ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
/**  The house palette: a colour of the photo on an arc that turns with the music's hue.
 *
 * @param t  Position on the palette arc, 0..1 for one turn. (in)
 *
 * @return
 *   The palette colour (RGB).
 **/
vec3 imgPalette( float t )
{
    float ang = audioChromaHue + audioAdvance * 0.04 + t * 6.2831853;
    float rad = 0.16 + 0.08 * sin( audioAdvance * 0.013 );
    // the photo at a coarse mip (~64 texels): the point drifts with the key, and at full detail every fine line it
    // crossed flashed the palette for a few frames (the jump screening of 02.12.2026)
    vec3  pc = imgLod( clamp( vec2( 0.5 ) + rad * vec2( cos( ang ), sin( ang ) ), 0.0, 1.0 ), 4.0 );
    float pg = dot( pc, vec3( 0.333 ) );
    return mix( vec3( pg ), pc, 0.55 + 0.45 * audioValence );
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

/**  A real spherical-harmonic-like pattern of degree l and order m: the associated Legendre function's shape (sin^m
 * theta times a Legendre-like polynomial in cos theta) times cos(m phi).
 *
 * @param d  The direction (unit). (in)
 * @param l  The degree. (in)
 * @param m  The order, 0..l. (in)
 *
 * @return
 *   The harmonic's value, about -1..1.
 **/
float harmonic( vec3 d, float l, float m )
{
    float ct = d.y, st = sqrt( max( 1.0 - ct * ct, 0.0 ) );
    float ph = atan( d.z, d.x );
    // the latitude part: sin^m and l - m zeros along the meridian (a Chebyshev-like stand-in for P_l^m)
    float lat = pow( st, m ) * cos( ( l - m ) * acos( clamp( ct, -1.0, 1.0 ) ) );
    return lat * cos( m * ph );
}
/**  The bloom's signed distance (approximate): a unit sphere swollen by the harmonic.
 *
 * @param q    The point. (in)
 * @param l    The degree. (in)
 * @param m    The order. (in)
 * @param amp  The petals' depth. (in)
 *
 * @return
 *   The distance estimate.
 **/
float bloomSdf( vec3 q, float l, float m, float amp )
{
    float r = length( q );
    return ( r - 1.0 - amp * harmonic( q / max( r, 1e-4 ), l, m ) ) * 0.5;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float h = max( audioHarmAdvance, 0.0 );
    float l0 = 3.0 + floor( clamp( degreeP, 0.0, 0.999 ) * 3.0 );
    float s0 = floor( h ), g = smoothstep( 0.2, 0.8, fract( h ) );
    float l_a = l0 + mod( s0, 3.0 ), m_a = mod( s0 * 2.0, l_a + 1.0 );
    float l_b = l0 + mod( s0 + 1.0, 3.0 ), m_b = mod( ( s0 + 1.0 ) * 2.0, l_b + 1.0 );
    float amp = ( 0.15 + 0.25 * clamp( depthP, 0.0, 1.0 ) ) * ( 0.7 + 0.5 * clamp( audioSwell, 0.0, 1.0 ) )
                * ( 0.85 + 0.15 * sin( 1.3 * sceneTime ) );
    float spin = 0.06 * audioPhase + 0.05 * sceneTime;
    mat2  r1 = rot2( spin ), r2 = rot2( 0.4 * sin( 0.07 * sceneTime ) );
    vec3  ro = vec3( 0.0, 0.0, 2.15 ), rd = normalize( vec3( p, -1.2 ) );
    float t = 0.0, dist = 1.0;
    vec3  q = ro;
    for ( int i = 0; i < 70; ++i )
    {
        q = ro + rd * t;
        vec3 qr = q;
        qr.xz = r1 * qr.xz;
        qr.yz = r2 * qr.yz;
        dist = mix( bloomSdf( qr, l_a, m_a, amp ), bloomSdf( qr, l_b, m_b, amp ), g );
        if ( dist < 0.001 || t > 5.0 )
            break;
        t += dist;
    }
    vec3 col;
    if ( dist < 0.01 )
    {
        vec3 qr = q;
        qr.xz = r1 * qr.xz;
        qr.yz = r2 * qr.yz;
        vec3  d = normalize( qr );
        float hv = mix( harmonic( d, l_a, m_a ), harmonic( d, l_b, m_b ), g );
        // the normal by finite differences of the field
        vec2 e = vec2( 0.003, 0.0 );
        vec3 nrm = normalize(
            vec3( mix( bloomSdf( qr + e.xyy, l_a, m_a, amp ), bloomSdf( qr + e.xyy, l_b, m_b, amp ), g )
                      - mix( bloomSdf( qr - e.xyy, l_a, m_a, amp ), bloomSdf( qr - e.xyy, l_b, m_b, amp ), g ),
                  mix( bloomSdf( qr + e.yxy, l_a, m_a, amp ), bloomSdf( qr + e.yxy, l_b, m_b, amp ), g )
                      - mix( bloomSdf( qr - e.yxy, l_a, m_a, amp ), bloomSdf( qr - e.yxy, l_b, m_b, amp ), g ),
                  mix( bloomSdf( qr + e.yyx, l_a, m_a, amp ), bloomSdf( qr + e.yyx, l_b, m_b, amp ), g )
                      - mix( bloomSdf( qr - e.yyx, l_a, m_a, amp ), bloomSdf( qr - e.yyx, l_b, m_b, amp ), g ) ) );
        vec2  uv = vec2( atan( d.z, d.x ) / 3.14159265, 0.5 * d.y ) + 0.5; // the photo there and back: it closes behind
        vec3  photo = imgLod( uv, 0.5 );
        vec3  tone = imgPalette( 0.5 + 0.4 * hv + 0.03 * audioPhase );
        float light = 0.35 + 0.65 * max( dot( nrm, normalize( vec3( 0.4, 0.6, 0.8 ) ) ), 0.0 );
        float groove = smoothstep( 0.0, 0.12, abs( hv ) );
        col = mix( tone * 1.2, photo * 1.3, 0.35 + 0.5 * clamp( photoP, 0.0, 1.0 ) ) * light * ( 0.35 + 0.65 * groove );
        col += mix( tone, vec3( 1.0 ), 0.5 ) * smoothstep( 0.7, 1.0, abs( hv ) ) * 0.3
               * ( 0.4 + clamp( audioKick, 0.0, 1.0 ) );
    }
    else
    {
        col = imgLod( p * 0.7 + 0.5, 2.0 ) * 0.15;
    }
    finish( col );
}
