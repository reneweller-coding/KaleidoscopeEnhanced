#version 330 core
/*****************************************************************************\
 *                              NeutronStarMagnetarBurst.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  NEUTRON STAR MAGNETAR BURST: 100% viewport-filling extreme close-up of a hyper-magnetic neutron star (10^15
 *  Gauss).
 *
 *  Starquake crust fault fractures, blinding Cherenkov radiation bursts, relativistic pair-plasma fountains,
 *  twisted dipolar magnetic flux tubes, and gravitational synchrotron lensing.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float audioPhase;        ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioAdvance;      ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                 ///< backwards).
uniform float audioSwell;        ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioLevel;        ///< Overall loudness, 0..1.
uniform float audioKick;         ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioCentroid;     ///< Spectral centroid (brightness of the sound), 0..1.
uniform float audioValence;      ///< Mood valence: 0 dark .. 1 bright.
uniform float audioSubBass;      ///< Sub-bass band level, 0..1.
uniform float audioBass;         ///< Bass band level, 0..1.
uniform float audioMid;          ///< Mid band level, 0..1.
uniform float audioHigh;         ///< High band level, 0..1.
uniform float audioFlux;         ///< Spectral flux (how fast the spectrum changes), 0..1.
uniform float audioChromaHue;    ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioSpectrum[32]; ///< Spectrum bands, 0..1.

uniform float magnetP; ///< Magnet knob, 0.5..2.2.
uniform float burstP;  ///< Burst knob, 0.5..2.2.
uniform float speedP;  ///< Speed knob, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

/**  The photo at a coordinate: the cross-fade of tex0 and tex1.
 *
 * @param uv  Coordinate in the photo, 0..1. (in)
 *
 * @return
 *   The cross-faded photo colour (RGB).
 **/
vec3 img( vec2 uv )
{
    return ( interpolation * texture( tex0, uv ) + ( 1.0 - interpolation ) * texture( tex1, uv ) ).rgb;
}


/**  IMG-PALETTE (house standard): colours come from a rotating arc in the CURRENT slideshow image, so every
 * activation inherits a fresh palette from the photos; the arc follows the musical key (audioChromaHue is circular-
 * slewed = jump-free) with a slow advance drift, valence shapes saturation.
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
    vec2  puv = clamp( vec2( 0.5 ) + rad * vec2( cos( ang ), sin( ang ) ), 0.0, 1.0 );
    vec3  pc = ( interpolation * textureLod( tex0, puv, 4.0 ) + ( 1.0 - interpolation ) * textureLod( tex1, puv, 4.0 ) )
                   .rgb;
    float pg = dot( pc, vec3( 0.333 ) );
    return mix( vec3( pg ), pc, 0.55 + 0.45 * audioValence );
}


/**  House tint: bend a colour toward the photo palette while keeping its luminance -- the identity look survives,
 * only the hue follows the photos.
 *
 * @param c  The colour. (in)
 * @param t  Position on the palette, 0..1. (in)
 * @param k  Strength of the tint, 0..1. (in)
 *
 * @return
 *   The tinted colour.
 **/
vec3 palTint( vec3 c, float t, float k )
{
    vec3 tp = imgPalette( t );
    tp *= dot( c, vec3( 0.3333 ) ) / max( dot( tp, vec3( 0.3333 ) ), 1e-3 );
    return mix( c, tp, k );
}
/**  Rotates a colour's hue by an angle (about the grey axis).
 *
 * @param c  The colour. (in)
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The colour with its hue turned.
 **/
vec3 hueRot( vec3 c, float a )
{
    vec3  k = vec3( 0.57735026919 );
    float cs = cos( a ), sn = sin( a );
    return c * cs + cross( k, c ) * sn + k * dot( k, c ) * ( 1.0 - cs );
}

/**  Pseudo-random number 0..1 from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash21( vec2 p )
{
    p = fract( p * vec2( 234.34, 435.345 ) );
    p += dot( p, p + 34.23 );
    return fract( p.x * p.y );
}

/**  Voronoi crust fracture plates
 *
 * @param p           The point. (in)
 * @param cellCenter  Receives the centre. (out)
 *
 * @return
 *   The distance to the nearest plate centre.
 **/
