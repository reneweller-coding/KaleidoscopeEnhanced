#version 330 core
/*****************************************************************************\
 *                              AizawaAttractorSphereVortex.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  AIZAWA ATTRACTOR SPHERE VORTEX: 3D Aizawa attractor forming a rotating spherical shell with a penetrating
 *  central plasma vortex tube and celestial Saturn rings.
 *
 *  High-velocity chaotic flow, glowing orbital particle swarms, and phase flares.
 *
 *  Audio Reactivity:
 *    audioAdvance -> drives continuous integration of Aizawa attractor vortex
 *    audioKick    -> flashes central axial vortex funnel & triggers ring pulse
 *    audioCentroid-> sharpens orbital trajectory lines & sphere shell resolution
 *    audioBassSlow   -> expands spherical attractor breathing radius
 *    audioChromaHue-> rotates the luminous celestial sphere spectrum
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
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioMid;       ///< Mid band level, 0..1.
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioFlux;      ///< Spectral flux (how fast the spectrum changes), 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

// Per-activation variety
uniform float speedP;     ///< Speed knob, 0..1.
uniform float sphereRadP; ///< Sphere rad knob, 0.8..1.4.
uniform float vortexP;    ///< Vortex knob, 0.7..1.4.
uniform float glowP;      ///< Glow / afterglow knob, 0..1.
uniform float hueP;       ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  Overall level of the photo currently bound, from a fixed 5-tap grid.
 *
 * @return
 *   The photo's average level, 0..1.
 *
 * The celestial base is entirely photo-derived and the library spans near-black to near-white; a bright photo left the
 * shell and funnel flares no headroom. The probe rides the tex0/tex1 crossfade so the gain can never pop, and one
 * number for the whole frame rescales exposure without touching contrast.
 **/
float photoLevel()
{
    vec3 s = img( vec2( 0.25, 0.25 ) ) + img( vec2( 0.75, 0.25 ) )
             + img( vec2( 0.25, 0.75 ) ) + img( vec2( 0.75, 0.75 ) )
             + img( vec2( 0.50, 0.50 ) );
    return dot( s * 0.2, vec3( 0.299, 0.587, 0.114 ) );
}

// Aizawa system parameters: a=0.95, b=0.7, c=0.6, d=3.5, e=0.25, f=0.1
/** @{ */
const float AizA = 0.95, AIZ_B = 0.7, AIZ_C = 0.6, AIZ_D = 3.5, AIZ_E = 0.25,
            AIZ_F = 0.1; ///< AizA: The Aizawa system's parameter a; AIZ_B: The Aizawa system's parameter b; AIZ_C: The
                         ///< Aizawa system's parameter c; AIZ_D: The Aizawa system's parameter d; AIZ_E: The Aizawa
                         ///< system's parameter e; AIZ_F: The Aizawa system's parameter f.
/** @} */

/**  The Aizawa attractor's velocity at a point.
 *
 * @param q  The point. (in)
 *
 * @return
 *   dq/dt.
 **/
