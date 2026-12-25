#version 330 core
/*****************************************************************************\
 *                              MetamorphicLavaVortex.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  METAMORPHIC LAVA VORTEX: 100% viewport-filling viscous basalt magma ocean.
 *
 *  Solidified black obsidian crust plates drift, fracture, and submerge into glowing 1500°C molten lava rivers,
 *  with convective heat shimmer, incandescent fault cracks, and volcanic photo texture advection.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioCentroid;  ///< Spectral centroid (brightness of the sound), 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioSubBass;   ///< Sub-bass band level, 0..1.
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioMid;       ///< Mid band level, 0..1.
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioFlux;      ///< Spectral flux (how fast the spectrum changes), 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioBassSlow;  ///< The low band over about a second, 0..1: geometry may follow it (rule V7d).

uniform float magmaP; ///< Magma knob, 0.5..2.2.
uniform float crustP; ///< Crust knob, 0.5..2.
uniform float speedP; ///< Speed knob, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    p = fract( p * vec2( 123.34, 345.45 ) );
    p += dot( p, p + 34.345 );
    return fract( p.x * p.y );
}

/**  Distance to the nearest plate centre (Voronoi F1) and that centre.
 *
 * @param p       The point. (in)
 * @param center  Receives the centre. (out)
 *
 * @return
 *   The distance.
 **/
float voronoiPlates( vec2 p, out vec2 center )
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
            vec2  o = vec2( hash21( n + g ), hash21( n + g + vec2( 11.2, 37.8 ) ) );
            vec2  r = g + o - f;
            float d = dot( r, r );
            if ( d < m )
            {
                m = d;
                m_center = n + g + o;
            }
        }
    }
    center = m_center;
    return sqrt( m );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float mag = ( magmaP > 0.0 ) ? magmaP : 1.0;
    float crs = ( crustP > 0.0 ) ? crustP : 1.0;
    float spd = ( speedP > 0.0 ) ? speedP : 1.0;
    float hue = ( hueP > 0.0 ) ? hueP : 0.0;

    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;

    float t = time * 0.3 * spd + audioAdvance * 0.15;

    // Magma convective vortex advection
    vec2  vortex_center = vec2( sin( t * 0.5 ) * 0.3, cos( t * 0.4 ) * 0.25 );
    vec2  d_v = uv - vortex_center;
    float r_v = length( d_v );
    float swirl = exp( -r_v * 2.5 ) * ( 2.5 + 1.5 * audioBassSlow );
    vec2  warped_uv = uv + vec2( -d_v.y, d_v.x ) * ( swirl * 0.1 );

    // Voronoi obsidian crust plates
    vec2  plate_center;
    float plate_dist = voronoiPlates( warped_uv * 5.0 * crs + vec2( t * 0.2, t * 0.1 ), plate_center );
    float fault_line = smoothstep( 0.12, 0.0, plate_dist ); // 1 in fault, 0 on crust

    // Heat shimmer turbulence
    float heat_turb = sin( warped_uv.x * 20.0 + time * 6.0 ) * cos( warped_uv.y * 20.0 + time * 5.0 );
    vec2  photo_uv = plate_center * 0.15 + warped_uv * 0.4 + vec2( heat_turb * 0.015 );
    vec3  photo_obsidian = img( 1.0 - abs( fract( 0.5 * ( photo_uv ) ) * 2.0 - 1.0 ) );

    // Lava temperatures: 1500°C White-Hot Molten Core, 1000°C Yellow/Orange, 700°C Cherry Red, Black Obsidian
    //
    // HSV saturation is scale-invariant, so multiplying these by 2.0-3.5 never
    // cost them any: at vec3(1.0, 0.15, 0.02) the cherry red measures 0.98 and
    // stayed there through the whole shader, which is how a frame at mean luma
    // 0.09 still came out with 93% of its pixels over-saturated.  Same three
    // temperatures in the same order, given the green/blue floor that real
    // incandescence has.
    vec3 lava_white = vec3( 1.0, 0.98, 0.90 ) * 3.0;
    vec3 lava_yellow = vec3( 1.0, 0.78, 0.34 ) * 2.2;
    vec3 lava_red = vec3( 1.0, 0.38, 0.24 ) * 1.8;
    // The crust was the palette-tinted rock MULTIPLIED by the photo, i.e. the
    // picture squared, which drove the obsidian to near-black and left the
    // orange terms below as the only colour in the frame.
    vec3 obsidian_crust = palTint( mix( vec3( 0.05, 0.055, 0.065 ), vec3( 0.17, 0.15, 0.135 ), photo_obsidian.r ), 0.70,
                                   0.18 )
                          * ( 0.35 + 0.65 * photo_obsidian );

    // Molten fault line coloring
    vec3 fault_magma = mix( lava_red, lava_yellow, smoothstep( 0.4, 0.8, fault_line ) );
    fault_magma = mix( fault_magma, lava_white, smoothstep( 0.8, 1.0, fault_line ) );

    // Volcanic eruption flash on kick
    float eruption_flash = fault_line * ( audioKick * 2.8 + audioSubBass * 1.5 ) * mag;

    // Shading composition
    vec3 col = mix( obsidian_crust, fault_magma, fault_line );
    col += min( lava_white * eruption_flash, vec3( 1.6 ) );

    // Convective magma surface glow.  This is the single biggest source of the
    // garish reading: exp(-rV * 2.0) covers most of the frame, so a near-pure
    // orange at saturation 0.95 was laid over EVERY pixel including the crust
    // that is meant to read as cold rock.  Same warm glow, off the ceiling.
    float core_glow = exp( -r_v * 2.0 ) * ( 0.4 + 0.6 * audioSwell );
    col += vec3( 1.0, 0.55, 0.26 ) * core_glow * 0.85;

    // Bounded: a full hueP rotation repainted molten rock PURPLE in the
    // probe.  Incandescence keeps its temperature; hueP only inflects.
    col = hueRot( col, 0.30 * sin( hue ) );

    // A last bounded pull off the saturation ceiling: lava IS orange, so this
    // is deliberately gentle -- just enough that the incandescent half of the
    // frame stops reading as a single flat primary.
    float lum = dot( col, vec3( 0.299, 0.587, 0.114 ) );
    col = mix( vec3( lum ), col, 0.80 );

    col = pow( max( col, 0.0 ), vec3( 0.88 ) );
    vec3 cat_tone = clamp( col, 0.0, 1.0 );
    cat_tone /= 1.0 + 0.26 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( cat_tone, 1.0 );
}
