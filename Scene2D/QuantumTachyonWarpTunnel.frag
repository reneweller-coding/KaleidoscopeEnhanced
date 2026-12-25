#version 330 core
/*****************************************************************************\
 *                              QuantumTachyonWarpTunnel.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  QUANTUM TACHYON WARP TUNNEL: Superluminal tachyon warp tunnel with Cherenkov radiation shock cones, relativistic
 *  optical headlight beaming, hyper-speed star streaks, and high-energy spacetime compression pulses.
 *
 *  Audio Reactivity:
 *    audioAdvance -> drives extreme superluminal warp flight progression
 *    audioKick    -> flashes Cherenkov shockwave cones & hyperdrive burst
 *    audioCentroid-> sharpens radial tachyon streak resolution & color temperature
 *    audioSubBass -> expands warp tunnel diameter breathing
 *    audioChromaHue-> steers the Cherenkov blue-to-hyperviolet spectrum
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
uniform float audioSubBass;   ///< Sub-bass band level, 0..1.
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioMid;       ///< Mid band level, 0..1.
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioFlux;      ///< Spectral flux (how fast the spectrum changes), 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

// Per-activation variety
uniform float speedP;   ///< Speed knob, 0..1.
uniform float warpP;    ///< Warp knob, 0.8..1.6.
uniform float streaksP; ///< Streaks knob, 0.7..1.5.
uniform float glowP;    ///< Glow / afterglow knob, 0..1.
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    float ang = audioChromaHue + audioAdvance * 0.04 + t * 6.2831853 + hueP;
    float rad = 0.16 + 0.08 * sin( audioAdvance * 0.013 );
    // the photo at a coarse mip (~64 texels): the point drifts with the key, and at full detail every fine line it
    // crossed flashed the palette for a few frames (the jump screening of 02.12.2026)
    vec2  puv = clamp( vec2( 0.5 ) + rad * vec2( cos( ang ), sin( ang ) ), 0.0, 1.0 );
    vec3  pc = ( interpolation * textureLod( tex0, puv, 4.0 ) + ( 1.0 - interpolation ) * textureLod( tex1, puv, 4.0 ) )
                   .rgb;
    float pg = dot( pc, vec3( 0.333 ) );
    return mix( vec3( pg ), pc, 0.55 + 0.45 * audioValence );
}

/**  Overall level of the photo currently on the texture units, from a fixed 5-tap grid.
 *
 * @return
 *   The photo's average level, 0..1.
 *
 * The tunnel wall is the photo itself, so a bright photo left the Cherenkov rings, the streaks and the singularity
 * flare no headroom at all. The probe rides the tex0/tex1 crossfade, so the gain it feeds can never pop, and being one
 * number for the whole frame it rescales exposure without touching local contrast.
 **/
float photoLevel()
{
    vec3 s = img( vec2( 0.25, 0.25 ) ) + img( vec2( 0.75, 0.25 ) )
             + img( vec2( 0.25, 0.75 ) ) + img( vec2( 0.75, 0.75 ) )
             + img( vec2( 0.50, 0.50 ) );
    return dot( s * 0.2, vec3( 0.299, 0.587, 0.114 ) );
}

/**  A glow of a tint that saturates instead of clipping: as bright as tint * x while that is small, then toward the
 * tint at full strength (its brightest channel at cap) -- the hue stays.
 *
 * @param tint  The glow's colour per unit of x. (in)
 * @param x     The glow's strength, 0.. (in)
 * @param cap   The brightest channel's limit. (in)
 *
 * @return
 *   The glow's colour.
 *
 * min( tint * x, vec3( cap ) ) clipped every channel to cap, and every bright band became one flat white (17.10.2026).
 **/
