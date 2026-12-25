#version 330 core
/*****************************************************************************\
 *                              GravitationalWaveInterferometer.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  GRAVITATIONAL WAVE INTERFEROMETER: Laser interferometer optical cavity (LIGO/Virgo) with orthogonal Fabry-Pérot
 *  resonator arms and central beam splitter.
 *
 *  Quadrupolar spacetime metric strains (h_+, h_x) modulate optical interference fringes, photon storage cavities,
 *  and dark-port photodiode signals.
 *
 *    audioAdvance -> cycles laser cavity phase resonance & arm length modulation
 *    audioKick    -> passes a binary black-hole inspiral gravitational wave burst
 *    audioBass    -> undulates quadrupolar metric strain amplitude
 *    audioHigh    -> sharpens Fabry-Pérot optical cavity finesse fringes
 *
 *  Per-activation variety:
 *    cavityP float interferometer arm length & mirror spacing (0.5..2.2)
 *    strainP float spacetime metric strain sensitivity        (0.5..2.0)
 *    speedP  float laser carrier phase velocity               (0.5..2.0)
 *    hueP    float Nd:YAG laser chromatic hue offset          (0..6.28)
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

uniform float cavityP; ///< Cavity knob: interferometer arm length & mirror spacing (0.5..2.2).
uniform float strainP; ///< Strain knob: spacetime metric strain sensitivity, 0.5..2.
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float cav = ( cavityP > 0.0 ) ? cavityP : 1.0;
    float str = ( strainP > 0.0 ) ? strainP : 1.0;
    float spd = ( speedP > 0.0 ) ? speedP : 1.0;
    float hue = ( hueP > 0.0 ) ? hueP : 0.0;

    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;
    vec2 st = gl_FragCoord.xy / resolution;

    float t = time * 0.4 * spd + audioAdvance * 0.2;
    // (03.12.2026: the frame follows the slow swell, V7d)

    // Quadrupolar gravitational wave metric strain: delta L_x = -delta L_y
    // A fixed frequency; the swell pushes the wave's phase by up to a radian and a half.  (As the frequency on the
    // swell, the clock times its change moved the strain by many periods within a frame, minutes into the scene;
    // 03.12.2026.)
    // The squeeze of the whole frame at a third of the pace and less than half the depth: at 18 and 0.25 * ( 1 + 2.5
    // swell ) the frame stretched by up to 90 % once a second -- the fringes at its edges ran more than their width
    // from one frame to the next (the change over two frames 1.08 times that over one, 20 frames with a blinking tile
    // on the bench, 04.12.2026), and a whole frame that heaves is what rule V7d keeps from the eye.
    float gw_frequency = 6.0;
    float gw_push = 1.5 * audioSwell;
    // (03.12.2026: the frame follows the slow swell, V7d)
    float strain_plus = sin( t * gw_frequency + gw_push ) * 0.1 * str * ( 1.0 + 1.2 * audioSwell );
    // (03.12.2026: the frame follows the slow swell, V7d)
    float strain_cross = cos( t * gw_frequency + gw_push ) * 0.1 * str * ( 1.0 + 1.2 * audioSwell );

    // Strained coordinates (quadrupolar squeeze / stretch)
    vec2 strained_uv = vec2(
        uv.x * ( 1.0 + strain_plus ) + uv.y * strain_cross,
        uv.y * ( 1.0 - strain_plus ) + uv.x * strain_cross );

    // Orthogonal Fabry-Pérot resonant cavity arms (X and Y axes)
    float arm_x = exp( -abs( strained_uv.y ) * 40.0 / cav );
    float arm_y = exp( -abs( strained_uv.x ) * 40.0 / cav );

    // Optical interference fringes: delta phi = 4 pi (L_x - L_y) / lambda
    float delta_l = ( strained_uv.x * strained_uv.x - strained_uv.y * strained_uv.y ) * 20.0 * cav;
    float fringes = sin( delta_l + t * 6.0 + audioPhase * 4.0 );
    float fringe_intensity = smoothstep( -0.2, 0.9, fringes );

    // Central beam splitter 45-degree mirror
    float beam_splitter = exp( -abs( uv.x + uv.y ) * 35.0 );

    // Dark-port destructive interference readout flash on kick
    // (The drums' light at 40 % of the rest: at 3.5 the dark half of the fringes -- most of the frame -- lit to 5
    // times its light within two frames of every kick, two jumps of six times the neighbourhood on the bench with
    // the event piece, 04.12.2026.  The highs' share at 40 % too.)
    float dark_port_flash = ( 1.0 - fringe_intensity ) * ( audioKick * 0.25 + audioHigh * 0.2 );

    // Photo texture mapping on dielectric mirror coatings
    vec2 photo_uv = st + vec2( strain_plus, -strain_plus ) * 0.05;
    vec3 photo = img( 1.0 - abs( fract( 0.5 * ( photo_uv ) ) * 2.0 - 1.0 ) );

    // Nd:YAG 1064nm infrared laser & green frequency doubled palette
    vec3 laser_green = vec3( 0.1, 1.0, 0.4 );
    vec3 laser_ir = vec3( 1.0, 0.2, 0.4 );
    vec3 beam_white = vec3( 0.95, 1.0, 0.9 );

    vec3 col = photo * 0.75 * ( 0.8 + 0.3 * audioLevel );
    col += ( arm_x + arm_y ) * laser_green * ( 1.0 + audioSwell * 0.8 );
    col += fringe_intensity * laser_ir * 1.2;
    col += beam_splitter * beam_white * 1.6;
    col += dark_port_flash * vec3( 1.0, 0.95, 0.5 ) * 1.5;

    if ( audioChromaHue != 0.0 )
        col = hueRot( col, audioChromaHue );
    if ( hue > 0.001 )
        col = hueRot( col, hue );

    // Vignette
    float vig = smoothstep( 1.35, 0.35, length( uv ) );
    col *= vig;

    // Catalogue review: soft-knee exposure — hot audio compresses
    // instead of clipping the whole frame to white.
    vec3 cat_tone = ( col ) * 0.5;
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( cat_tone, 1.0 );
}
