#version 330 core
/*****************************************************************************\
 *                              SpectralTorus.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage companion to SpectralTorus.frag -- see that file's header for this scene's description.
 *
 *  @author René Weller
 */
// SpectralTorus.vert — the second manifold-harmonics body: on the (flat)
// torus the Laplace-Beltrami eigenfunctions are EXACTLY the 2D Fourier
// modes cos(2π(n·u + m·v)) — closed form, zero precomputation, and their
// periodicity closes the grid's u/v seams automatically.  Each spectrum
// band excites one (n,m) mode: low bands bend and squash the whole ring,
// high bands ripple the tube surface.  (For the embedded donut the flat
// metric is an approximation — visually indistinguishable, mathematically
// the standard choice.)
//
// STEREO: like SpectralOrb, every cos mode has a sin partner around the
// major circle; the mono energy drives cos, the L−R side signal drives sin
// — stereo width becomes a visible left/right asymmetry of the ring.
//
// Grid geometry: attrA.x = u -> major angle (around the ring),
// attrA.y = v -> minor angle (around the tube).

in vec4 attrA; ///< Vertex attribute A (meaning per geometry kind, see the stage's header; e.g. position or u/v and an
               ///< index).
in vec4 attrB; ///< Vertex attribute B (meaning per geometry kind; e.g. normal or per-element seeds).

uniform mat4  projM;        ///< Projection matrix.
uniform float eyeOff;       ///< Stereo eye offset (0 in mono).
uniform float time;         ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float audioAdvance; ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                            ///< backwards).
uniform float sceneSeed;    ///< A random number fixed per activation.

uniform float audioSpectrum[32];     ///< Spectrum bands, 0..1.
uniform float audioSpectrumSlow[32]; ///< The spectrum bands over half a second, 0..1: geometry may follow them (rule
                                     ///< V7d).
uniform float audioStereoBal; ///< Where the weight of the sound sits: -1 left .. 0 centre (and mono) .. +1 right, a
                              ///< second-long average.
uniform float audioBassSlow;         ///< The low band over about a second, 0..1: geometry may follow it (rule V7d).
uniform float audioMidSlow;          ///< The middle band over about a second, 0..1: geometry may follow it (rule V7d).
uniform float audioHighSlow;         ///< The high band over about a second, 0..1: geometry may follow it (rule V7d).
uniform float audioChromaHue;        ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioKick;             ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell;            ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioDrop;             ///< Drop envelope: high after a detected drop, decaying.
uniform float audioBeatPhase;        ///< Position within the current beat, 0..1.

out vec3  vNorm; ///< Norm (from the vertex stage).
out vec3  vView; ///< View vector (from the vertex stage).
out float vDefo; ///< Defo (from the vertex stage).
out float vHue;  ///< Hue (from the vertex stage).

/**  (n,m) mode table: band k excites cos(2π(n·u + m·v)).
 *
 * @param u  Around the axis, 0..1. (in)
 * @param v  Around the tube, 0..1. (in)
 *
 * @return
 *   The displacement.
 *
 * Low bands = low wavenumbers (global bending), high bands = fine tube ripples.
 **/
float modeSum( float u, float v )
{
    float TU = 6.2831853;
    float s = 0.0;
    float ph = sceneSeed * 6.2831853;

    // BIG, SLOW, CREATURELY: only the lowest few modes, with LARGE
    // amplitudes — the ring visibly bends, squashes and bulges like a
    // living body instead of trembling with fine ripples.  (The spectrum
    // is meter-smoothed host-side; the fine-mode chorus of the first
    // version read as nervous jitter.)
    s += audioSpectrumSlow[1] * 0.25 * cos( TU * ( 1.0 * u ) + ph );
    s += audioSpectrumSlow[3] * 0.22 * cos( TU * ( 2.0 * u ) + ph * 1.7 );
    s += audioSpectrumSlow[6] * 0.19 * cos( TU * ( 1.0 * u + 1.0 * v ) + ph );
    s += audioSpectrumSlow[10] * 0.16 * cos( TU * ( 3.0 * u ) + ph * 2.3 );
    s += audioSpectrumSlow[16] * 0.14 * cos( TU * ( 2.0 * u + 1.0 * v ) );
    s += audioSpectrumSlow[24] * 0.12 * cos( TU * ( 1.0 * v ) + ph );

    // Stereo side modes (sin partners around the major circle): L−R of a register = its strength times how far the
    // sound leans to the left; both slow, because the body follows (V7d; until 25.12.2026 the two fast stereo bands).
    vec3 side = -2.0 * audioStereoBal * vec3( audioBassSlow, audioMidSlow, audioHighSlow );
    s += side.x * 0.20 * sin( TU * 1.0 * u );
    s += side.y * 0.14 * sin( TU * ( 2.0 * u + 1.0 * v ) );

    return s;
}