vec3 aizawaDeriv( vec3 q )
{
    float r2xy = q.x * q.x + q.y * q.y;
    return vec3(
        ( q.z - AIZ_B ) * q.x - AIZ_D * q.y,
        AIZ_D * q.x + ( q.z - AIZ_B ) * q.y,
        AIZ_C + AizA * q.z - ( q.z * q.z * q.z ) / 3.0
            - r2xy * ( 1.0 + AIZ_E * q.z ) + AIZ_F * q.z * ( q.x * q.x * q.x ) );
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
    // The swell breathes the shell's apparent radius (the view scale).  On the sub-bass, until 02.12.2026, the
    // sphere pumped with every note (the jump screening of that day).
    float s_rad = ( ( sphereRadP > 0.01 ) ? sphereRadP : 1.0 ) * ( 1.0 + 0.35 * audioBassSlow );
    float vrtx = ( vortexP > 0.01 ) ? vortexP : 1.0;
    float glw = ( glowP > 0.01 ) ? glowP : 1.0;

    float t = time * 0.180 * spd + audioAdvance * 0.180 * spd;
    // Time base + music push: audioAdvance ALONE stands still in quiet
    // music (the reported "looks like a still picture" class).

    // 3D Orbital rotation of screen plane. The window is sized so the traced
    // attractor (|xy| reaches ~1.3) fills the frame height instead of sitting
    // as a small motif on a large dead field.
    float rot_a = t * 0.2 + audioPhase * 0.1;
    float cs = cos( rot_a ), sn = sin( rot_a );
    vec2  p_rot = mat2( cs, -sn, sn, cs ) * uv * ( 3.2 / s_rad );

    // Multi-step numerical RK2 integration along Aizawa sphere attractor.
    // Seeded from a FIXED point shared by every pixel -- not the pixel's own
    // position -- so the traced curve is one real spatial trajectory instead
    // of every pixel trivially starting AT distance zero from itself (which
    // washed the whole frame out to a near-uniform glow).
    vec3  p_aiz = vec3( 0.1, 0.05, 0.5 + 0.3 * sin( t * 0.4 ) );
    float min_dist = 1e5;
    float vortex_energy = 0.0;

    // Clamped so no preset value of vortexP can push the step past the point
    // where the d=3.5 rotation term stops integrating cleanly.
    float dt = clamp( 0.07 * vrtx, 0.04, 0.095 );

    for ( int i = 0; i < 72; ++i )
    {
        // Midpoint RK2. The loop previously ran plain Euler over 28 steps of
        // dt=0.018 -- 0.5 time units total, far short of the transient, so the
        // "sphere shell" never left the seed's immediate neighbourhood: it was
        // a pinhead blob at the origin surrounded by dead field. Euler also
        // pumps radius into the d=3.5 rotation term, so simply integrating
        // longer would have blown the orbit up; RK2's error is O(dt^3) per
        // step, which keeps the traced curve on the real attractor.
        vec3 k1 = aizawaDeriv( p_aiz );
        vec3 k2 = aizawaDeriv( p_aiz + k1 * ( dt * 0.5 ) );
        p_aiz += k2 * dt;

        float d_dist = length( p_rot - p_aiz.xy );
        min_dist = min( min_dist, d_dist );

        // Core axial tornado energy
        if ( abs( p_aiz.x ) < 0.3 && abs( p_aiz.y ) < 0.3 )
        {
            vortex_energy += exp( -d_dist * 8.0 );
        }
    }

    // One un-normalised exp() per near-axis step, with a falloff so shallow it
    // still read 0.05 a full unit away: with the whole orbit parked on the
    // axis every step qualified, the sum reached ~28 and the tinted vector hit
    // ~48 at the centre -- the white flood that ate the frame. Normalise by
    // the step budget and cap so the funnel stays a core, not a haze.
    vortex_energy = clamp( vortex_energy * 0.09, 0.0, 1.1 );

    // Sample distorted background photo
    vec2 sample_uv = 1.0 - abs( fract( 0.5 * ( p_rot * 0.2 + 0.5 ) ) * 2.0 - 1.0 );
    vec3 tex_col = img( sample_uv );

    // Glowing trajectory ribbon lines. The old 4.5 falloff still returned 0.1
    // a half-unit off the curve, so the "ribbons" were a broad soft haze with
    // no edge anywhere; a tighter exponent turns them back into lines.
    float line_glow = exp( -min_dist * ( 11.0 + 6.0 * audioCentroid ) ) * glw;
    // Light RUNNING along the ribbon: a triple bright pulse chases the curve's
    // angular phase, so the shell reads as circulating energy, not a still.
    float run_phase = atan( p_rot.y, p_rot.x ) * 3.0 - t * 2.4 - audioPhase * 0.6;
    line_glow *= 0.7 + 0.5 * pow( 0.5 + 0.5 * sin( run_phase ), 3.0 );

    // ORBITING BEACONS: five point lights on inclined elliptical orbits around
    // the shell -- the "rotating lights". Each has its own angular speed, the
    // pack follows the music (audioPhase), and a depth cue dims/blurs a light
    // on the far side of its orbit so the circling reads as 3D.
    vec3 beacon_col = vec3( 0.0 );
    for ( int j = 0; j < 5; ++j )
    {
        float fj = float( j );
        float ang = t * ( 1.1 + 0.23 * fj ) + fj * 2.51 + audioPhase * 0.3;
        float rad = 0.85 + 0.18 * sin( fj * 1.7 + t * 0.4 );
        vec2  lp = vec2( cos( ang ), sin( ang ) * 0.42 ) * rad;
        float depth = 0.55 + 0.45 * sin( ang + fj );
        float d = length( p_rot - lp );
        float spark = exp( -d * ( 26.0 - 10.0 * depth ) );
        beacon_col += imgPalette( 0.15 + 0.2 * fj ) * spark * depth
                      * ( 0.8 + 1.6 * audioLevel );
    }

    // Palette mixing across Aizawa sphere
    float phase = atan( p_rot.y, p_rot.x ) / 6.2831853 + length( p_rot ) * 0.15;
    vec3  pal_a = imgPalette( phase + t * 0.05 );
    vec3  pal_b = imgPalette( phase + 0.5 );
    vec3  col = mix( pal_a, pal_b, 0.5 + 0.5 * sin( vortex_energy * 0.5 ) );

    col = mix( col, tex_col, 0.35 + 0.15 * audioValence );

    // Hold the celestial backdrop to a fixed dark level so the shell and the
    // funnel are what carries the light, whatever photo happens to be bound.
    col *= clamp( 0.20 / max( 0.05, photoLevel() ), 0.20, 2.4 );

    // Add glowing spherical shell and central tornado flares. Both tint
    // constants exceed 1.0 per channel, so the TINTED vectors are capped --
    // capping the scalars alone still let the colour run past white.
    vec3 sphere_tint = glowSat( vec3( 1.3, 1.1, 1.8 ), line_glow * ( 1.0 + 2.5 * audioKick ), 1.2 );
    vec3 tornado_tint = glowSat( vec3( 1.7, 1.4, 0.5 ), vortex_energy * ( 1.0 + 3.0 * audioKick ), 1.4 );
    col += sphere_tint + tornado_tint + min( beacon_col, vec3( 1.2 ) );

    col = pow( max( col, 0.0 ), vec3( 0.88 ) );
    vec3 cat_tone = clamp( col, 0.0, 1.0 );
    cat_tone /= 1.0 + 0.32 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( cat_tone, 1.0 );
}
