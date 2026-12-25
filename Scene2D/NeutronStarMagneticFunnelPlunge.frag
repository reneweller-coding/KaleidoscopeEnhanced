#version 330 core
/*****************************************************************************\
 *                              NeutronStarMagneticFunnelPlunge.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  NEUTRON STAR MAGNETIC FUNNEL PLUNGE: Relativistic plunge along magnetic dipole field lines into the magnetic
 *  polar cap of a rotating millisecond pulsar.
 *
 *  Gleaming synchrotron radiation cones, magnetic funnel plasma pinch, and high-energy X-ray beam flashes.
 *
 *  Audio Reactivity:
 *    audioAdvance -> drives continuous relativistic plunge along magnetic dipole lines
 *    audioKick    -> flashes pulsar polar cap magnetic reconnection & X-ray pulse
 *    audioCentroid-> modulates synchrotron magnetic field line density
 *    audioSubBass -> expands magnetic funnel diameter breathing
 *    audioChromaHue-> steers the high-energy X-ray / ultraviolet / aurum spectrum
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

// Per-activation variety
uniform float speedP;    ///< Speed knob, 0..1.
uniform float magneticP; ///< Magnetic knob, 0.8..1.6.
uniform float pinchP;    ///< Pinch knob, 0.8..1.5.
uniform float glowP;     ///< Glow / afterglow knob, 0..1.
uniform float hueP;      ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  The house palette: a colour of the photo on an arc that turns with the music's hue.
 *
 * @param t  Position on the palette arc, 0..1 for one turn. (in)
 *
 * @return
 *   The palette colour (RGB).
 **/
vec3 imgPalette( float t )
{
    float ang = audioChromaHue + audioAdvance * 0.04 + t * 6.2831853 + hueP;
    float rad = 0.16 + 0.08 * sin( audioAdvance * 0.013 );
    // the photo at a coarse mip (~64 texels): the point drifts with the key, and at full detail every fine line it
    // crossed flashed the palette for a few frames (the jump screening of 02.12.2026)
    vec2  puv = clamp( vec2( 0.5 ) + rad * vec2( cos( ang ), sin( ang ) ), 0.0, 1.0 );
    vec3  pc = ( interpolation * textureLod( tex0, puv, 4.0 ) + ( 1.0 - interpolation ) * textureLod( tex1, puv, 4.0 ) )
                   .rgb;
    float pg = dot( pc, vec3( 0.333 ) );
    return mix( vec3( pg ), pc, 0.55 + 0.45 * audioValence );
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
    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution.xy ) / min( resolution.x, resolution.y );

    float spd = ( speedP > 0.01 ) ? speedP : 1.0;
    float mag = ( magneticP > 0.01 ) ? magneticP : 1.0;
    float pnch = ( pinchP > 0.01 ) ? pinchP : 1.2;
    float glw = ( glowP > 0.01 ) ? glowP : 1.0;

    float t = time * 0.270 * spd + audioAdvance * 0.270 * spd;
    // Time base + music push: audioAdvance ALONE stands still in quiet
    // music (the reported "looks like a still picture" class).

    float r = max( 0.01, length( uv ) );
    float a = atan( uv.y, uv.x );

    // Magnetic dipole field line parameterization: r = L * sin^2(theta) -> coordinates along funnel
    // Sub-bass widens the funnel throat by dilating the radial coordinate the
    // dipole mapping is built from -- the -t*3.0 plunge term stays untouched
    // so the flight phase is never remapped.
    float rf = max( 0.01, r / ( 1.0 + 0.35 * audioSwell ) );
    float z_funnel = ( 1.0 / pow( rf, pnch ) ) * 0.4 - t * 3.0;

    // Helical magnetic field line twisting; tonal brightness thickens the
    // angular line count (spatial term only, never the z advance).
    // (two whole numbers of lines, the brighter music fading the finer set in: a number in between left a cut to the
    // left of the middle, and every line slid with the sound)
    float lines_a = floor( 16.0 * mag + 0.5 ), lines_b = floor( 16.0 * 1.45 * mag + 0.5 );
    float line_glow = mix( smoothstep( 0.85, 1.0, abs( sin( a * lines_a + z_funnel * 2.0 ) ) ),
                           smoothstep( 0.85, 1.0, abs( sin( a * lines_b + z_funnel * 2.0 ) ) ),
                           clamp( audioCentroid, 0.0, 1.0 ) )
                      * glw;

    // Synchrotron relativistic radiation rings
    float synchrotron_rings = abs( sin( z_funnel * 3.0 + t * 4.0 ) );
    float ring_glow = exp( -synchrotron_rings * 8.0 ) * ( 1.0 + 2.0 * audioHigh );

    // Pulsar rotation beacon flash (sweeping beam)
    float pulsar_beam = pow( max( 0.0, cos( a - t * 6.0 ) ), 12.0 ) * ( 1.0 + 2.5 * audioKick );

    // Sample distorted background photo
    // (there and back, round the funnel and along it: its edges would cross the wall)
    vec2 sample_uv = abs( fract( vec2( a / 6.2831853 + 0.5, z_funnel * 0.075 ) ) * 2.0 - 1.0 );
    vec3 tex_col = img( sample_uv );

    // High-energy X-ray spectrum palette
    vec3 pal_base = imgPalette( z_funnel * 0.1 + 0.3 );
    vec3 col = mix( tex_col * 0.3, pal_base, 0.45 );

    // Add glowing magnetic flux tubes & synchrotron rings. The first pass
    // capped each raw glow*audio SCALAR to 1.0, but the tint constants
    // (0.4,1.4,2.0 / 1.8,1.2,0.4 / 1.9,1.8,2.0) still exceed 1.0 per channel
    // even at that cap -- e.g. a "capped" flux term still added up to 2.0 of
    // pure white. The cap has to bound the FINAL tinted vector, not just the
    // glow scalar feeding it; do that here and lower the tint peaks too.
    vec3 flux_tint = glowSat( vec3( 0.3, 1.0, 1.4 ), ( line_glow * ( 1.0 + 2.0 * audioKick ) ), 0.75 );
    vec3 ring_tint = glowSat( vec3( 1.3, 0.9, 0.3 ), ring_glow, 0.65 );
    vec3 beam_tint = glowSat( vec3( 1.3, 1.2, 1.4 ), pulsar_beam, 0.75 );

    col += flux_tint + ring_tint + beam_tint;

    // Center polar cap magnetic pinch singularity bloom -- the first pass
    // capped the raw SCALAR to 1.3, but the 2.0-peak tint channel still
    // pushed the final term to ~2.6 at the funnel core, which is exactly why
    // re-verification still showed a large flat white core. Cap the
    // finished tinted term itself and lower its ceiling.
    float polar_bloom = exp( -r * 10.0 ) * ( 2.0 + 4.0 * audioKick );
    col += glowSat( vec3( 1.1, 1.2, 1.4 ), polar_bloom, 0.85 );

    col = pow( max( col, 0.0 ), vec3( 0.88 ) );
    vec3 cat_tone = clamp( col, 0.0, 1.0 );
    cat_tone /= 1.0 + 0.9 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( cat_tone, 1.0 );
}
