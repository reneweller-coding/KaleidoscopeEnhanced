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
 *    audioKick    -> a flash of the tunnel's light and the particles (at most 40 %)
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
    // (the arms around the angle are whole numbers in const declarations since 04.12.2026: the modulation moved the
    // literal 12.0 by 20 %, and a non-whole count of arms cuts a seam where atan() wraps, left of the centre)
    const float kArms1 = 5.0, kArms2 = 8.0, kArms3 = 12.0, kArmsCol = 3.0;
    float       band1 = sin( twist * kArms1 + z * 2.0 );
    float       band2 = sin( twist * kArms2 - z * 1.5 );
    float       band3 = sin( a * kArms3 + z * 3.0 + audioBassSlow * 5.0 ); // (the slow signal: it places the pattern,
                                                                           // rule V7d, 03.12.2026)

    // Interference pattern
    float pattern = band1 * band2 + band3 * 0.5;
    pattern = smoothstep( 0.2, 0.8, abs( pattern ) );

    // Distance from center determines intensity (creating a tunnel effect)
    float tunnel_width = 0.3 + 0.2 * audioSwell;
    float intensity = tunnel_width / ( r + 0.05 );

    // Color mapping based on polar angle and time
    vec3 col1 = imgPalette( 0.2 + audioCentroid * 0.2 );
    vec3 col2 = imgPalette( 0.8 + audioSwell * 0.1 ); // (on the swell since 04.12.2026: the kick moved the colour)

    vec3 col = mix( col1, col2, sin( twist * kArmsCol ) * 0.5 + 0.5 );

    // Apply pattern and intensity
    col *= pattern * intensity * intensity * ep;

    // Flash effect on kick
    // (40 % over the tunnel's own light since 04.12.2026: 1.5 x the kick added light from nothing at the centre)
    col *= 1.0 + 0.4 * audioKick / ( r * 10.0 + 1.0 );

    // Particles flying past: round streaks on a lattice in (angle, depth) that the flight carries outward
    // (since 04.12.2026: a hash of every pixel's depth, new each frame, was TV static over the whole frame -- 2 frames
    // of the whole frame alternating and 4 blinking tiles on the bench with the event piece; a particle now keeps its
    // place in depth, is drawn as the streak it covers in about a frame, and fades in away from the vanishing point;
    // 0 and 0 after)
    float       dep = 1.0 / max( r, 0.02 ) + z;
    const float kSectors = 48.0;
    const vec3  kHashK = vec3( 0.1031, 0.1030, 0.0973 ); // (a const: the modulation must not move a hash's factors)
    const float kHashAdd = 33.33;
    float       fa = ( a / 6.2831853 + 0.5 ) * kSectors;
    float       ia = floor( fa );
    float       rho = 0.004 + 0.01 * r;
    float       parts = 0.0;
    for ( int k = -1; k <= 1; ++k )
    {
        float jd = floor( dep ) + float( k );
        vec2  cid = vec2( mod( ia, kSectors ), jd );
        vec3  h3 = fract( vec3( cid.xyx ) * kHashK );
        h3 += dot( h3, h3.yzx + kHashAdd );
        h3 = fract( ( h3.xxy + h3.yzz ) * h3.zyx );
        float head = jd + 0.35 + 0.3 * h3.y;                          // the streak's head in depth
        float dd = max( abs( dep - ( head - 0.125 ) ) - 0.125, 0.0 ); // 0.25 of depth behind it: about a frame
        float da = ( fa - ( ia + 0.3 + 0.4 * h3.x ) ) * ( 6.2831853 / kSectors );
        float dist = length( vec2( dd * r * r, da * r ) );
        parts += step( h3.z, 0.3 ) * ( 1.0 - smoothstep( 0.4 * rho, rho, dist ) );
    }
    col += col1 * min( parts, 1.0 ) * 3.0 * ( 1.0 + 0.4 * audioKick ) * smoothstep( 0.12, 0.3, r );

    if ( hue > 0.001 )
        col = hueRot( col, 0.2 * sin( hue ) );

    // Soft-knee exposure
    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    // The light above white is kept (block L, 16-bit intermediates); an 8-bit target cuts it at 1.
    fragColor = vec4( clamp( cat_tone, 0.0, 3.0 ), 1.0 );
}
