#version 330 core
/*****************************************************************************\
 *                              HarmonicRings.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  6 concentric Gaussian glow rings, one per frequency band.
 *
 *  A visual spectrograph tuned for drone and dark ambient music: overtone structures, sub-bass rumble, and metallic
 *  harmonics all appear as distinct glowing rings against a near-black field.
 *
 *  Band → ring radius mapping (inner to outer):
 *    Ring 0  r≈0.10  subBass   (20-60 Hz)   – inner void-blue pulse
 *    Ring 1  r≈0.24  bass      (60-150 Hz)  – drone fundamental
 *    Ring 2  r≈0.41  lowMid    (150-500 Hz) – harmonic warmth
 *    Ring 3  r≈0.60  mid       (0.5-2k Hz)  – melody / texture
 *    Ring 4  r≈0.82  upperMid  (2k-6k Hz)   – metallic overtones
 *    Ring 5  r≈1.10  high      (6k+ Hz)     – air shimmer (outer edge)
 *
 *  Image is used as texture inside each ring (ring-arc UV sampling).
 *  Background remains dark – the image only appears where rings glow.
 *
 *  Audio mapping:
 *    audioSubBass  → Ring 0 width + brightness
 *    audioLowMid   → Ring 2 width + brightness
 *    audioUpperMid → Ring 4 width + brightness
 *    audioLevel    → Rings 1, 3 (approximated bass and mid)
 *    audioFlux     → Ring 5 (approximated high shimmer)
 *    audioCentroid → Colour temperature gradient across all rings
 *    audioBeat     → All rings briefly flare
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.
uniform float     speed;         ///< Speed of the motion.
uniform float     power;         ///< Exponent of the distortion (the host scales it with the music).
uniform int       rotate;        ///< 1: the picture turns.

// Core audio uniforms
uniform float audioBeat;      ///< Beat envelope, 0..1.
uniform float audioBeatPhase; ///< Position within the current beat, 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioDropSlow;  ///< The drop envelope through two more stages: rises over half a second, 0..1.
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioFlip;      ///< Rotation direction, +1 or -1 (flips on strong beats).
uniform float audioCentroid;  ///< Spectral centroid (brightness of the sound), 0..1.
uniform float audioFlux;      ///< Spectral flux (how fast the spectrum changes), 0..1.

// 6-band extras
uniform float audioSubBass;  ///< 20-60 Hz
uniform float audioLowMid;   ///< 150-500 Hz
uniform float audioUpperMid; ///< 2k-6k Hz

// Integrated, jump-free audio rotation phase (computed once per frame on host)
uniform float audioPhase; ///< Rotation phase driven by the music (integrated, never jumps).

uniform float audioChromaHue;        ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioAdvance;          ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                     ///< backwards).
uniform float audioValence;          ///< Mood valence: 0 dark .. 1 bright.
const float   Pi = 3.14159265358979; ///< Pi.

/**  Gaussian glow ring intensity at radius r for a ring centred at ri.
 *
 * @param uv  Coordinate in the photo, 0..1. (in)
 *
 * @return
 *   The cross-faded photo colour (RGB).
 *
 * wBase: structural minimum half-width. energy: band energy 0..1, widens and brightens the ring.
 **/
vec3 img( vec2 uv )
{
    return ( interpolation * texture( tex0, uv ) + ( 1.0 - interpolation ) * texture( tex1, uv ) ).rgb;
}


/**  IMG-PALETTE (house standard): colours come from a rotating arc in the CURRENT slideshow image, so every
 * activation inherits a fresh palette from the photos; the arc follows the musical key (audioChromaHue is circular-
 * slewed = jump-free) with a slow advance drift, valence shapes saturation.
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

/**  Gaussian glow of one ring, widened and brightened by its band energy.
 *
 * @param r       Radius of the point. (in)
 * @param ri      Radius of the ring. (in)
 * @param wBase   Base width. (in)
 * @param energy  The band energy, 0..1. (in)
 *
 * @return
 *   The glow.
 **/
