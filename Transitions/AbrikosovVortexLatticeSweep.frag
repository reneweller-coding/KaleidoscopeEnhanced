#version 330 core
/*****************************************************************************\
 *                              AbrikosovVortexLatticeSweep.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TRANSITION ABRIKOSOV VORTEX LATTICE SWEEP: Type-II superconductor vortex lattice.
 *
 *  A triangular lattice of quantized magnetic flux vortices (Abrikosov lattice) sweeps across the screen, each
 *  vortex carrying 2pi phase winding that rotates and transitions between scenes.
 *
 *    interpolation -> sweeps superconducting flux penetration front across viewport
 *    audioKick     -> flashes quantized vortex core magnetic singularity points
 *    audioSwell    -> drives vortex lattice triangular constant & Kelvin waves
 *
 *  Per-activation variety:
 *    vortexP float Abrikosov vortex density & lattice scale (0.5..2.2)
 *    sweepP  float flux front sweep velocity ratio          (0.5..2.0)
 *    speedP  float animation speed multiplier               (0.5..2.0)
 *    hueP    float vortex core magnetic hue offset          (0..6.28)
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

uniform float vortexP; ///< Vortex knob: Abrikosov vortex density & lattice scale (0.5..2.2).
uniform float sweepP;  ///< Sweep knob: flux front sweep velocity ratio, 0.5..2.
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

/**  2D rotation matrix.
 *
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The rotation matrix.
 **/
mat2 rot2D( float a )
{
    float c = cos( a ), s = sin( a );
    return mat2( c, -s, s, c );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float vrt = ( vortexP > 0.0 ) ? vortexP : 1.0;
    float swp = ( sweepP > 0.0 ) ? sweepP : 1.0;
    float spd = ( speedP > 0.0 ) ? speedP : 1.0;
    float hue = ( hueP > 0.0 ) ? hueP : 0.0;

    vec2 uv = gl_FragCoord.xy / resolution.xy;
    vec2 p = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;

    float t = time * 0.2727 * spd; // clock rate measured down to about 1.2/255 of change per frame (PresetEditor
                                   // --transprofile); it spun many times that and read as frantic
    float t_prog = clamp( interpolation, 0.0, 1.0 );
    // (squared since 04.12.2026: it rises from the ends with no slope.  As sin() it was steepest exactly at the
    // ends, and what it gates set off at its full pace in the first frame of the fade -- the bench with the
    // event piece and PresetEditor --transcheck just inside the ends)
    float mid_transition = sin( t_prog * 3.14159265 );
    mid_transition *= mid_transition;

    // Triangular Abrikosov lattice coordinates
    vec2  hex_p = p * 16.0 * vrt;
    float h1 = sin( hex_p.x + t );
    float h2 = sin( -0.5 * hex_p.x + 0.866 * hex_p.y - t );
    float h3 = sin( -0.5 * hex_p.x - 0.866 * hex_p.y - t );

    // Ginzburg-Landau order parameter approximation: |psi|^2 -> 0 in vortex cores
    float order_param = clamp( ( h1 * h1 + h2 * h2 + h3 * h3 ) / 1.5, 0.0, 1.0 );
    float vortex_core = 1.0 - order_param;

    // 2pi phase winding displacement around vortex cores
    float phase_angle = atan( h2, h1 );
    vec2  vortex_disp = vec2( cos( phase_angle ), sin( phase_angle ) ) * vortex_core * 0.04 * mid_transition
                        * ( 1.0 + audioSwell * 0.7 );

    vec4 c1 = texture( tex1, fract( uv + vortex_disp ) );
    vec4 c0 = texture( tex0, fract( uv - vortex_disp ) );

    // Sweep front. `swp` used to multiply the front's POSITION, so it also set
    // where the sweep ends: at the bottom of sweepP's 0.5..2.0 registration the
    // front stopped at 0.6 while the frame reaches |p.x| = 0.889, leaving the
    // right ~18% of the picture showing the NEW scene on the first frame of the
    // fade (measured mean endpoint error 26/255). The travel is now a fixed
    // span that always clears the frame, and the parameter reshapes the PACING
    // instead -- pow keeps 0->0 and 1->1 exactly, so both endpoints stay
    // pixel-exact for every sweepP.
    // Guarded because GLSL evaluates pow as exp2(y*log2(x)): pow(0.0, y) goes
    // through log2(0) = -inf and can return NaN on some drivers.
    // (eased at both ends since 04.12.2026: pow( t_prog, 1 / sweepP ) set off at up to twice the mean pace in the first
    // frame of the fade -- the bench with the event piece)
    float sweep_front = mix( -1.2, 1.2, smoothstep( 0.0, 1.0, ( t_prog > 0.0 ) ? pow( t_prog, 1.0 / swp ) : 0.0 ) );
    float dist_to_front = p.x - sweep_front;
    float wipe_mask = smoothstep( -0.04, 0.04, dist_to_front );

    vec4 col = mix( c0, c1, wipe_mask );

    // Glowing magnetic flux cores (quantum vortex lines)
    float core_glow = pow( vortex_core, 3.0 ) * mid_transition;
    // (at 0.9 since 04.12.2026, the kick at 40 % of it: the glow lies over the whole frame, and at 1.5 it rose within a
    // few frames of a 2 s fade -- five times the motion around it on the bench with the event piece)
    col.rgb += core_glow * vec3( 0.2, 0.95, 1.0 ) * ( 0.9 + audioKick * 0.36 );

    // (the key's hue through sin() since 04.12.2026: unwrapped it grows by a turn with every round of the circle
    // of fifths, and times the envelope it spun the colours through the fade the more, the longer the show ran)
    if ( audioChromaHue != 0.0 )
        col.rgb = hueRot( col.rgb, sin( audioChromaHue ) * mid_transition );
    if ( hue > 0.001 )
        col.rgb = hueRot( col.rgb, hue * mid_transition );

    fragColor = col;
}