/**  Point of the torus at mesh coordinate (u, v), displaced by the modes.
 *
 * @param u  Around the axis, 0..1. (in)
 * @param v  Around the tube, 0..1. (in)
 *
 * @return
 *   The point.
 **/
vec3 torusPoint( float u, float v )
{
    float TU = 6.2831853;
    float th = u * TU; // major angle
    float ph = v * TU; // minor angle

    float R = 10.0;
    float r = 4.0;

    vec3 ring = vec3( cos( th ), 0.0, sin( th ) );
    vec3 nrm = ring * cos( ph ) + vec3( 0.0, 1.0, 0.0 ) * sin( ph ); // tube normal
    vec3 base = ring * R + nrm * r;

    float defo = modeSum( u, v );
    // KICK WAVE: a fat bulge races once around the ring on every beat —
    // the clearest possible "the music runs through this body" signal.
    float wave_pos = fract( u - audioBeatPhase );
    // (the front rises over a tenth of the pulse: where fract() wraps it stood at full from nothing -- found with
    // QuantumHallEdgeCurrents on the bench with the event piece, 03.12.2026)
    defo += 0.2 * audioSwell * exp( -wave_pos * 9.0 ) * smoothstep( 0.0, 0.1, wave_pos );
    // A drop TWISTS the tube: v-offset shear that unwinds as it decays.
    vec3 p = base + nrm * ( r * defo );

    // Faster tumble so the 3D body reads clearly.
    float a1 = time * 0.11;
    float a2 = 0.55 + 0.30 * sin( time * 0.047 );
    p.yz = mat2( cos( a2 ), -sin( a2 ), sin( a2 ), cos( a2 ) ) * p.yz;
    p.xz = mat2( cos( a1 ), -sin( a1 ), sin( a1 ), cos( a1 ) ) * p.xz;
    return p;
}


/**  3-AXIS TUMBLE (user feedback): slow rolls around x and z on top of the body's own y-spin, so the pattern is seen
 * from ever-new angles.
 *
 * @param q  The point. (in)
 *
 * @return
 *   The rotated point.
 **/
vec3 tumble( vec3 q )
{
    float tx = time * 0.19 + audioAdvance * 0.05;
    float tz = time * 0.13;
    q.yz = mat2( cos( tx ), -sin( tx ), sin( tx ), cos( tx ) ) * q.yz;
    q.xy = mat2( cos( tz ), -sin( tz ), sin( tz ), cos( tz ) ) * q.xy;
    return q;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float u = attrA.x, v = attrA.y;

    vec3 p = torusPoint( u, v );
    vec3 pu = torusPoint( u + 0.003, v );
    vec3 pv = torusPoint( u, v + 0.006 );
    vec3 nrm = normalize( cross( pv - p, pu - p ) );
    p = tumble( p );
    nrm = tumble( nrm );

    vec3 vp = p + vec3( 0.0, 0.0, 33.0 );
    vp.x -= eyeOff;
    gl_Position = projM * vec4( vp.x, vp.y, -vp.z, 1.0 );
    gl_Position.x += eyeOff * 0.05 * gl_Position.w;

    vNorm = nrm;
    // Camera at MODEL-space (0,0,-33) — see JellyBody.vert for the sign story.
    vView = normalize( vec3( 0.0, 0.0, -33.0 ) - p );
    // Deformation magnitude for the antinode glow (radius change vs. rest).
    vDefo = clamp( abs( modeSum( u, v ) ) * 4.0, 0.0, 1.0 );
    vHue = audioChromaHue;
}
