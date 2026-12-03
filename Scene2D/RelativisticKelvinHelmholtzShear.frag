#version 330 core
/*****************************************************************************\
 *                              RelativisticKelvinHelmholtzShear.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  RELATIVISTIC KELVIN-HELMHOLTZ SHEAR: Relativistic shear instability at the boundary of collimated astrophysical
 *  radio jets.
 *
 *  Fast internal plasma flow past ambient medium generates non-linear cat's-eye vortex trains, magnetic field
 *  compression ribbons, and synchrotron glow.
 *
 *    audioAdvance -> drives relativistic jet shear flow velocity & vortex rolling
 *    audioKick    -> flashes magnetic reconnection & synchrotron shock detonation bursts
 *    audioBass    -> undulates jet boundary shear layer width & vortex core diameter
 *    audioSwell   -> enriches relativistic plasma density & synchrotron halo glow
 *    audioCentroid-> shifts relativistic synchrotron emission spectra (radio to X-ray)
 *
 *  Per-activation variety:
 *    vortexTrainP float number of Kelvin-Helmholtz cat's-eye vortices (3.0..8.0)
 *    shearThickP  float shear layer transition thickness             (0.4..1.8)
 *    synchGlowP   float synchrotron magnetic shockwave luminance     (0.8..2.5)
 *    jetSpeedP    float relativistic bulk Lorentz factor gamma       (0.6..2.2)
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
uniform float audioBassSlow;  ///< The low band over about a second, 0..1: geometry may follow it (rule V7d).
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

uniform float vortexTrainP; ///< Vortex train knob: number of Kelvin-Helmholtz cat's-eye vortices (3.0..8.0).
uniform float shearThickP;  ///< Shear thick knob: shear layer transition thickness, 0.4..1.8.
uniform float synchGlowP;   ///< Synch glow knob: synchrotron magnetic shockwave luminance, 0.8..2.5.
uniform float jetSpeedP;    ///< Jet speed knob: relativistic bulk Lorentz factor gamma, 0.6..2.2.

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
    float t = time * 0.45 + audioAdvance * 0.4;

    // Relativistic shear layer at y = 0
    float v_gamma = ( jetSpeedP > 0.01 ? jetSpeedP : 1.3 );
    float n_vortices = ( vortexTrainP > 1.0 ? vortexTrainP : 5.0 );

    float k_x = uv.x * n_vortices * 3.14159265 - t * 3.5 * v_gamma;
    // (03.12.2026: the frame follows the slow swell, V7d)
    float thick = ( shearThickP > 0.01 ? shearThickP : 1.0 ) * ( 0.85 + 0.35 * audioBassSlow );

    // Stuart cat's-eye vortex stream function: psi(x, y) = ln(cosh(y/Delta) - C * cos(k*x))
    float cosh_y = cosh( uv.y * 5.0 / thick );
    float cos_kx = cos( k_x + audioPhase * 0.3 );
    float cat_eye = ( cosh_y - 0.65 * cos_kx );

    // Vorticity magnitude ~ Laplacian of psi
    float vorticity = 1.0 / max( cat_eye, 0.15 );

    // Compressed magnetic field ribbons around vortex eyes
    float b_ribbon = exp( -abs( fract( cat_eye * 1.5 ) - 0.5 ) * 12.0 );

    // Synchrotron emission flash on kick
    float synch_flash = pow( clamp( vorticity * 0.4, 0.0, 1.0 ), 3.0 ) * ( 1.0 + 3.5 * audioKick )
                        * ( synchGlowP > 0.01 ? synchGlowP : 1.3 );

    // Relativistic jet plasma colors
    vec3 jet_plasma = vec3( 0.15, 0.75, 1.0 );
    vec3 ambient_gas = vec3( 0.9, 0.3, 0.1 );
    vec3 synch_white = vec3( 1.0, 0.95, 0.85 );

    vec3 col_shear = palTint( mix( jet_plasma, ambient_gas, clamp( uv.y * 2.0 + 0.5, 0.0, 1.0 ) ),
                              k_x * 0.1 + audioCentroid, 0.26 );

    // Background photo sampling
    vec2 bg_uv = gl_FragCoord.xy / resolution;
    vec3 bg = img( bg_uv ) * 0.25;

    vec3 col = bg;
    col += col_shear * ( vorticity * 0.35 ) * ( 0.8 + 0.4 * audioSwell );
    col += synch_white * synch_flash * 2.2;
    col += palTint( vec3( 0.3, 0.9, 1.0 ), t * 0.05, 0.22 ) * b_ribbon * 1.6;
    col += col_shear * ( audioKick * 0.35 );

    // Soft knee compression
    col /= 1.0 + 0.35 * max( col.r, max( col.g, col.b ) );
    // Highlights x0.8 before the clamp (17.10.2026): 10 % of the frame was bright, colourless and flat -- values
    // above 1 clipped to one plateau, which the soft knee and the auto exposure turned into a flat grey.  The
    // auto exposure lifts the frame back; the highlights keep their gradation.
    const float HiK = 0.8;
    // The light above white is kept (block L, 16-bit intermediates); an 8-bit target cuts it at 1.
    fragColor = vec4( clamp( col * HiK, 0.0, 3.0 ), 1.0 );
}
