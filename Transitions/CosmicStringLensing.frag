#version 330 core
/*****************************************************************************\
 *                              CosmicStringLensing.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TRANSITION COSMIC STRING LENSING: Relativistic topological cosmic string deficit angle.
 *
 *  A 1D GUT-scale cosmic string passes across spacetime, cutting a conical deficit angle (Delta_theta = 8 pi G mu)
 *  that duplicates and shears the image into dual wedge copies, fusing smoothly into the incoming scene.
 *
 *    interpolation -> sweeps cosmic string position across the cosmological horizon
 *    audioKick     -> flashes relativistic cosmic string core mass-energy density
 *    audioSwell    -> widens conical spacetime deficit angle
 *
 *  Per-activation variety:
 *    tensionP float cosmic string tension G*mu scale     (0.5..2.2)
 *    deficitP float angular wedge shear magnitude        (0.5..2.0)
 *    speedP   float animation speed multiplier           (0.5..2.0)
 *    hueP     float GUT string core emission hue offset  (0..6.28)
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

uniform float tensionP; ///< Tension knob: cosmic string tension G*mu scale, 0.5..2.2.
uniform float deficitP; ///< Deficit knob: angular wedge shear magnitude, 0.5..2.
uniform float speedP;   ///< Speed knob, 0..1.
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    float tns = ( tensionP > 0.0 ) ? tensionP : 1.0;
    float dfc = ( deficitP > 0.0 ) ? deficitP : 1.0;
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

    // Cosmic string position moving across the frame
    float string_x = mix( -1.2, 1.2, t_prog );
    float dist_to_string = p.x - string_x;

    // Conical metric deficit angle jump: Delta_theta = 8 pi G mu
    float deficit_angle = 0.05 * tns * dfc * mid_transition * ( 1.0 + audioSwell * 0.7 );
    float wedge_offset = sign( dist_to_string ) * deficit_angle;

    vec2 warp_uv = uv + vec2( wedge_offset, 0.0 );

    vec4 c1 = texture( tex1, fract( warp_uv ) );
    vec4 c0 = texture( tex0, fract( warp_uv ) );

    float wipe_mask = smoothstep( -0.02, 0.02, dist_to_string );
    vec4  col = mix( c0, c1, wipe_mask );

    // Glowing 1D cosmic string core line
    float string_core = exp( -abs( dist_to_string ) * 35.0 ) * mid_transition;
    vec3  core_color = mix( vec3( 0.2, 0.9, 1.0 ), vec3( 1.0, 0.98, 0.9 ), string_core );
    col.rgb += string_core * core_color * ( 1.6 + audioKick * 0.64 );

    // (the key's hue through sin() since 04.12.2026: unwrapped it grows by a turn with every round of the circle
    // of fifths, and times the envelope it spun the colours through the fade the more, the longer the show ran)
    if ( audioChromaHue != 0.0 )
        col.rgb = hueRot( col.rgb, sin( audioChromaHue ) * mid_transition );
    if ( hue > 0.001 )
        col.rgb = hueRot( col.rgb, hue * mid_transition );

    fragColor = col;
}
