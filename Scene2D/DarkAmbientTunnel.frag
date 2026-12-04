#version 330 core
/*****************************************************************************\
 *                              DarkAmbientTunnel.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Atmospheric void tunnel designed for dark ambient and drone music.
 *
 *  (Christoph Heemann, Thomas Köner, Lustmord aesthetics)
 *
 *  Audio mapping:
 *    audioSubBass  → heavy vignette (darkness closing in from edges)
 *    audioFlux     → forward motion (still on held drone, moves when layers change)
 *    audioLowMid   → harmonic wave distortion along tunnel walls
 *    audioCentroid → colour temperature: void-blue (dark) → deep amber (warm)
 *    audioBeat     → subtle flash (only relevant in hybrid beat+ambient works)
 *    audioLevel    → slow breathing luminance
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.
uniform float     speedTunnel;   ///< Speed of the flight through the tunnel.
uniform float     speed;         ///< Speed of the motion.
uniform int       sides;         ///< Number of mirror sides.
uniform int       sidesNext;     ///< The mirror count fading in while the music changes it (0 mix: unused).
uniform float     sidesMix;      ///< How far the next count has faded in: 0 sides alone .. 1 sidesNext alone.
int               gSides; ///< The mirror count the picture is being drawn with (look() sets it: sides or sidesNext).
uniform float     power;         ///< Exponent of the distortion (the host scales it with the music).
uniform int       rotate;        ///< 1: the picture turns.

// Core audio uniforms (uploaded by EffectShader::applyAudioFeatures)
uniform float audioBeat;     ///< decaying beat pulse 0..1
uniform float audioSwell;    ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioLevel;    ///< overall smoothed loudness 0..1
uniform float audioFlip;     ///< rotation direction +1 or -1
uniform float audioCentroid; ///< tonal brightness 0=dark drone 1=bright shimmer
uniform float audioFlux;     ///< spectral change rate 0..1

// 6-band extras (only used by this shader; other shaders get -1 silently)
uniform float audioSubBass;  ///< 20-60 Hz  physical rumble / sub-bass weight
uniform float audioBassSlow; ///< The low band over about a second, 0..1: geometry may follow it (rule V7d).
uniform float audioLowMid;   ///< 150-500 Hz harmonic warmth / pad body

// Integrated, jump-free audio motion (computed once per frame on the host)
uniform float audioPhase;   ///< audio rotation phase (radians)
uniform float audioAdvance; ///< audio tunnel forward advance

const float Pi = 3.14159265358979; ///< Pi.

/**  The picture for one mirror count (the file description says what it draws).
 *
 * @param mirror_n  The number of mirror sides. (in)
 *
 * @return
 *   The pixel's colour.
 **/
vec4 look( int mirror_n )
{
    gSides = mirror_n;
    // ---- Normalise to centred coordinates ----
    vec2 p;
    p.x = gl_FragCoord.x / resolution.y - 0.5 * resolution.x / resolution.y;
    p.y = gl_FragCoord.y / resolution.y - 0.5;
    p *= 4.0;

    // Optional rotation
    float angle = ( rotate > 0 ) ? Pi * 0.25 : 0.0;
    float ca = cos( angle );
    float sa = sin( angle );
    p = mat2( ca, -sa, sa, ca ) * p;

    // ---- Polar coordinates with power-law metric ----
    float r = pow( pow( p.x * p.x, power ) + pow( p.y * p.y, power ),
                   1.0 / ( 2.0 * power ) );

    float a = atan( p.y, p.x );

    // ---- Kaleidoscope fold ----
    float sides_k = 0.5 * float( gSides );
    float tau = 1.047;
    a = mod( a, tau / sides_k );
    a = abs( a - tau / sides_k * 0.5 );

    // Very slow rotation – dark ambient should barely drift.
    // Base drift stays smooth; audio adds a jump-free integrated phase.
    a += time * speed + audioPhase * 0.25;

    // ---- Tunnel UV ----
    // Forward motion = smooth base drift + integrated, flux-driven audio advance
    // (host integrates flux*loudness over dt, so it never jumps when flux moves).
    vec2 uv;
    uv.x = speedTunnel * time + audioAdvance + 0.1 / max( r, 0.001 );
    uv.y = a / Pi;

    // ---- Low-mid harmonic wave distortion ----
    // Slow lateral shimmer proportional to 150-500 Hz harmonic content.
    // Creates a sense of resonance and room mode.
    float warp = audioSwell * 0.05 * sin( uv.x * 3.7 + time * 0.45 );
    uv.y += warp;

    // ---- Texture sample ----
    vec4 col = interpolation * texture( tex0, uv )
               + ( 1.0 - interpolation ) * texture( tex1, uv );
    col.a = 1.0; // the photo's alpha holds its depth since 26.11.2026 (Source/PhotoDepth.h): 1 as before

    // ---- Spectral centroid: colour temperature ----
    // centroid = 0 → void-blue  (Thomas Köner / Lustmord sub-bass void)
    // centroid = 1 → deep amber (warmer drone / pitch-shifted pads)
    vec3 void_blue = vec3( 0.55, 0.65, 1.08 );
    vec3 deep_amber = vec3( 1.12, 0.78, 0.42 );
    col.rgb *= mix( void_blue, deep_amber, audioCentroid );

    // ---- Sub-bass vignette ----
    // Darkness closes in from the screen edges as the bass rises -- the slow band: the lit window's size is the
    // frame's shape, and on the sub-bass level itself it sprang shut in one frame where the bass came back (the
    // bench with the event piece, 03.12.2026).
    // At 0 there is minimal vignette (0.3×).
    // At 1 the vignette is maximal – the image retreats to a small
    // central window surrounded by absolute darkness.
    float dist = length( p ) * 0.25;               // 0 at centre, ~1 at corners
    float vig_power = 0.25 + audioBassSlow * 0.75; // 0.25 to 1.0
    float vignette = 1.0 - smoothstep( 0.2, 1.1, dist * ( vig_power + 0.05 ) );
    col.rgb *= vignette;

    // ---- Luminance modulation ----
    // Keep all effects subtle – dark ambient should never feel "flashy".
    col.rgb *= ( 1.0
                 + audioLevel * 0.25   // slow breathing with overall loudness
                 + audioBeat * 0.20    // subtle flash on beat (slew-limited host-side)
                 + audioFlux * 0.12 ); // shimmer when new drone layers enter

    return clamp( col, 0.0, 1.0 );
}

/**  Entry point of this shader stage: the picture for the mirror count shown, cross-faded into the next count's while
 * the music changes it.
 *
 * (The host gives both counts and their mix, AudioFeatures::sidesFrom.  Until 04.12.2026 it gave one count that stepped
 * through the integers within a third of a second, and each step changed the whole frame's symmetry in one frame.)
 **/
void main()
{
    vec4 c = look( sides );
    if ( sidesMix > 0.001 )
        c = mix( c, look( sidesNext ), clamp( sidesMix, 0.0, 1.0 ) );
    fragColor = c;
}
