#version 330 core
/*****************************************************************************\
 *                              SpintronicDomainWallRacetrack.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SPINTRONIC DOMAIN WALL RACETRACK: Nanowire racetrack memory array.
 *
 *  Topologically protected chiral magnetic domain walls driven by spin-transfer torque pulses race across parallel
 *  tracks with magnetoresistive fringes and spin-wave ripples.
 *
 *    audioAdvance -> drives spin-polarized electrical current & domain wall drift
 *    audioKick    -> flashes Barkhausen depinning transitions and magnetic pulses
 *    audioSwell   -> widens magnetic track cross-section & domain wall luminescence
 *    audioCentroid-> shifts anisotropic magnetoresistance color spectra
 *    audioHigh    -> excites high-frequency magnon spin-wave ripple fringes
 *
 *  Per-activation variety:
 *    trackPitchP float nanowire track packing density         (2.0..6.0)
 *    wallWidthP  float domain wall transition thickness       (0.4..1.8)
 *    magnonP     float spin-wave magnon ripple frequency      (8.0..24.0)
 *    torqueP     float spin-transfer torque drift velocity    (0.5..2.2)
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

uniform float trackPitchP; ///< Track pitch knob: nanowire track packing density, 2..6.
uniform float wallWidthP;  ///< Wall width knob: domain wall transition thickness, 0.4..1.8.
uniform float magnonP;     ///< Magnon knob: spin-wave magnon ripple frequency, 8..24.
uniform float torqueP;     ///< Torque knob: spin-transfer torque drift velocity, 0.5..2.2.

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

    // Parallel nanowire racetrack tracks
    float pitch = ( trackPitchP > 0.01 ? trackPitchP : 4.0 );
    float track_id = floor( uv.y * pitch );
    float local_y = fract( uv.y * pitch ) - 0.5;

    // Spin-transfer torque drift along track (alternating direction per track)
    float dir = mod( track_id, 2.0 ) == 0.0 ? 1.0 : -1.0;
    float v_drift = ( torqueP > 0.01 ? torqueP : 1.2 ) * dir;
    float track_x = uv.x + t * v_drift * 0.35 + track_id * 0.25;

    // Chiral domain wall magnetization pattern M_z(x) = tanh((x - x_0) / Delta)
    float wall_width = ( wallWidthP > 0.01 ? wallWidthP : 1.0 );
    float domain_phase = track_x * 3.5;
    float mz = sin( domain_phase );

    // Domain wall location (where mz crosses 0)
    float wall_dist = abs( fract( domain_phase / 3.14159265 + 0.5 ) - 0.5 ) * 3.14159265;
    float wall_glow = exp( -wall_dist * 8.0 / max( wall_width, 0.1 ) ) * ( 1.0 + 3.0 * audioKick );

    // Magnon spin-wave ripples emitted from moving domain walls
    float magnon_freq = ( magnonP > 0.01 ? magnonP : 16.0 );
    float spin_waves = sin( track_x * magnon_freq - t * 4.0 + audioPhase ) * 0.5 + 0.5;
    spin_waves *= ( 0.6 + 0.8 * audioHigh );

    // Nanowire track boundary mask
    float in_track = smoothstep( 0.46, 0.38, abs( local_y ) );
    float track_edge = exp( -abs( abs( local_y ) - 0.42 ) * 25.0 );

    // Palette assignment from photo arc
    float pal_angle = fract( domain_phase * 0.159 + track_id * 0.08 + audioCentroid );
    vec3  col_domain = imgPalette( pal_angle );
    vec3  col_wall = imgPalette( fract( pal_angle + 0.5 ) ) * 2.2;
    vec3  col_wave = imgPalette( fract( track_x * 0.2 + 0.33 ) );

    // Sample background photo
    vec2 bg_uv = gl_FragCoord.xy / resolution;
    vec3 bg = img( bg_uv ) * 0.25;

    vec3 col = bg;
    col += col_domain * in_track * ( 0.65 + 0.35 * mz ) * ( 0.8 + 0.4 * audioSwell );
    col += col_wall * in_track * wall_glow;
    col += col_wave * in_track * spin_waves * 0.8;
    col += vec3( 0.9, 0.95, 1.0 ) * track_edge * 1.5;
    col += col_wall * ( audioKick * 0.35 );

    // Soft knee compression
    col /= 1.0 + 0.35 * max( col.r, max( col.g, col.b ) );
    fragColor = vec4( clamp( col, 0.0, 1.0 ), 1.0 );
}
