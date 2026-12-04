#version 400 core
/*****************************************************************************\
 *                              SpectroCanyon.tese
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Tessellation-evaluation stage companion to SpectroCanyon.frag -- see that file's header for this scene's
 *  description.
 *
 *  @author René Weller
 */
// SpectroCanyon.tese — a landscape whose terrain IS the music's history.
// -----------------------------------------------------------------------
// texSpectro holds a scrolling spectrogram: 32 log-spaced bands across, ~20 s
// of history down, written as a ring.  The canyon reads it as a heightfield —
// distance from the camera is time, distance from the canyon's centre line is
// frequency.  The mapping is mirrored so the BASS ends up in the two outer
// walls and the treble along the floor, which puts the loudest, slowest-moving
// part of the spectrum where it can tower over the flight path.
//
// The terrain mesh never moves.  The spectrogram slides through it, because
// spectroHead advances continuously, and that sliding is what the eye reads as
// flying forward.
// -----------------------------------------------------------------------
/// Layout qualifiers of this stage (work-group size, or the primitive in or out).
layout( quads, fractional_odd_spacing, ccw ) in;

in vec2 tcUV[];   ///< UV (from the tessellation control stage).
in vec4 tcSeed[]; ///< Seed (from the tessellation control stage).

out vec3  vWorld;  ///< World position (from the vertex stage).
out vec3  vNormal; ///< Surface normal (from the vertex stage).
out float vEnergy; ///< spectrogram value at this point
out float vFreq;   ///< 0 = bass (outer wall), 1 = treble (floor)
out float vDist;   ///< Distance (from the vertex stage).

uniform mat4  projM;        ///< Projection matrix.
uniform float eyeOff;       ///< Stereo eye offset (0 in mono).
uniform float audioAdvance; ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                            ///< backwards).
uniform float audioSwell;   ///< slow envelope, the calm replacement for the fast one (V7d)
uniform float audioSubBass; ///< Sub-bass band level, 0..1.
uniform float audioLevel;   ///< Overall loudness, 0..1.

uniform sampler2D texSpectro;  ///< Spectrogram ring: band energies (x) over time (y).
uniform float     spectroHead; ///< T coordinate of "now", continuous
uniform float     spectroFill; ///< How full the spectrogram ring texSpectro is, 0..1 (after a scene start).

uniform float camHP;   ///< preset: eye height above the floor
uniform float time;    ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float heightP; ///< preset: how tall the music builds
uniform float wallP;   ///< preset: the canyon's own V profile

/// Must match SpectroCanyon.tesc exactly, or the two stages place the same
/// patch in different spots and the walls tear along every seam.
const vec2 Extent = vec2( 78.0, 260.0 );

/// How much of the ring the canyon's depth spans.  Below 1 so the far end never
/// wraps into the newest row.
const float AgeSpan = 0.86;

/**  Height of the canyon: the spectrogram mirrored across the centre line.
 *
 * @param uv      Position, 0..1. (in)
 * @param energy  Receives the band's energy. (out)
 * @param freq    Receives the band position (0 at the edges .. 1 in the middle). (out)
 *
 * @return
 *   The height.
 **/