float ringGlow( float r, float ri, float wBase, float energy )
{
    // The rings stay drawn in quiet music (17.10.2026): at energy 0 a ring was 0.007 wide at a third of its
    // brightness, a fortieth of its loud glow -- without drums the frame fell to 0.01.  Now about a fifth.
    // The width hardly follows the band and the light at half its former share: each ring doubled its width and
    // nearly tripled its light from frame to frame with its band -- six jumps on the catalogue bench with the event
    // piece (04.12.2026).
    float w = wBase + 0.024 + energy * 0.008;
    float diff = r - ri;
    return exp( -( diff * diff ) / ( w * w ) ) * ( 0.8 + energy * 0.6 );
}

/**  Sample the image texture along the ring arc, offset per ring to avoid identical wrapping on all rings.
 *
 * @param angle    Angle around the ring (radians). (in)
 * @param r        Radius. (in)
 * @param ringIdx  Index of the ring. (in)
 *
 * @return
 *   The photo sample (RGBA).
 **/
vec4 ringTex( float angle, float r, float ringIdx )
{
    float u = abs( fract( angle / ( 2.0 * Pi ) + ringIdx * 0.137 ) * 2.0 - 1.0 ); // there and back round the ring
    float v = r * 0.45 + ringIdx * 0.073; // beyond the photo the texture runs back: no edge
    return interpolation * texture( tex0, vec2( u, v ) )
           + ( 1.0 - interpolation ) * texture( tex1, vec2( u, v ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    // ---- Centred polar coordinates ----
    vec2 p;
    p.x = gl_FragCoord.x / resolution.y - 0.5 * resolution.x / resolution.y;
    p.y = gl_FragCoord.y / resolution.y - 0.5;
    p *= 2.5;

    float r = length( p );
    float a = atan( p.y, p.x );

    // MEMBRANE: the whole ring stack breathes in and out like a speaker cone
    // (centre-weighted, so the middle excursions are biggest) -- with the
    // swell.  On the sub-bass and the kick, until 02.12.2026, the whole picture
    // pumped by up to a third with every note: a zoom on fast audio.
    r /= 1.0 + 0.30 * clamp( audioSwell, 0.0, 1.0 ) * exp( -r * 0.8 );

    // Slowly rotating angle: smooth base drift + jump-free integrated audio phase
    float at = a + time * speed + audioPhase * 0.35;

    // ---- Derived band approximations ----
    // We have: audioSubBass, audioLowMid, audioUpperMid, audioLevel, audioFlux
    // We approximate missing bands from these:
    //   bass    ≈ audioLevel boosted, minus sub-bass leakage
    //   mid     ≈ audioLevel balanced, minus low-mid leakage
    //   high    ≈ audioFlux (high transients drive flux) + upperMid residual
    float e_bass = clamp( audioLevel * 1.5 - audioSubBass * 0.5, 0.0, 1.0 );
    float e_mid = clamp( audioLevel * 1.3 - audioLowMid * 0.35, 0.0, 1.0 );
    float e_high = clamp( audioFlux * 0.65 + audioUpperMid * 0.25, 0.0, 1.0 );

    // ---- Colour temperature helper ----
    // Each ring gets a tint: inner (low freq) = void-blue, outer (high) = air-white.
    // audioCentroid shifts the entire palette warmer or cooler.
    // ringPos in [0,1] is the ring's position from inner to outer.
    // Returns a multiplicative RGB tint.
    // (Defined inline below since GLSL 1.20 has no nested function calls before declaration)

    // ---- Accumulate all 6 rings ----
    vec3  acc_color = vec3( 0.0 );
    float acc_alpha = 0.0;

    // Ring 0 – Sub-bass (20-60 Hz) ----------------------------------------
    {
        float e = audioSubBass;
        float g = ringGlow( r, 0.10, 0.007, e );
        vec4  tc = ringTex( at, r, 0.0 );
        float rp = 0.0; // ring position 0=inner
        vec3  cold = vec3( 0.40, 0.50, 1.00 );
        vec3  warm = vec3( 0.70, 0.50, 0.80 );
        vec3  tint = mix( cold, warm, mix( rp, audioCentroid, 0.25 ) );
        acc_color += tc.rgb * tint * g;
        acc_alpha += g;
    }

    // Ring 1 – Bass (60-150 Hz) -------------------------------------------
    {
        float e = e_bass;
        float g = ringGlow( r, 0.24, 0.009, e );
        vec4  tc = ringTex( at, r, 1.0 );
        float rp = 0.2;
        vec3  cold = vec3( 0.50, 0.55, 1.00 );
        vec3  warm = vec3( 0.80, 0.65, 0.85 );
        vec3  tint = mix( cold, warm, mix( rp, audioCentroid, 0.35 ) );
        acc_color += tc.rgb * tint * g;
        acc_alpha += g;
    }

    // Ring 2 – Low-mid (150-500 Hz) ---------------------------------------
    {
        float e = audioLowMid;
        float g = ringGlow( r, 0.41, 0.010, e );
        vec4  tc = ringTex( at, r, 2.0 );
        float rp = 0.4;
        vec3  cold = vec3( 0.60, 0.60, 0.90 );
        vec3  warm = vec3( 0.95, 0.78, 0.55 );
        vec3  tint = mix( cold, warm, mix( rp, audioCentroid, 0.45 ) );
        acc_color += tc.rgb * tint * g;
        acc_alpha += g;
    }

    // Ring 3 – Mid (500-2k Hz) --------------------------------------------
    {
        float e = e_mid;
        float g = ringGlow( r, 0.60, 0.011, e );
        vec4  tc = ringTex( at, r, 3.0 );
        float rp = 0.6;
        vec3  cold = vec3( 0.65, 0.65, 0.80 );
        vec3  warm = vec3( 1.05, 0.88, 0.55 );
        vec3  tint = mix( cold, warm, mix( rp, audioCentroid, 0.55 ) );
        acc_color += tc.rgb * tint * g;
        acc_alpha += g;
    }

    // Ring 4 – Upper-mid (2k-6k Hz) – metallic / industrial ---------------
    {
        float e = audioUpperMid;
        float g = ringGlow( r, 0.82, 0.009, e );
        vec4  tc = ringTex( at, r, 4.0 );
        float rp = 0.8;
        vec3  cold = vec3( 0.70, 0.70, 0.72 );
        vec3  warm = vec3( 1.10, 0.95, 0.60 );
        vec3  tint = mix( cold, warm, mix( rp, audioCentroid, 0.65 ) );
        acc_color += tc.rgb * tint * g;
        acc_alpha += g;
    }

    // Ring 5 – High (6k+ Hz) – air shimmer, outermost ---------------------
    {
        float e = e_high;
        float g = ringGlow( r, 1.10, 0.008, e );
        vec4  tc = ringTex( at, r, 5.0 );
        float rp = 1.0;
        vec3  cold = vec3( 0.70, 0.82, 1.10 );
        vec3  warm = vec3( 1.05, 0.98, 0.88 );
        vec3  tint = mix( cold, warm, mix( rp, audioCentroid, 0.50 ) );
        acc_color += tc.rgb * tint * g;
        acc_alpha += g;
    }

    // ---- KICK SHOCKWAVE: a bright ring EXPANDS from the centre through
    // the whole stack once per beat (radius rides beatPhase, brightness the
    // kick) — the stack stops being static wallpaper and starts drumming.
    {
        // Gone before the phase wraps: at 0.4 of its strength the ring stood outside the stack at the end of a
        // beat and at the centre one frame later -- with a kick that came early, a frame a third brighter than
        // both its neighbours (16.7 / 22.1 / 16.6 of 255, the screening's flicker column, 02.12.2026).
        float shock_r = audioBeatPhase * 1.35;
        float shock = exp( -abs( r - shock_r ) * 22.0 )
                      * audioKick * smoothstep( 0.0, 0.08, audioBeatPhase ) * ( 1.0 - audioBeatPhase * 0.6 )
                      * ( 1.0 - smoothstep( 0.55, 0.92, audioBeatPhase ) );
        vec3  sc = imgPalette( 0.30 * audioCentroid ) * 1.9;
        // (at a third of its light since 04.12.2026: 1.6 times a palette colour of 1.9 was three times the rings'
        // own light, there in a frame with the kick -- nine jumps where the kick played alone on the bench with
        // the event piece)
        acc_color += sc * shock * 0.5;
        acc_alpha += shock * 0.4;
    }

    // ---- Global modulation ----
    acc_color *= ( 1.0
                   + audioBeat * 0.25       // rings flare on beat (slew-limited host-side)
                   + audioFlux * 0.10       // shimmer as spectrum evolves
                   + audioLevel * 0.20      // gentle overall breathing
                   + audioDropSlow * 0.4 ); // a drop lights the whole stack (over half a second, 04.12.2026)

    fragColor = clamp( vec4( acc_color, acc_alpha ), 0.0, 1.0 );
}
