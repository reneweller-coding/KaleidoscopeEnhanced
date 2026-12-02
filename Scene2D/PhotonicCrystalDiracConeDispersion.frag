#version 330 core
/*****************************************************************************\
 *                              PhotonicCrystalDiracConeDispersion.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PHOTONIC CRYSTAL DIRAC CONE DISPERSION: Zero-refractive-index (n = 0) photonic crystal.
 *
 *  Accidental degeneracy of electric and magnetic dipole modes at the Brillouin zone center (Gamma) forms a linear
 *  Dirac cone dispersion, creating infinite phase velocity and spatially uniform fields.
 *
 *    audioAdvance -> navigates zero-index tunneling & Bloch phase dispersion
 *    audioKick    -> flashes accidental degeneracy Dirac point resonance bursts
 *    audioSwell   -> widens photonic bandgap depth & zero-index field coherence
 *    audioCentroid-> shifts Dirac point optical transmission wavelength spectra
 *    audioHigh    -> excites high-order Bloch harmonic diffraction wavelets
 *
 *  Per-activation variety:
 *    latticePitchP float dielectric cylinder lattice constant    (3.0..8.0)
 *    diracPurityP  float accidental degeneracy zero-index purity  (0.6..2.2)
 *    tunnelGlowP   float zero-index phase tunneling luminance gain(0.8..2.5)
 *    cylinderRadP  float dielectric pillar radius scale          (0.15..0.45)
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

uniform float latticePitchP; ///< Lattice pitch knob: dielectric cylinder lattice constant, 3..8.
uniform float diracPurityP;  ///< Dirac purity knob: accidental degeneracy zero-index purity, 0.6..2.2.
uniform float tunnelGlowP;   ///< Tunnel glow knob: zero-index phase tunneling luminance gain(0.8..2.5).
uniform float cylinderRadP;  ///< Cylinder rad knob: dielectric pillar radius scale, 0.15..0.45.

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

    // Square array of high-index dielectric cylinders
    float pitch = ( latticePitchP > 0.01 ? latticePitchP : 5.0 );
    vec2  p = uv * pitch;
    vec2  cell = floor( p );
    vec2  f = fract( p ) - 0.5;

    // Dielectric cylinder pillar
    float r_cyl = ( cylinderRadP > 0.01 ? cylinderRadP : 0.28 );
    float d_pillar = length( f );
    float in_pillar = smoothstep( r_cyl + 0.03, r_cyl - 0.03, d_pillar );
    float pillar_edge = exp( -abs( d_pillar - r_cyl ) * 35.0 );

    // Zero-index wave tunneling: phase k = 0 implies wavelength -> infty, uniform phase across crystal!
    float zero_index_phase = sin( t * 3.0 + audioPhase * 0.5 ) * 0.5 + 0.5;

    // Dirac cone linear dispersion perturbation: omega - omega_D ~ v_D * |k|
    float v_purity = ( diracPurityP > 0.01 ? diracPurityP : 1.2 );
    float dirac_cone = sin( length( uv ) * 14.0 * ( 1.0 - 0.7 * v_purity ) - t * 4.0 );

    // Accidental degeneracy flash on kick.  zero_index_phase is spatially
    // UNIFORM (that's the k=0 physics), so this term must stay small and
    // mostly ride on the pillar edges below -- at its original gain the
    // whole frame washed to pure white half of the time.
    float dirac_flash = zero_index_phase * ( 0.5 + 1.2 * audioKick ) * ( tunnelGlowP > 0.01 ? tunnelGlowP : 1.3 );

    // High-order Bloch harmonics
    float bloch_harmonics = sin( f.x * 12.0 ) * cos( f.y * 12.0 ) * ( 0.6 + 0.8 * audioHigh );

    // Palette assignment
    float pal_angle = fract( length( cell ) * 0.08 + t * 0.05 + audioCentroid );
    vec3  col_dirac = imgPalette( pal_angle );
    vec3  col_pillar = imgPalette( fract( pal_angle + 0.5 ) ) * 1.5;

    // Background photo sampling
    vec2 bg_uv = gl_FragCoord.xy / resolution;
    vec3 bg = img( bg_uv ) * 0.25;

    vec3 col = bg;
    col += col_pillar * in_pillar * ( 0.8 + 0.4 * audioSwell );
    col += col_dirac * zero_index_phase * 0.6;
    col += vec3( 0.95, 0.95, 1.0 ) * dirac_flash * ( 0.3 + 1.2 * pillar_edge );
    col += col_pillar * pillar_edge * 1.6;
    col += col_dirac * abs( bloch_harmonics ) * in_pillar * 0.8;
    col += col_dirac * ( audioKick * 0.35 );

    // Soft knee compression
    col /= 1.0 + 0.35 * max( col.r, max( col.g, col.b ) );
    fragColor = vec4( clamp( col, 0.0, 1.0 ), 1.0 );
}
