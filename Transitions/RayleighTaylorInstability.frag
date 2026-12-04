#version 330 core
/*****************************************************************************\
 *                              RayleighTaylorInstability.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TRANSITION RAYLEIGH TAYLOR INSTABILITY: Fluid density stratification transition.
 *
 *  A denser fluid layer sinks into a lighter fluid layer under gravity, forming mushrooming Rayleigh-Taylor
 *  instability fingers and curling vortex plumes.
 *
 *    interpolation -> drives finger penetration depth & vortex roll-up growth
 *    audioKick     -> flashes turbulent finger tip vortex swirls
 *    audioSwell    -> widens Rayleigh-Taylor finger spacing & buoyancy acceleration
 *
 *  Per-activation variety:
 *    fingerP float instability wavenumber & finger density (0.5..2.2)
 *    growthP float vortex roll-up curl magnitude           (0.5..2.0)
 *    speedP  float downward buoyancy speed multiplier       (0.5..2.0)
 *    hueP    float fluid interface hue offset              (0..6.28)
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
uniform float audioSwell;     ///< slow loudness swell: the only envelope allowed to shape geometry
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioCentroid;  ///< Spectral centroid (brightness of the sound), 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioSubBass;   ///< Sub-bass band level, 0..1.
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioMid;       ///< Mid band level, 0..1.
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioFlux;      ///< Spectral flux (how fast the spectrum changes), 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

uniform float fingerP; ///< Finger knob: instability wavenumber & finger density (0.5..2.2).
uniform float growthP; ///< Growth knob: vortex roll-up curl magnitude, 0.5..2.
uniform float speedP;  ///< Speed knob, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    float fng = ( fingerP > 0.0 ) ? fingerP : 1.0;
    float grw = ( growthP > 0.0 ) ? growthP : 1.0;
    float spd = ( speedP > 0.0 ) ? speedP : 1.0;
    float hue = ( hueP > 0.0 ) ? hueP : 0.0;

    vec2 uv = gl_FragCoord.xy / resolution.xy;
    vec2 p = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;

    float t = time * 0.45 * spd; // clock only: audioAdvance integrates transients and sped the motion up on every surge
    float t_prog = clamp( interpolation, 0.0, 1.0 );
    // (squared since 04.12.2026: it rises from the ends with no slope.  As sin() it was steepest exactly at the
    // ends, and what it gates set off at its full pace in the first frame of the fade -- the bench with the
    // event piece and PresetEditor --transcheck just inside the ends)
    float mid_transition = sin( t_prog * 3.14159265 );
    mid_transition *= mid_transition;

    // Rayleigh-Taylor harmonic interface: y = y_0 + A * cos(kx) * exp(gamma*t)
    float k = 14.0 * fng;
    float wave = cos( p.x * k );
    float mushroom = sin( p.x * k * 2.0 ) * sin( p.y * 10.0 + t * 2.0 ) * 0.2 * grw;

    float interface_y = mix( -0.8, 0.8, t_prog )
                        + ( wave + mushroom ) * 0.15 * mid_transition * ( 1.0 + audioSwell * 0.7 );
    float dist_to_interface = p.y - interface_y;

    // Vortex roll-up displacement
    vec2 vortex_disp = vec2( sin( p.y * 15.0 ), cos( p.x * 15.0 ) ) * 0.03 * mid_transition;

    vec4 c1 = texture( tex1, fract( uv + vortex_disp ) );
    vec4 c0 = texture( tex0, fract( uv - vortex_disp ) );

    float wipe_mask = smoothstep( -0.05, 0.05, dist_to_interface );
    vec4  col = mix( c0, c1, wipe_mask );

    // Glowing fluid interface boundary
    float interface_glow = exp( -abs( dist_to_interface ) * 20.0 ) * mid_transition;
    col.rgb += interface_glow * vec3( 0.2, 0.9, 0.6 ) * ( 1.4 + audioKick * 0.56 );

    // (the key's hue through sin() since 04.12.2026: unwrapped it grows by a turn with every round of the circle
    // of fifths, and times the envelope it spun the colours through the fade the more, the longer the show ran)
    if ( audioChromaHue != 0.0 )
        col.rgb = hueRot( col.rgb, sin( audioChromaHue ) * mid_transition );
    if ( hue > 0.001 )
        col.rgb = hueRot( col.rgb, hue * mid_transition );

    fragColor = col;
}
