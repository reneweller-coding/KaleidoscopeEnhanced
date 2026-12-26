#version 330 core
/*****************************************************************************\
 *                              PhotonicMetasurfacePhaseGradient.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PHOTONIC METASURFACE PHASE GRADIENT: Dielectric subwavelength gradient metasurface.
 *
 *  Spatial variation of nanoantenna phase shifts implements generalized Snell's laws of reflection and refraction,
 *  forming anomalous optical beams, orbital angular momentum vortices, and photo spectra.
 *
 *    audioAdvance -> navigates phase gradient translation & orbital angular momentum beam rotation
 *    audioKick    -> flashes anomalous wavefront deflection & optical resonance burst peaks
 *    audioSwell   -> thickens nanoantenna resonant cross-section & phase discontinuity glow
 *    audioCentroid-> shifts metasurface dielectric dispersion resonance spectra
 *    audioPhase   -> twists helical wavefront phase step spiral
 *
 *  Per-activation variety:
 *    gradSlopeP   float phase gradient steepness dPhi/dx         (1.0..4.0)
 *    oamChargeP   float orbital angular momentum topological charge l (1.0..5.0)
 *    antennaP     float nanoantenna array cell density           (6.0..20.0)
 *    anomalousP   float anomalous refracted beam luminance gain   (0.8..2.5)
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

uniform float gradSlopeP; ///< Grad slope knob: phase gradient steepness dPhi/dx, 1..4.
uniform float oamChargeP; ///< Oam charge knob: orbital angular momentum topological charge l (1.0..5.0).
uniform float antennaP;   ///< Antenna knob: nanoantenna array cell density, 6..20.
uniform float anomalousP; ///< Anomalous knob: anomalous refracted beam luminance gain, 0.8..2.5.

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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  uv = ( gl_FragCoord.xy - 0.5 * resolution ) / min( resolution.x, resolution.y );
    float t = time * 0.4 + audioAdvance * 0.35;

    float r = length( uv );
    float theta = atan( uv.y, uv.x );

    // Linear phase gradient along X-axis: Phi(x) = xi * x
    float xi = ( gradSlopeP > 0.01 ? gradSlopeP : 2.5 );
    float lin_phase = uv.x * xi * 6.2831853;

    // Helical phase for generating Optical Vortex (Orbital Angular Momentum L)
    float l_charge = floor( oamChargeP > 0.5 ? oamChargeP : 2.0 );
    float oam_phase = l_charge * theta + audioPhase * 0.5;

    // Combined metasurface phase profile
    float total_phase = lin_phase + oam_phase - t * 3.0;

    // Subwavelength nanoantenna array grid
    float grid_freq = ( antennaP > 0.01 ? antennaP : 12.0 );
    vec2  grid_cell = fract( uv * grid_freq ) - 0.5;
    float antenna_mask = smoothstep( 0.42, 0.32, length( grid_cell ) );

    // Anomalous refracted wave (generalized Snellius beam)
    float wave_front = cos( total_phase );
    float wave_intensity = pow( wave_front * 0.5 + 0.5, 2.0 ) * ( anomalousP > 0.01 ? anomalousP : 1.3 );

    // Central optical phase singularity (doughnut mode intensity null at center)
    float donut_mode = ( 1.0 - exp( -r * r * 14.0 ) );

    // Resonance flash on kick
    float res_flash = exp( -r * 8.0 ) * ( 1.0 + 3.5 * audioKick );

    // Palette assignment
    float pal_angle = fract( total_phase * 0.15915494 + audioCentroid );
    vec3  col_wave = imgPalette( pal_angle );
    vec3  col_grid = imgPalette( fract( pal_angle + 0.5 ) ) * 1.6;

    // Background photo sampling
    vec2 bg_uv = gl_FragCoord.xy / resolution;
    vec3 bg = img( bg_uv ) * 0.25;

    vec3 col = bg;
    col += col_wave * wave_intensity * donut_mode * ( 0.8 + 0.4 * audioSwell );
    col += col_grid * antenna_mask * ( 0.5 + 0.5 * wave_front ) * 1.2;
    col += vec3( 0.9, 0.95, 1.0 ) * res_flash * 2.0;
    col += col_wave * ( audioKick * 0.35 );

    // Soft knee compression
    col /= 1.0 + 0.35 * max( col.r, max( col.g, col.b ) );
    fragColor = vec4( clamp( col, 0.0, 1.0 ), 1.0 );
}