vec3 glowSat( vec3 tint, float x, float cap )
{
    float m = max( tint.r, max( tint.g, tint.b ) );
    return tint / m * cap * ( 1.0 - exp( -max( x, 0.0 ) * m / cap ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution.xy ) / min( resolution.x, resolution.y );

    float spd = ( speedP > 0.01 ) ? speedP : 1.0;
    float wrp = ( warpP > 0.01 ) ? warpP : 1.2;
    float strk = ( streaksP > 0.01 ) ? streaksP : 1.0;
    float glw = ( glowP > 0.01 ) ? glowP : 1.0;

    float t = time * 0.45 * spd + audioAdvance * 0.36 * spd; // Zeit-Basis:
    // audioAdvance alone stands still in quiet music ("looks like a still picture").

    float r = max( 0.01, length( uv ) );
    float a = atan( uv.y, uv.x );

    // Relativistic headlight compression towards center: r -> r^(1/gamma)
    float gamma = 1.6 + 0.5 * audioSwell;
    // (03.12.2026: the frame follows the slow swell, V7d)
    // Sub-bass widens the tunnel throat by dilating the radial coordinate the
    // cylindrical mapping is built from -- the -t*4.0 flight term stays
    // untouched so the accumulated warp phase is never remapped.
    float r_tun = max( 0.01, r / ( 1.0 + 0.35 * audioBassSlow ) );
    float r_rel = pow( r_tun, 1.0 / gamma );

    // Warp tunnel cylindrical coordinates: (angle a, depth z = 1/r)
    float z_tunnel = ( 1.0 / r_rel ) * wrp - t * 4.0;

    // Cherenkov radiation shock cone rings
    float cherenkov_cone = abs( sin( z_tunnel * 1.5 + t * 2.0 ) );
    float cone_glow = exp( -cherenkov_cone * 8.0 ) * glw;

    // High-speed radial tachyon light streaks
    // Tonal brightness raises the angular streak count and narrows the
    // smoothstep band, so bright material resolves into many thin filaments
    // while dark material leaves a few soft ones.
    // (two whole numbers of streaks, the brighter music fading the finer set in: a number in between left a cut to the
    // left of the middle, and every streak slid with the sound)
    float streaks_a = floor( 24.0 * strk + 0.5 ), streaks_b = floor( 24.0 * 1.4 * strk + 0.5 );
    float sway = sin( z_tunnel * 0.5 ) * 3.0;
    float streak_glow = mix( smoothstep( 0.85, 1.0, abs( sin( a * streaks_a + sway ) ) ),
                             smoothstep( 0.95, 1.0, abs( sin( a * streaks_b + sway ) ) ),
                             clamp( audioCentroid, 0.0, 1.0 ) )
                        * ( 1.0 + 2.0 * audioHigh );

    // Sample distorted background photo
    // (there and back, round the tunnel and along it: its edges would cross the wall)
    vec2 sample_uv = abs( fract( vec2( a / 6.2831853 + 0.5, z_tunnel * 0.075 ) ) * 2.0 - 1.0 );
    vec3 tex_col = img( sample_uv );

    // Cherenkov electric-blue / violet / magenta palette
    vec3 pal_base = imgPalette( z_tunnel * 0.1 + 0.2 );
    // Hold the tunnel wall back to a fixed dark base -- Cherenkov light only
    // reads against dark spacetime, and with a bright photo the wall alone
    // already sat near 1.0 so every glow below was clipped away on top of it.
    float exp_gain = clamp( 0.22 / max( 0.05, photoLevel() ), 0.22, 2.4 );
    vec3  col = mix( tex_col, pal_base, 0.45 ) * exp_gain;

    // Add glowing Cherenkov shock rings & tachyon streaks
    // The tint constants exceed 1.0 per channel, so the TINTED vectors carry
    // the caps -- bounding only the scalar glows left vec3(0.2,1.3,1.9) * it
    // free to reach 6.7 on a kick.
    vec3 cherenkov_tint = glowSat( vec3( 0.2, 1.3, 1.9 ), cone_glow * ( 1.0 + 2.5 * audioKick ), 1.0 );
    // Colour temperature follows the same brightness cue: dark lows tint the
    // streaks amber, bright highs push them to cold hyperviolet. Both ends
    // stay at or below the original tint peaks, so no extra light is added.
    vec3 streak_temp = mix( vec3( 1.6, 1.3, 1.0 ), vec3( 1.2, 1.4, 1.9 ), audioCentroid );
    vec3 streak_tint = min( streak_temp * streak_glow * ( 0.8 + 1.5 * audioKick ), vec3( 0.95 ) );

    col += cherenkov_tint + streak_tint;

    // Center hyperdrive singularity flare. It stays the brightest thing on
    // screen, but bounded: 2.0 + 4.0 * kick on a tint peaking at 2.0 put this
    // single term at 12.0 per channel over the whole tunnel throat.
    float center_flare = exp( -r * 12.0 ) * ( 2.0 + 4.0 * audioKick );
    col += glowSat( vec3( 1.6, 1.7, 2.0 ), center_flare, 1.35 );

    // Vignette & gamma
    col = pow( max( col, 0.0 ), vec3( 0.88 ) );
    vec3 cat_tone = clamp( col, 0.0, 1.0 );
    cat_tone /= 1.0 + 0.30 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( cat_tone, 1.0 );
}
