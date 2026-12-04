#version 330 core
/*****************************************************************************\
 *                              PrismaticRainbowCloud.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PRISMATIC RAINBOW CLOUD: Polar stratospheric nacreous (mother-of-pearl) clouds with high-altitude Mie/Rayleigh
 *  pastel diffraction iridescence, glowing twilight crepuscular rays, and delicate fluid-like cloud wisp advection.
 *
 *    audioSwell   -> thickens cloud density and illuminates internal pastel glow
 *    audioPhase   -> drifts diffraction iridescence color spectra
 *    audioKick    -> pulses crepuscular god rays and lens sparkles
 *    audioBass    -> creates deep atmospheric gravity wave ripples
 *
 *  Per-activation variety:
 *    densityP float nacreous cloud density & thickness      (0.5..1.8)
 *    waveP    float atmospheric gravity wave frequency      (0.5..2.0)
 *    rayP     float crepuscular sun ray intensity           (0.5..2.2)
 *    hueP     float iridescent pastel spectrum offset       (0..6.28)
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
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioSubBass;   ///< Sub-bass band level, 0..1.
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioMid;       ///< Mid band level, 0..1.
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioFlux;      ///< Spectral flux (how fast the spectrum changes), 0..1.
uniform float audioBassSlow;  ///< The low band over about a second, 0..1: geometry may follow it (rule V7d).

uniform float densityP; ///< Density knob, 0..1.
uniform float waveP;    ///< Wave knob.
uniform float rayP;     ///< Ray knob: crepuscular sun ray intensity, 0.5..2.2.
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  IMG-PALETTE (house standard, replaces the generic cos-rainbow): colours come from a rotating arc in the CURRENT
 * slideshow image, so every activation inherits a fresh palette from the photos, and the arc follows the musical
 * key (chromaHue is circular-slewed = jump-free) with a slow advance drift.
 *
 * @param t  Position on the palette arc, 0..1 for one turn. (in)
 *
 * @return
 *   The palette colour (RGB).
 *
 * Valence shapes saturation toward the mood.
 **/
