#version 330 core
/*****************************************************************************\
 *                              CherenkovRadiationWakefield.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CHERENKOV RADIATION WAKEFIELD: Relativistic charged particle wakefield traversing a dense dielectric medium.
 *
 *  Emits superluminal Cherenkov shockwave cones, plasma bubble cavitation cavities, travelling optical Mach
 *  fringes, and photo-driven dielectric polarization glow.
 *
 *    audioAdvance -> drives relativistic particle beam & shockwave propagation
 *    audioKick    -> triggers high-gradient plasma cavitation detonations
 *    audioSwell   -> modulates Cherenkov cone opening angle & optical dispersion
 *    audioSwell   -> intensifies background dielectric polarization glow
 *    audioBassSlow   -> pulses plasma wakefield bubble diameter
 *
 *  Per-activation variety:
 *    machP    float Cherenkov Mach angle & dispersion       (0.6..1.8)
 *    bubbleP  float plasma wakefield cavity scale           (0.5..2.0)
 *    fringeP  float optical interference fringe density     (1.0..3.5)
 *    glowP    float dielectric polarization luminance       (0.8..2.5)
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
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioMid;       ///< Mid band level, 0..1.
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioFlux;      ///< Spectral flux (how fast the spectrum changes), 0..1.

uniform float machP;   ///< Mach knob: Cherenkov Mach angle & dispersion, 0.6..1.8.
uniform float bubbleP; ///< Bubble knob: plasma wakefield cavity scale, 0.5..2.
uniform float fringeP; ///< Fringe knob: optical interference fringe density, 1..3.5.
uniform float glowP;   ///< Glow / afterglow knob, 0..1.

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
    float t = time * 0.4 + audioAdvance * 0.35;

    // Beam axis & coordinate transformation
    vec2 p = uv;
    p.y += sin( p.x * 2.5 + t * 0.8 ) * 0.08;

    // The beam runs from x = -1.5 to 1.5 and starts over; its cone covers the whole frame when it is off the left edge
    // and nothing when off the right, so the cone fades in at the start of a run and out at its end -- until
    // 02.12.2026 the whole frame of fringes appeared in one frame at every restart (the jump screening of that day).
    float run_ph = fract( t * 0.3 );
    float run_on = smoothstep( 0.0, 0.12, run_ph ) * ( 1.0 - smoothstep( 0.88, 1.0, run_ph ) );
    float beam_pos = run_ph * 3.0 - 1.5;
    float dx = p.x - beam_pos;
    float r = abs( p.y );

    // Cherenkov cone geometry (Mach angle)
    // (the cone's angle on the swell, not on the centroid, as V7d has it for geometry: the fringes are 27 to the unit
    // of cone_d, and when the sound changed, the centroid -- smoothed over half a second -- still moved the far part
    // of the cone by a fringe within a few frames; 03.12.2026)
    float mach_angle = ( 0.75 + 0.25 * sin( audioSwell * 3.14 ) ) * ( machP > 0.01 ? machP : 1.0 );
    float cone_d = dx * mach_angle - r;
    float in_cone = smoothstep( 0.0, 0.15, cone_d ) * run_on;

    // Plasma wakefield cavitation bubbles
    float bubble_freq = 5.0 * ( bubbleP > 0.01 ? bubbleP : 1.0 );
    // The bubbles' phase along the frame, not from the beam: dx jumps by 3 when the beam starts over, and the bands of
    // bubbles across the whole frame jumped with it every 8 s (the catalogue bench, 03.12.2026).
    float bubble_phase = p.x * bubble_freq + t * 4.0;
    float bubble_cavity = exp( -r * ( 6.0 - 2.0 * audioBassSlow ) ) * ( 0.5 + 0.5 * cos( bubble_phase ) );

    // Optical Mach fringes & high-gradient interference
    float fringe_density = 18.0 * ( fringeP > 0.01 ? fringeP : 1.5 );
    float fringes = sin( cone_d * fringe_density + audioPhase * 2.0 ) * 0.5 + 0.5;
    fringes *= in_cone * exp( -max( 0.0, -dx ) * 0.8 );

    // Core ionization spark
    // (03.12.2026: the drums' light at 40 %, the catalogue bench counted it as flicker or a jump)
    float spark = exp( -dot( vec2( dx, p.y ), vec2( dx, p.y ) ) * 45.0 ) * ( 1.0 + 1.2 * audioKick );

    // Dielectric background polarization
    vec2 bg_uv = gl_FragCoord.xy / resolution;
    vec3 photo_bg = img( bg_uv );

    // Color synthesis: Deep Cherenkov blue-violet identity tinted with photo palette
    vec3 cherenkov_blue = vec3( 0.08, 0.45, 1.0 );
    vec3 violet_glow = vec3( 0.55, 0.15, 0.95 );
    vec3 shock_tint = palTint( mix( cherenkov_blue, violet_glow, fringes ), cone_d * 0.2, 0.28 );

    vec3 col = photo_bg * 0.25;
    col += shock_tint * ( in_cone * 0.8 + fringes * 0.6 ) * ( glowP > 0.01 ? glowP : 1.2 );
    col += palTint( vec3( 0.2, 0.8, 1.0 ), p.x * 0.1, 0.25 ) * bubble_cavity * ( 0.8 + 0.6 * audioSwell );
    col += vec3( 0.8, 0.95, 1.0 ) * spark;

    // Kick flash
    // (with the run: its colour is the cone's, which turns over when the beam starts over)
    col += shock_tint * audioKick * 0.35 * run_on;

    // Soft knee compression
    col /= 1.0 + 0.35 * max( col.r, max( col.g, col.b ) );
    fragColor = vec4( clamp( col, 0.0, 1.0 ), 1.0 );
}
