#version 330 core
/*****************************************************************************\
 *                              QuantumChromodynamicFluxTube.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  QUANTUM CHROMODYNAMIC FLUX TUBE: Microscopic QCD color field visualization.
 *
 *  Relativistic gluon flux tube strings connecting color-charged quarks (Red/Green/Blue) in a nucleon with
 *  non-Abelian SU(3) vacuum foam fluctuations and string tension bursts.
 *
 *  Audio Reactivity:
 *    audioAdvance -> drives continuous gluon flux tube vibration & quark rotation
 *    audioKick    -> flashes quark color charge singularities & flux tube string snaps
 *    audioCentroid-> modulates non-Abelian SU(3) vacuum fluctuation frequency
 *    audioSubBass -> expands nucleon color bag radius breathing
 *    audioChromaHue-> steers the fundamental RGB quark color charge spectrum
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

// Per-activation variety
uniform float speedP;       ///< Speed knob, 0..1.
uniform float tensionP;     ///< Tension knob, 0.7..1.5.
uniform float quarkRadiusP; ///< Quark radius knob, 0.5..0.9.
uniform float glowP;        ///< Glow / afterglow knob, 0..1.
uniform float hueP;         ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  Distance from point p to line segment (a, b)
 *
 * @param p  The point. (in)
 * @param a  One end. (in)
 * @param b  The other end. (in)
 *
 * @return
 *   The signed distance (a bound where the shape has no exact one).
 **/
float sdSegment( vec2 p, vec2 a, vec2 b )
{
    vec2  pa = p - a, ba = b - a;
    float h = clamp( dot( pa, ba ) / dot( ba, ba ), 0.0, 1.0 );
    return length( pa - ba * h );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution.xy ) / min( resolution.x, resolution.y );

    float spd = ( speedP > 0.01 ) ? speedP : 1.0;
    float tens = ( tensionP > 0.01 ) ? tensionP : 1.0;
    float q_r = ( quarkRadiusP > 0.01 ) ? quarkRadiusP : 0.65;
    float glw = ( glowP > 0.01 ) ? glowP : 1.0;

    float t = time * 0.192 * spd + audioAdvance * 0.192 * spd;
    // (03.12.2026: the frame follows the slow swell, V7d)
    // Time base + music push: audioAdvance ALONE stands still in quiet
    // music (the reported "looks like a still picture" class).

    // 3 Quarks (Red, Green, Blue) orbiting in a triangular nucleon bag
    float bag_r = ( q_r + 0.15 * sin( audioSwell * 2.5 ) + 0.1 * audioSwell );
    vec2  q1 = vec2( cos( t * 0.8 ), sin( t * 0.8 ) ) * bag_r;
    vec2  q2 = vec2( cos( t * 0.8 + 2.094395 ), sin( t * 0.8 + 2.094395 ) ) * bag_r;
    vec2  q3 = vec2( cos( t * 0.8 + 4.188790 ), sin( t * 0.8 + 4.188790 ) ) * bag_r;

    // Center Fermat / Torricelli junction point of the Y-shaped gluon flux tube
    vec2 junction = vec2( sin( t * 1.2 ), cos( t * 1.5 ) ) * 0.08;

    // Distance to 3 vibrating gluon flux tube strings meeting at junction
    float d_str1 = sdSegment( uv, q1, junction );
    float d_str2 = sdSegment( uv, q2, junction );
    float d_str3 = sdSegment( uv, q3, junction );

    // High-frequency quantum string vibrations along the tubes
    float string_vib = sin( uv.x * 25.0 + uv.y * 25.0 - t * 8.0 ) * ( 0.02 * tens );
    float min_string_dist = min( min( d_str1, d_str2 ), d_str3 ) + string_vib;

    // Distance to 3 quark charge nodes
    float d_q1 = length( uv - q1 );
    float d_q2 = length( uv - q2 );
    float d_q3 = length( uv - q3 );

    // Glowing flux tube string filaments
    float tube_glow = exp( -abs( min_string_dist ) * ( 26.0 + 14.0 * audioCentroid ) ) * glw;

    // Quark node glowing color charges (Red, Green, Blue)
    float q_glow1 = exp( -d_q1 * 18.0 ) * ( 1.2 + 2.5 * audioKick );
    float q_glow2 = exp( -d_q2 * 18.0 ) * ( 1.2 + 2.5 * audioKick );
    float q_glow3 = exp( -d_q3 * 18.0 ) * ( 1.2 + 2.5 * audioKick );

    vec3 quark_colors = vec3( q_glow1, q_glow2, q_glow3 );

    // Sample distorted background photo
    vec2 sample_uv = 1.0 - abs( fract( 0.5 * ( uv * 0.4 + vec2( t * 0.05, 0.0 ) + 0.5 ) ) * 2.0 - 1.0 );
    vec3 tex_col = img( sample_uv );

    // Gluon flux tube palette
    vec3 pal_tube = imgPalette( min_string_dist * 0.5 + t * 0.1 );
    vec3 flux_col = mix( tex_col, pal_tube, 0.4 ) * 0.35;

    // Combine glowing strings & quark color charges
    vec3 string_tint = vec3( 1.3, 1.2, 1.7 ) * tube_glow * ( 1.0 + 2.5 * audioKick );
    vec3 quark_tint = vec3( 1.6 * q_glow1, 1.4 * q_glow2, 1.8 * q_glow3 );

    vec3 final_col = flux_col + string_tint + quark_tint;

    // Junction center color singlet flash
    float junction_flash = exp( -length( uv - junction ) * 12.0 ) * ( 1.0 + 2.0 * audioKick );
    final_col += vec3( 1.8, 1.7, 1.9 ) * junction_flash;

    final_col = pow( max( final_col, 0.0 ), vec3( 0.88 ) );
    fragColor = vec4( clamp( final_col, 0.0, 1.0 ), 1.0 );
}