vec3 imgPalette( float t )
{
    float ang = audioChromaHue + audioAdvance * 0.04 + t * 6.2831853;
    float rad = 0.16 + 0.08 * sin( audioAdvance * 0.013 );
    // the photo at a coarse mip (~64 texels): the point drifts with the key, and at full detail every fine line it
    // crossed flashed the palette for a few frames (the jump screening of 02.12.2026)
    vec2  puv = clamp( vec2( 0.5 ) + rad * vec2( cos( ang ), sin( ang ) ), 0.0, 1.0 );
    vec3 col = ( interpolation * textureLod( tex0, puv, 4.0 ) + ( 1.0 - interpolation ) * textureLod( tex1, puv, 4.0 ) )
                   .rgb;
    float g = dot( col, vec3( 0.333 ) );
    return mix( vec3( g ), col, 0.55 + 0.45 * audioValence );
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

/**  Overall level of the photo currently on the texture units, from a fixed 5-tap grid.
 *
 * @return
 *   The photo's average level, 0..1.
 *
 * The nacreous colour is imgPalette (a photo sample) and the cirrus layer is the photo itself, so a bright photo left
 * the god rays and the sparkles no headroom at all. The probe rides the tex0/tex1 crossfade, so the gain it feeds can
 * never pop, and being one number for the whole frame it rescales exposure without touching local contrast.
 **/
float photoLevel()
{
    vec3 s = img( vec2( 0.25, 0.25 ) ) + img( vec2( 0.75, 0.25 ) )
             + img( vec2( 0.25, 0.75 ) ) + img( vec2( 0.75, 0.75 ) )
             + img( vec2( 0.50, 0.50 ) );
    return dot( s * 0.2, vec3( 0.299, 0.587, 0.114 ) );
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
    p = fract( p * vec2( 219.78, 483.12 ) );
    p += dot( p, p + 67.21 );
    return fract( p.x * p.y );
}

/**  Smooth value noise.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The noise value, 0..1.
 **/
float noise( vec2 p )
{
    vec2 i = floor( p );
    vec2 f = fract( p );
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
    float v = 0.0;
    float a = 0.5;
    mat2  rot = mat2( 0.8, 0.6, -0.6, 0.8 );
    for ( int i = 0; i < 5; ++i )
    {
        v += a * noise( p );
        p = rot * p * 2.0 + vec2( 20.0 );
        a *= 0.5;
    }
    return v;
}

/**  A glow of a tint that saturates instead of clipping: as bright as tint * x while that is small, then toward the
 * tint at full strength (its brightest channel at cap) -- the hue stays.
 *
 * @param tint  The glow's colour per unit of x. (in)
 * @param x     The glow's strength, 0.. (in)
 * @param cap   The brightest channel's limit. (in)
 *
 * @return
 *   The glow's colour.
 *
 * min( tint * x, vec3( cap ) ) clipped every channel to cap, and every bright band became one flat white (17.10.2026).
 **/
vec3 glowSat( vec3 tint, float x, float cap )
{
    float m = max( tint.r, max( tint.g, tint.b ) );
    return tint / m * cap * ( 1.0 - exp( -max( x, 0.0 ) * m / cap ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float den = ( densityP > 0.0 ) ? densityP : 1.0;
    float wav = ( waveP > 0.0 ) ? waveP : 1.0;
    float ry = ( rayP > 0.0 ) ? rayP : 1.0;
    float hue = ( hueP > 0.0 ) ? hueP : 0.0;

    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;
    vec2 st = gl_FragCoord.xy / resolution;

    float t = time * 0.2 + audioAdvance * 0.15;

    // Atmospheric gravity wave distortion
    vec2 wave_uv = uv;
    wave_uv.x += sin( uv.y * 6.0 * wav + t ) * 0.05 * ( 1.0 + audioBassSlow * 0.5 );
    wave_uv.y += cos( uv.x * 4.0 * wav - t * 0.8 ) * 0.04;

    // Multi-octave polar stratospheric cloud wisps
    float n1 = fbm( wave_uv * 3.0 + vec2( t * 0.5, -t * 0.2 ) );
    float n2 = fbm( wave_uv * 6.0 - vec2( t * 0.3, t * 0.4 ) );
    float cloud_density = smoothstep( 0.30, 0.80, ( n1 * 0.65 + n2 * 0.35 ) * den ) * ( 0.8 + 0.4 * audioSwell );

    // Mie / Optical diffraction: Thin-film thickness variation produces pastel iridescent rainbow bands
    float optical_thickness = n1 * 12.0 + n2 * 6.0 + audioPhase * 2.0;
    float film_ph = fract( optical_thickness * 0.159 );
    vec3  film_spec = clamp( vec3( abs( film_ph * 6.0 - 3.0 ) - 1.0,
                                   2.0 - abs( film_ph * 6.0 - 2.0 ),
                                   2.0 - abs( film_ph * 6.0 - 4.0 ) ),
                             0.0, 1.0 );
    // Real thin-film bands, photo-arc inflected; the old 35% white-wash
    // erased every band into pastel-white.
    vec3 irid_color = mix( imgPalette( film_ph ), film_spec, 0.45 );
    irid_color = mix( irid_color, vec3( 1.0, 0.95, 0.9 ), 0.20 );

    // Crepuscular god rays from low horizon twilight sun
    vec2  sun_pos = vec2( 0.3, -0.4 );
    vec2  to_sun = uv - sun_pos;
    float sun_dist = length( to_sun );
    float sun_angle = atan( to_sun.y, to_sun.x );
    float god_ray = ( 0.5 + 0.5 * sin( sun_angle * 18.0 + t * 0.5 ) ) * exp( -sun_dist * 1.5 ) * ry;
    // rayP alone reaches 2.2 and a kick trebles it, so the TINTED vector
    // carries the cap; bounding the scalar would have left the tint free.
    // (03.12.2026: the drums' light at 40 %, as in the scenes that write the factor first -- the recheck of the
    // catalogue bench)
    vec3 ray_color = glowSat( vec3( 1.0, 0.85, 0.6 ), god_ray * ( 1.0 + audioKick * 0.8 ), 1.05 );

    // Hold the sheet back to a fixed exposure: both the cirrus layer and the
    // iridescence are photo samples, so a light photo used to pin the whole sky
    // near 1.0 with nothing left for the rays.
    float exp_gain = clamp( 0.30 / max( 0.05, photoLevel() ), 0.30, 2.4 );

    // Twilight deep blue to violet background sky
    vec3 sky_color = mix( vec3( 0.02, 0.05, 0.15 ), vec3( 0.12, 0.08, 0.22 ), st.y );

    // Input photo blend as high-altitude cirrus texture
    vec3 photo = img( st );
    // Photo only as texture INSIDE the clouds -- flooding the whole sky
    // with it recorded as a white frame with debris.
    sky_color += photo * exp_gain * 0.14 * cloud_density;

    // Combine nacreous cloud shading
    float nac_lum = dot( irid_color, vec3( 0.333 ) );
    vec3  nac_sat = clamp( mix( vec3( nac_lum ), irid_color, 1.7 ), 0.0, 1.0 );
    vec3  nacreous = nac_sat * exp_gain * cloud_density * 2.3;
    vec3  col = mix( sky_color, nacreous, clamp( cloud_density * 1.2, 0.0, 1.0 ) );
    col += ray_color * 0.5 * clamp( cloud_density * 2.2, 0.0, 1.0 ); // rays only THROUGH clouds

    // Lens sparkle on beats
    if ( audioHigh > 0.4 )
    {
        // Round sparks instead of brightened uv cells: floor(uv*40) lights up a
        // whole ~48 px SQUARE.
        vec2 kg = uv * 40.0;
        vec2 kid = floor( kg );
        vec2 kf = fract( kg ) - 0.5;
        // The sparkles of this draw and of the next, blended over the interval: a draw re-rolled four times a
        // second switched them in a frame (the jump screening of 02.12.2026); the cloud's edge fades them too.
        float sel = time * 4.00;
        for ( int j = 0; j < 2; ++j )
        {
            float sparkle = hash21( kid + floor( sel ) + float( j ) );
            float wj = ( j == 0 ? 1.0 - smoothstep( 0.0, 1.0, fract( sel ) ) : smoothstep( 0.0, 1.0, fract( sel ) ) )
                       * smoothstep( 0.96, 0.975, sparkle ) * smoothstep( 0.25, 0.35, cloud_density );
            vec2  kp = ( vec2( fract( sparkle * 7.3 ), fract( sparkle * 13.7 ) ) - 0.5 ) * 0.7;
            float kd = dot( kf - kp, kf - kp );
            // (they come in over the fifth above the threshold: at 0.4 they stood at 0.6 of their light at once)
            col += glowSat( vec3( 1.2, 1.1, 1.0 ), audioHigh * 1.5, 0.85 ) * exp( -kd * 55.0 ) * wj
                   * smoothstep( 0.4, 0.6, audioHigh );
        }
    }

    if ( hue > 0.001 )
        col = hueRot( col, hue );

    // Soft-knee exposure so a thick, sunlit cloud bank compresses instead of
    // clipping the whole stratosphere to paper white.
    vec3 cat_tone = clamp( col, 0.0, 1.0 );
    cat_tone /= 1.0 + 0.30 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( cat_tone, 1.0 );
}
