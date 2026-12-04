#version 330 core
/*****************************************************************************\
 *                              AnamorphicFlareSweep.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TRANSITION ANAMORPHIC FLARE SWEEP: Cinematic anamorphic lens flare transition.
 *
 *  A horizontal laser streak and luminous cylindrical flare bar sweeps across the frame, wiping the outgoing scene
 *  and leaving the incoming scene behind.
 *
 *    interpolation -> drives the horizontal anamorphic flare position across screen
 *    audioKick     -> flashes intense laser core emission and horizontal streaks
 *    audioSwell    -> sharpens the flare lines (slow)
 *
 *  Per-activation variety:
 *    flareP float flare beam width & intensity     (0.5..2.2)
 *    sweepP float sweep angle tilt                 (0.5..2.0)
 *    speedP float animation speed multiplier       (0.5..2.0)
 *    hueP   float anamorphic flare hue offset      (0..6.28)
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

uniform float flareP; ///< Flare knob: flare beam width & intensity, 0.5..2.2.
uniform float sweepP; ///< Sweep knob: sweep angle tilt, 0.5..2.
uniform float speedP; ///< Speed knob, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    float flr = ( flareP > 0.0 ) ? flareP : 1.0;
    float swp = ( sweepP > 0.0 ) ? sweepP : 1.0;
    float spd = ( speedP > 0.0 ) ? speedP : 1.0;
    float hue = ( hueP > 0.0 ) ? hueP : 0.0;

    vec2 uv = gl_FragCoord.xy / resolution.xy;
    vec2 p = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;

    float t = time * 0.4 * spd; // clock only: audioAdvance integrates transients and sped the motion up on every surge
    float t_prog = clamp( interpolation, 0.0, 1.0 );
    // (squared since 04.12.2026: it rises from the ends with no slope.  As sin() it was steepest exactly at the
    // ends, and what it gates set off at its full pace in the first frame of the fade -- the bench with the
    // event piece and PresetEditor --transcheck just inside the ends)
    float mid_t = sin( t_prog * 3.14159265 );
    mid_t *= mid_t;

    // Flare sweep front moving left to right
    float sweep_x = mix( -0.2, 1.2, t_prog );
    float dist_to_flare = uv.x - sweep_x + p.y * 0.15 * ( swp - 1.0 );

    // Horizontal anamorphic streak: exp(-|y| * scale).  audioHigh sharpens the
    // lens flare lines by steepening the exponential falloffs — a pure profile
    // change, no position moves.  mid_t is zero at both fade endpoints, so the
    // profile there is exactly the un-driven one (and both terms are only ever
    // added through mid_transition anyway).
    float line_sharp = 1.0 + audioSwell * 0.8 * mid_t;
    float horiz_streak = exp( -abs( p.y ) * 20.0 * line_sharp ) * exp( -abs( dist_to_flare ) * 8.0 * line_sharp );
    float vertical_bar = exp( -abs( dist_to_flare ) * 25.0 * line_sharp / flr );

    // Cylindrical lens distortion near the flare — windowed by the envelope:
    // ungated, its exponential tail still warped the frame edge while the
    // sweep was parked just off-screen at the fade endpoints.
    float lens_distort = exp( -abs( dist_to_flare ) * 10.0 ) * sign( dist_to_flare ) * 0.04 * mid_t;
    vec2  warp_uv = uv + vec2( lens_distort, 0.0 );

    vec4 c1 = texture( tex1, fract( warp_uv ) );
    vec4 c0 = texture( tex0, fract( warp_uv ) );

    float wipe_mask = smoothstep( -0.05, 0.05, dist_to_flare );
    vec4  col = mix( c0, c1, wipe_mask );

    // Cinematic anamorphic blue flare
    vec3 flare_blue = vec3( 0.15, 0.7, 1.0 );
    vec3 flare_core = vec3( 1.0, 0.98, 0.9 );

    // (squared since 04.12.2026: it rises from the ends with no slope.  As sin() it was steepest exactly at the
    // ends, and what it gates set off at its full pace in the first frame of the fade -- the bench with the
    // event piece and PresetEditor --transcheck just inside the ends)
    float mid_transition = sin( t_prog * 3.14159265 );
    mid_transition *= mid_transition;
    col.rgb += vertical_bar * flare_blue * ( 1.5 + audioKick * 0.6 ) * mid_transition;
    col.rgb += horiz_streak * flare_core * ( 2.0 + audioKick * 0.8 ) * mid_transition;

    // (the key's hue through sin() since 04.12.2026: unwrapped it grows by a turn with every round of the circle
    // of fifths, and times the envelope it spun the colours through the fade the more, the longer the show ran)
    if ( audioChromaHue != 0.0 )
        col.rgb = hueRot( col.rgb, sin( audioChromaHue ) * mid_transition );
    if ( hue > 0.001 )
        col.rgb = hueRot( col.rgb, hue * mid_transition );

    fragColor = col;
}
