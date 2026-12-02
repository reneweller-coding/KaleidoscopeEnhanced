#version 330 core
/*****************************************************************************\
 *                              SupercriticalFluidOpalescence.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SUPERCRITICAL FLUID OPALESCENCE: Thermodynamic critical point in a supercritical fluid (CO2/Xenon).
 *
 *  Diverging correlation length and scale-invariant density fluctuations scatter all wavelengths of visible light,
 *  creating milky iridescent opalescent clouds and liquid-gas fog.
 *
 *    audioAdvance -> churns supercritical density fluctuation clusters & thermal diffusion
 *    audioKick    -> flashes critical phase transition condensation & boiling flashes
 *    audioSwell   -> thickens milky opalescent scattering haze & critical point proximity
 *    audioCentroid-> shifts Rayleigh/Mie multi-scale wavelength scattering spectra
 *    audioFlux    -> excites sparkling sub-micron critical nucleus nucleation flashes
 *
 *  Per-activation variety:
 *    fractalScaleP float multi-scale density fluctuation depth    (2.0..6.0)
 *    opalescenceP  float milky iridescent scattering brightness   (0.8..2.5)
 *    turbSpeedP    float critical thermal diffusion drift speed   (0.5..2.2)
 *    clusterDensP  float supercritical droplet cluster density    (3.0..8.0)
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

uniform float fractalScaleP; ///< Fractal scale knob: multi-scale density fluctuation depth, 2..6.
uniform float opalescenceP;  ///< Opalescence knob: milky iridescent scattering brightness, 0.8..2.5.
uniform float turbSpeedP;    ///< Turb speed knob: critical thermal diffusion drift speed, 0.5..2.2.
uniform float clusterDensP;  ///< Cluster dens knob: supercritical droplet cluster density, 3..8.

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

/**  Tints a colour toward the house palette at t, keeping its brightness.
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  uv = ( gl_FragCoord.xy - 0.5 * resolution ) / min( resolution.x, resolution.y );
    float t = time * 0.35 + audioAdvance * 0.3;

    float v_speed = ( turbSpeedP > 0.01 ? turbSpeedP : 1.0 );
    float f_scale = ( fractalScaleP > 0.01 ? fractalScaleP : 3.5 );

    // Scale-invariant multi-octave density fluctuations (critical opalescence)
    float density = 0.0;
    float weight = 1.0;
    vec2  p = uv * f_scale;

    for ( int i = 0; i < 4; ++i )
    {
        float wave = sin( p.x * 2.0 + t * v_speed ) * cos( p.y * 2.0 - t * 0.8 * v_speed );
        wave += sin( p.x * 3.0 - p.y * 2.5 + float( i ) ) * 0.5;
        density += wave * weight;
        p = vec2( p.x * 1.8 + p.y * 0.6, -p.x * 0.6 + p.y * 1.8 );
        weight *= 0.5;
    }

    // Critical cluster condensation / droplet formation
    float c_dens = ( clusterDensP > 0.01 ? clusterDensP : 4.5 );
    float droplet_clusters = pow(
        sin( uv.x * c_dens + density * 2.0 ) * cos( uv.y * c_dens - density * 2.0 ) * 0.5 + 0.5, 2.5 );

    // Opalescent scattering (milky white pearl sheen with subtle dispersion)
    float opal_glow = ( opalescenceP > 0.01 ? opalescenceP : 1.3 ) * ( 0.85 + 0.35 * audioSwell );
    float pearl = pow( clamp( density * 0.5 + 0.5, 0.0, 1.0 ), 2.0 ) * opal_glow;

    // Critical transition flash on kick
    float critical_flash = pow( droplet_clusters, 2.0 ) * ( 1.0 + 3.5 * audioKick );

    // Nucleation sparkling glints
    float nucleate_spark = pow( max( 0.0, sin( uv.x * 45.0 + uv.y * 40.0 + t * 5.0 + audioFlux * 3.0 ) ), 16.0 )
                           * ( 0.7 + 1.2 * audioHigh );

    // Milky iridescent pearl palette tinted by photo
    vec3 milky_pearl = vec3( 0.92, 0.95, 1.0 );
    vec3 opal_tint = palTint( milky_pearl, density * 0.3 + audioCentroid, 0.28 );

    // Background photo sampling
    vec2 bg_uv = gl_FragCoord.xy / resolution;
    vec3 bg = img( bg_uv ) * 0.25;

    vec3 col = bg;
    col += opal_tint * pearl * 1.6;
    col += opal_tint * droplet_clusters * 1.4;
    col += vec3( 0.95, 0.95, 1.0 ) * critical_flash * 1.8;
    col += vec3( 0.9, 1.0, 0.95 ) * nucleate_spark * 2.2;
    col += opal_tint * ( audioKick * 0.35 );

    // Soft knee compression
    col /= 1.0 + 0.35 * max( col.r, max( col.g, col.b ) );
    col *= 0.70; // measured luma 0.717: knee, not a linear trim
    col /= 1.0 + 0.45 * max( col.r, max( col.g, col.b ) );
    fragColor = vec4( clamp( col * 0.90, 0.0, 1.0 ), 1.0 ); // measured luma 0.730: over the white line
}
