#version 330 core
/*****************************************************************************\
 *                              QuantumSlipstream.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  QUANTUM SLIPSTREAM: An intense, high-speed journey through a warp tunnel.
 *
 *  Energetic, fluid-like bands of quantum energy twist and wrap around the camera, pulsating violently to the beat.
 *
 *    audioAdvance -> flight speed through the slipstream
 *    audioKick    -> high-frequency energy ripples and flashes
 *    audioSwell   -> tunnel width and overall brightness
 *    audioChromaHue-> palette offset for the quantum energies
 *
 *  Per-activation variety:
 *    twistP float amount of twisting in the tunnel (0.5..2.0)
 *    energyP float intensity of the energy bands (0.5..1.5)
 *    hueP float palette offset (0..6.28)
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
uniform float audioBassSlow;  ///< The low band over about a second, 0..1: geometry may follow it (rule V7d).
uniform float audioCentroid;  ///< Spectral centroid (brightness of the sound), 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

uniform float twistP;  ///< Twist knob, 0..1.
uniform float energyP; ///< Energy knob: intensity of the energy bands (0.5..1.5).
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
    vec3  pc = ( interpolation * textureLod( tex0, puv, 4.0 ) + ( 1.0 - interpolation ) * textureLod( tex1, puv, 4.0 ) )
                   .rgb;
    float pg = dot( pc, vec3( 0.333 ) );
    return mix( vec3( pg ), pc, 0.55 + 0.45 * audioValence );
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
    float tp = ( twistP > 0.01 ? twistP : 1.0 );
    float ep = ( energyP > 0.01 ? energyP : 1.0 );
    float hue = ( hueP > 0.01 ? hueP : 0.0 );

    // Normalize coordinates centered at 0
    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution.xy ) / resolution.y;

    // Polar coordinates
    float r = length( uv );
    float a = atan( uv.y, uv.x );

    // Warp speed
    // Halved: time*5 + advance*20 was the reported extreme flight.
    float z = time * 2.0 + audioAdvance * 6.0;

    // Tunnel twisting
    float twist = a + r * 2.0 * tp * sin( time * 0.2 + audioPhase ) + z * 0.1;

    // Create energy bands by sampling sine waves with different frequencies
    float band1 = sin( twist * 5.0 + z * 2.0 );
    float band2 = sin( twist * 8.0 - z * 1.5 );
    float band3 = sin( a * 12.0 + z * 3.0 + audioBassSlow * 5.0 ); // (the slow signal: it places the pattern, rule V7d,
                                                                   // 03.12.2026)

    // Interference pattern
    float pattern = band1 * band2 + band3 * 0.5;
    pattern = smoothstep( 0.2, 0.8, abs( pattern ) );

    // Distance from center determines intensity (creating a tunnel effect)
    float tunnel_width = 0.3 + 0.2 * audioSwell;
    float intensity = tunnel_width / ( r + 0.05 );

    // Color mapping based on polar angle and time
    vec3 col1 = imgPalette( 0.2 + audioCentroid * 0.2 );
    vec3 col2 = imgPalette( 0.8 + audioKick * 0.1 );

    vec3 col = mix( col1, col2, sin( twist * 3.0 ) * 0.5 + 0.5 );

    // Apply pattern and intensity
    col *= pattern * intensity * intensity * ep;

    // Flash effect on kick
    col += col2 * ( audioKick * 1.5 ) * ( 1.0 / ( r * 10.0 + 1.0 ) );

    // Add some noise/particles flying past
    float particle_noise = fract( sin( dot( vec2( a, 1.0 / r + z ), vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
    float particles = step( 0.98, particle_noise );
    col += col1 * particles * 5.0 * ( 1.0 + audioKick );

    if ( hue > 0.001 )
        col = hueRot( col, 0.2 * sin( hue ) );

    // Soft-knee exposure
    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    // The light above white is kept (block L, 16-bit intermediates); an 8-bit target cuts it at 1.
    fragColor = vec4( clamp( cat_tone, 0.0, 3.0 ), 1.0 );
}