float crustFracture( vec2 p, out vec2 cellCenter )
{
    vec2  n = floor( p );
    vec2  f = fract( p );
    float m = 8.0;
    vec2  m_center = vec2( 0.0 );
    for ( int j = -1; j <= 1; ++j )
    {
        for ( int i = -1; i <= 1; ++i )
        {
            vec2  g = vec2( float( i ), float( j ) );
            vec2  o = vec2( hash21( n + g ), hash21( n + g + vec2( 13.1, 7.3 ) ) );
            vec2  r = g + o - f;
            float d = dot( r, r );
            if ( d < m )
            {
                m = d;
                m_center = n + g + o;
            }
        }
    }
    cellCenter = m_center;
    return sqrt( m );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float mag = ( magnetP > 0.0 ) ? magnetP : 1.0;
    float brs = ( burstP > 0.0 ) ? burstP : 1.0;
    float spd = ( speedP > 0.0 ) ? speedP : 1.0;
    float hue = ( hueP > 0.0 ) ? hueP : 0.0;

    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;

    // Curved horizon & curved magnetic field lines
    float r = length( uv );
    float angle = atan( uv.y, uv.x );

    // Dynamic magnetic flux twist
    float t = time * 0.3 * spd + audioAdvance * 0.15;
    vec2  warped_uv = uv * ( 1.8 + 0.4 * sin( t * 0.5 ) );

    // Magnetic dipole field line curvature
    float b_dipole = ( warped_uv.x * warped_uv.x - 2.0 * warped_uv.y * warped_uv.y ) / pow( r + 0.1, 2.5 );
    warped_uv += vec2( -warped_uv.y, warped_uv.x ) * ( b_dipole * 0.08 * mag );

    // Crust fracture plate simulation
    vec2  cellCenter;
    float fracture_dist = crustFracture( warped_uv * 4.5, cellCenter );
    float fault_line = smoothstep( 0.08, 0.0, fracture_dist );

    // Starquake pulse triggered by audioKick & low bass
    float starquake = sin( length( warped_uv ) * 15.0 - time * 8.0 );
    float quake_flash = exp( -abs( starquake ) * 5.0 ) * ( audioKick * 2.5 + audioSubBass * 1.5 ) * brs;

    // Relativistic magnetic flux loops (arching over the crust)
    float loop_y = sin( warped_uv.x * 6.0 + t * 2.0 ) * cos( warped_uv.y * 4.0 - t );
    float flux_tube = exp( -abs( loop_y ) * 15.0 ) * ( 0.8 + 0.8 * audioHigh );

    // Photo projection on neutron crust plates
    vec2 crust_uv = cellCenter * 0.15 + warped_uv * 0.3;
    vec3 photo_crust = img( 1.0 - abs( fract( 0.5 * ( crust_uv ) ) * 2.0 - 1.0 ) );

    // Neutron star crust colors: Ultra-dense metallic chrome + glowing mantle faults
    vec3 crust_base = palTint( mix( vec3( 0.05, 0.06, 0.09 ), vec3( 0.12, 0.15, 0.22 ), photo_crust.r ),
                               0.40 * photo_crust.r, 0.20 );

    // Glowing fault lines: Blinding blue-white Cherenkov radiation + ultra-hot cyan
    vec3 cherenkov_col = vec3( 0.3, 0.7, 1.0 ) * 2.5 + vec3( 1.0 ) * 1.5;
    vec3 pair_plasma_col = vec3( 1.0, 0.2, 0.7 ) * 2.0;

    vec3 col = crust_base * ( 1.0 - fault_line * 0.8 ) + photo_crust * 0.4;
    col += cherenkov_col * fault_line * ( 1.2 + 2.0 * quake_flash );
    col += mix( cherenkov_col, pair_plasma_col, sin( t + b_dipole ) * 0.5 + 0.5 ) * flux_tube * mag;

    // Relativistic gamma-ray burst shockwave covering 100% of viewport
    float shock_ring = exp( -abs( r - fract( time * 0.6 ) * 1.6 ) * 8.0 ) * smoothstep( 0.0, 0.15, fract( time * 0.6 ) )
                       * ( 1.0 - smoothstep( 0.85, 1.0, fract( time * 0.6 ) ) ) * audioKick * 2.0;
    col += vec3( 0.9, 0.95, 1.0 ) * shock_ring;

    // Polar magnetic beacon synchrotron sweep
    float beacon = pow( max( sin( angle * 2.0 + t * 4.0 ), 0.0 ), 12.0 ) * ( 0.5 + 1.5 * audioMid );
    col += vec3( 0.4, 0.8, 1.0 ) * beacon * ( 0.8 + 0.5 * audioLevel );

    col = hueRot( col, hue );                   // chromaHue handled inside imgPalette
    col = pow( max( col, 0.0 ), vec3( 0.85 ) ); // Contrast boost
    col += vec3( 0.03, 0.02, 0.06 ) * audioSwell;

    // Highlights x0.5 before the clamp (17.10.2026): 11 % of the frame was bright, colourless and flat -- values
    // above 1 clipped to one plateau, which the soft knee and the auto exposure turned into a flat grey.  The
    // auto exposure lifts the frame back; the highlights keep their gradation.
    const float HiK = 0.5;
    fragColor = vec4( col * HiK, 1.0 );
}