float terrain( vec2 uv, out float energy, out float freq )
{
    // Mirror across the centre line: 0 at the edges (lowest band), 1 in the
    // middle (highest band).
    freq = 1.0 - abs( uv.x - 0.5 ) * 2.0;

    float t = spectroHead - uv.y * AgeSpan;
    // Near the eye the rows are averaged over a short span of time: there a loud row is a thin spike that the
    // perspective sweeps past the frame's upper corners within a frame or two (46 frames of a blinking tile on the
    // bench with the event piece, 04.12.2026).  Farther on, a row is drawn as it was.  The taps reach back only:
    // ahead of the newest row the ring holds its oldest.
    float span = 0.012 * ( 1.0 - smoothstep( 0.0, 0.3, uv.y ) );
    energy = ( texture( texSpectro, vec2( freq, fract( t ) ) ).r
               + 2.0 * texture( texSpectro, vec2( freq, fract( t - span ) ) ).r
               + 3.0 * texture( texSpectro, vec2( freq, fract( t - 2.0 * span ) ) ).r
               + 2.0 * texture( texSpectro, vec2( freq, fract( t - 3.0 * span ) ) ).r
               + texture( texSpectro, vec2( freq, fract( t - 4.0 * span ) ) ).r )
             / 9.0;

    // Fade the very oldest rows out, and fade in while the ring is still
    // filling, so a fresh start rises out of a flat plain instead of showing a
    // wall of zeroes.
    energy *= smoothstep( 0.0, 0.12, spectroFill );
    // The newest rows rise as they slide away from the eye: at full height at the eye, a loud spectrum stood the
    // ground there above the camera within a frame -- the frame went grey, the eye inside the canyon floor, 15 times
    // the neighbourhood on the catalogue bench with the event piece (04.12.2026).  Rows reach their full height some
    // thirteen units ahead.
    energy *= smoothstep( 0.0, 0.05, uv.y );

    // FALLBACK: with an empty spectrogram ring (probe render, fresh start)
    // synthesize a plausible sliding spectrum so the canyon is never a bare
    // V-groove — and the slide keeps the flight illusion alive.
    if ( spectroFill < 0.05 )
    {
        float tt = time * 0.10 - uv.y * AgeSpan;
        float n1 = sin( freq * 21.0 + tt * 40.0 ) * 0.5 + 0.5;
        float n2 = sin( freq * 9.0 - tt * 23.0 + 1.7 ) * 0.5 + 0.5;
        energy = pow( n1 * 0.55 + n2 * 0.45, 2.0 ) * ( 0.85 - 0.35 * freq );
    }

    // The canyon's own V, so there are walls even in silence.
    float v = abs( uv.x - 0.5 ) * 2.0;
    float base = wallP * v * v * v;

    // The vertical scale is deliberately large against the canyon's width: at a
    // realistic aspect the walls sit below the horizon and the top half of the
    // frame is empty sky.  Overdriven, they close in overhead and the flight
    // reads as a gorge rather than as a valley.
    return ( base + energy * heightP * ( 0.35 + 0.65 * v ) ) * 30.0;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 uv_a = mix( tcUV[0], tcUV[1], gl_TessCoord.x );
    vec2 uv_b = mix( tcUV[3], tcUV[2], gl_TessCoord.x );
    vec2 uv = mix( uv_a, uv_b, gl_TessCoord.y );

    float energy, freq;
    float h = terrain( uv, energy, freq );

    vec3 p = vec3( ( uv.x - 0.5 ) * Extent.x, h, uv.y * Extent.y + 2.0 );

    // Normals by central differences.  The height comes out of a texture, so
    // there is nothing to differentiate analytically — but the step is a fixed
    // WORLD distance, not a fixed fraction of a patch, so it does not change
    // with the tessellation level and the shading stays smooth across every
    // level boundary.
    const float Eps = 0.9;
    vec2        duv = vec2( Eps / Extent.x, Eps / Extent.y );
    float       e0, f0;
    float       hx1 = terrain( uv + vec2( duv.x, 0.0 ), e0, f0 );
    float       hx0 = terrain( uv - vec2( duv.x, 0.0 ), e0, f0 );
    float       hz1 = terrain( uv + vec2( 0.0, duv.y ), e0, f0 );
    float       hz0 = terrain( uv - vec2( 0.0, duv.y ), e0, f0 );
    vec3        n = normalize( vec3( hx0 - hx1, 2.0 * Eps, hz0 - hz1 ) );

    vWorld = p;
    vNormal = n;
    vEnergy = energy;
    vFreq = freq;
    vDist = p.z;

    // A gentle sway, so the flight is not a rail.
    float sway = 5.0 * sin( audioAdvance * 0.08 ) * ( 0.6 + 0.4 * audioSwell );
    vec3  vp = vec3( p.x - sway - eyeOff,
                     p.y - camHP - 2.0 * clamp( audioSwell, 0.0, 1.0 ), // the eye rises with the swell: on the
                                                                        // sub-bass the camera bobbed with every note
                     p.z );
    gl_Position = projM * vec4( vp.x, vp.y, -vp.z, 1.0 );
    gl_Position.x += eyeOff * 0.045 * gl_Position.w;
}
