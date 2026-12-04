#version 330 core
/*****************************************************************************\
 *                              JellyBody.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage companion to JellyBody.frag -- see that file's header for this scene's description.
 *
 *  @author René Weller
 */
// JellyBody.vert — a soft ELASTIC body that RINGS after every hit: the
// spring-mass idea seen through modal analysis.  A struck elastic body's
// response is a superposition of damped eigenmodes — and the engine's
// per-instrument onset envelopes (audioKick/Snare/Hat, exponentially
// decaying) ARE those damping envelopes.  Each instrument strikes its own
// mode family at a FIXED ring frequency (anti-flicker: only amplitudes
// vary, the oscillator phases run continuously):
//   KICK  -> the slow l=2 squash-and-stretch (volume-preserving wobble),
//   SNARE -> the l=3 three-lobed flex, rung at a higher pitch,
//   HAT   -> a fine high-order surface shimmer.
// Between hits the body settles into a gentle breathing rest — then the
// next kick SQUASHES it and it visibly rings down.  Sphere grid like
// SpectralOrb; the complement scene: impulse response instead of
// continuous spectral drive.

in vec4 attrA; ///< Vertex attribute A (meaning per geometry kind, see the stage's header; e.g. position or u/v and an
               ///< index).
in vec4 attrB; ///< Vertex attribute B (meaning per geometry kind; e.g. normal or per-element seeds).

uniform mat4  projM;        ///< Projection matrix.
uniform float eyeOff;       ///< Stereo eye offset (0 in mono).
uniform float time;         ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float audioAdvance; ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                            ///< backwards).
uniform float sceneSeed;    ///< A random number fixed per activation.

uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSnare;     ///< Snare envelope, 0..1.
uniform float audioHat;       ///< Hi-hat / cymbal onset envelope, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioDrop;      ///< Drop envelope: high after a detected drop, decaying.
uniform float audioBassSlow;  ///< The low band over about a second, 0..1: geometry may follow it (rule V7d).
uniform float audioHighSlow;  ///< The high band over about a second, 0..1: geometry may follow it (rule V7d).

out vec3  vNorm; ///< Norm (from the vertex stage).
out vec3  vView; ///< View vector (from the vertex stage).
out float vDefo; ///< Defo (from the vertex stage).
out float vHue;  ///< Hue (from the vertex stage).

/**  Damped modal displacement at direction d.
 *
 * @param d   The direction (unit length). (in)
 * @param th  Azimuth (radians). (in)
 * @param ph  Polar angle (radians). (in)
 *
 * @return
 *   The displacement.
 *
 * The envelopes decay host-side; cos(w*time) runs free — amplitude-gated ringing, no phase remapping.
 **/
float modes( vec3 d, float th, float ph )
{
    float x = d.x, y = d.y, z = d.z;
    float sp = sin( ph );
    float s = 0.0;

    // KICK: l=2 squash (Y20) + a tumbling l=2 partner, slow fat wobble.
    float ring_k = cos( time * 9.0 ) * 0.65 + cos( time * 6.2 + 1.3 ) * 0.35;
    s += audioBassSlow * 0.16 * ring_k * ( 3.0 * z * z - 1.0 ) * 0.5;
    s += audioBassSlow * 0.09 * cos( time * 7.4 + 0.7 ) * ( x * x - y * y );

    // SNARE: l=3 flex, faster ring.
    float ring_s = cos( time * 16.0 + sceneSeed * 6.28 );
    s += audioSwell * 0.11 * ring_s * cos( 3.0 * th ) * sp * sp * sp;
    s += audioSwell * 0.07 * cos( time * 19.0 + 2.1 ) * ( 2.5 * z * z - 1.5 ) * z;

    // HAT: fine shimmer, high order, quick ring.
    // Hat shimmer. Was cos(time*31) = 4.9 Hz -- the one temporal-budget
    // warning in the catalogue, and precisely the fast trembling the house
    // rules forbid. 18 rad/s = 2.9 Hz keeps the nervous-hat character
    // inside the full-frame budget.
    s += audioHighSlow * 0.040 * cos( time * 18.0 ) * cos( 8.0 * th + 1.7 ) * pow( sp, 6.0 );
    s += audioHighSlow * 0.030 * cos( time * 17.0 + 0.9 ) * cos( ( 10.5 ) * ph - 0.785 );

    // Resting breath so the body never looks dead.
    s += 0.020 * sin( time * 1.1 + sceneSeed * 6.28 ) * ( 0.6 + 0.4 * audioSwell );

    return s;
}

/**  Point of the jelly's surface at mesh coordinate (u, v), with its modal displacement.
 *
 * @param u  Around, 0..1. (in)
 * @param v  From top to bottom, 0..1. (in)
 *
 * @return
 *   The point.
 **/
vec3 jellyPoint( float u, float v )
{
    float th = u * 6.2831853;
    float ph = v * 3.1415927;
    vec3  d = vec3( sin( ph ) * cos( th ), cos( ph ), sin( ph ) * sin( th ) );

    float ra = time * 0.06;
    d.xz = mat2( cos( ra ), -sin( ra ), sin( ra ), cos( ra ) ) * d.xz;
    float th2 = atan( d.z, d.x );
    float ph2 = acos( clamp( d.y, -1.0, 1.0 ) );

    float defo = modes( d, th2, ph2 );
    vec3  p = d * 8.5 * ( 1.0 + defo );
    // (03.12.2026: the frame follows the slow swell, V7d)

    // Volume-preserving squash-and-stretch on the kick: as it flattens in
    // y it bulges in xz (the classic animation principle, physically the
    // incompressibility of a jelly).
    float sq = 1.0 - 0.16 * audioSwell * cos( time * 9.0 );
    p.y *= sq;
    p.xz /= sqrt( sq );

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
    // (03.12.2026, rule V7d: what reaches a position follows the slow signals -- the low, middle and high band over
    // a second, the swell, the eased drop --, not the drums' or the bands' own envelopes: on those the shape stood
    // elsewhere within a frame or two of every hit.  Found by following the variables to gl_Position.)
    float u = attrA.x, v = attrA.y;

    vec3 p = jellyPoint( u, v );
    // dU x dV points outward for this (theta, phi-from-north) mapping.
    vec3 pu = jellyPoint( u + 0.004, v );
    vec3 pv = jellyPoint( u, v + 0.004 );
    vec3 nrm = normalize( cross( pu - p, pv - p ) );
    p = tumble( p );
    nrm = tumble( nrm );

    vec3 vp = p + vec3( 0.0, 0.0, 27.0 );
    vp.x -= eyeOff;
    gl_Position = projM * vec4( vp.x, vp.y, -vp.z, 1.0 );
    gl_Position.x += eyeOff * 0.05 * gl_Position.w;

    vNorm = nrm;
    // Camera sits at MODEL-space (0,0,-27): vertices are shifted +27 in z
    // and the projection looks down -z — the +27 version put the "eye"
    // BEHIND the body and blew the fresnel term up to 4x (flat white blob).
    vView = normalize( vec3( 0.0, 0.0, -27.0 ) - p );
    vDefo = clamp( abs( length( p ) / 8.5 - 1.0 ) * 5.0, 0.0, 1.0 );
    vHue = audioChromaHue;
}
