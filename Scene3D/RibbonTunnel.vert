#version 330 core
/*****************************************************************************\
 *                              RibbonTunnel.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage companion to RibbonTunnel.frag -- see that file's header for this scene's description.
 *
 *  @author René Weller
 */
// RibbonTunnel.vert — a REAL 3D tunnel of 20 glowing ribbons twisting around
// the flight path, each on its own nested shell (radius 2.5 to 10.6) so the
// tube reads as a depth of layers rather than one hollow wall.  The tube
// weaves through space, the bar phase swings the twist, every kick bulges the
// tunnel just ahead of the camera, drops light all ribbons.  Additive glow, no
// depth test (order-independent).
//   attrA.x = t along the tube, attrA.y = side (-1/+1), attrA.w = ribbon index
//   attrB   = per-ribbon seeds
// True stereo: eyeOff shifts the view; convergence re-centres after proj.

in vec4 attrA; ///< Vertex attribute A (meaning per geometry kind, see the stage's header; e.g. position or u/v and an
               ///< index).
in vec4 attrB; ///< Vertex attribute B (meaning per geometry kind; e.g. normal or per-element seeds).

uniform mat4  projM;  ///< Projection matrix.
uniform float eyeOff; ///< Stereo eye offset (0 in mono).
uniform float time;   ///< Seconds since this activation, plus a rolled start (see sceneTime).

uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioPhrasePos; ///< Position within the current 8-bar phrase, 0..1 (a clock that never jumps).
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioDrop;      ///< Drop envelope: high after a detected drop, decaying.

out vec4  vCol;  ///< Colour (from the vertex stage).
out float vSide; ///< Which side of a strip (from the vertex stage).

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
    float t = attrA.x;    // 0..1 along the tube
    float side = attrA.y; // ribbon cross direction
    float ri = attrA.w;

    const float L = 160.0;
    float       cam_z = time * 5.5 + audioAdvance * 14.0; // noticeably faster flight
    float       z = mod( t * L - cam_z, L );              // 0..L ahead of the camera

    // The tube centre weaves HARD through ABSOLUTE space — the slalom curve
    // scrolls past the camera (a weave over relative z is a frozen shape:
    // that static look was exactly the old scene's problem).
    // Long, sweeping curves (the fast weave shook the frame nervously).
    float z_abs = z + cam_z;
    vec2  cw = vec2( sin( z_abs * 0.020 + 1.3 ), cos( z_abs * 0.016 ) ) * 9.0
               + vec2( sin( z_abs * 0.007 ), cos( z_abs * 0.006 + 2.0 ) ) * 6.0;

    // Ribbon angle around the tube: per-ribbon slot + twist along z + a
    // smooth per-bar swing.
    float ang = ri / 20.0 * 6.2831853
                + z * 0.035
                // (once a phrase, not once a bar, since 04.12.2026: the bundle's swing is the frame's geometry, and
                // on the bar the near ribbons crossed the corners within a few frames -- rule V7d; 49 frames of a
                // blinking tile in 22 s on the bench with the event piece, a third of them at a bar's wrap)
                + 0.5 * sin( 6.2831853 * audioPhrasePos )
                + time * 0.05 + attrB.x * 6.2831853;

    // NESTED radii: one shared radius drew all 20 ribbons onto a single tube
    // wall, which left the vanishing point and the four corners of the frame
    // empty (the scan measured a third of the picture black).  A golden-ratio
    // spread gives every ribbon its own shell, from a tight one that carries
    // the centre of the view out to wide ones that sweep the edges.
    float rmul = 0.42 + 1.35 * fract( ri * 0.6180339 );

    // Radius: swell breathes it, the kick bulges the tunnel just ahead.
    float rad = 6.0 * rmul * ( 1.0 + 0.10 * audioSwell )
                + 0.0;

    vec2 c2 = cw + vec2( cos( ang ), sin( ang ) ) * rad;
    vec2 tangent = vec2( -sin( ang ), cos( ang ) );
    c2 += tangent * side * ( 0.35 + 0.25 * attrB.y ) * ( 0.6 + 0.5 * rmul );

    // Camera rides the SAME weave slightly ahead of its own position (it
    // flies inside the slalom) and rolls into the curves.
    float cam_a = cam_z + 2.0;
    vec2  cam_w = vec2( sin( cam_a * 0.020 + 1.3 ), cos( cam_a * 0.016 ) ) * 9.0
                  + vec2( sin( cam_a * 0.007 ), cos( cam_a * 0.006 + 2.0 ) ) * 6.0;
    vec3  vp = vec3( c2.x - cam_w.x, c2.y - cam_w.y, z );
    float roll = 0.14 * cos( cam_a * 0.020 + 1.3 ); // gentle bank
    vp.xy = mat2( cos( roll ), -sin( roll ), sin( roll ), cos( roll ) ) * vp.xy;
    vp.x -= eyeOff;
    gl_Position = projM * vec4( vp.x, vp.y, -vp.z, 1.0 );
    gl_Position.x += eyeOff * 0.06 * gl_Position.w; // converge ~20 units out
    if ( z < 0.6 )
        gl_Position = vec4( 0.0, 0.0, -3.0, 1.0 ); // behind camera: clipped

    // Neon colour per ribbon, key-hue drift, distance fog + kick highlight.
    // Bounded hue spread (was a full-circle rainbow across the ribbons)
    vec3  col = hueRot( vec3( 0.2, 0.7, 1.0 ),
                        attrB.z * 0.9 + sin( audioChromaHue ) * 0.5 );
    float kick_glow = audioKick * exp( -abs( z - 14.0 ) * 0.10 );
    col *= ( 0.5 + 0.5 * attrB.w )
           * ( 1.0 + 0.4 * kick_glow + 0.4 * audioDrop ); // (1.5 and 1.2 until 04.12.2026, V7d)
    // A touch less fog than the old 0.020: with the ribbons spread over nested
    // shells, the far half of the tunnel is what carries the frame's edges,
    // and at 0.020 it had faded to nothing before it got there.
    // (the loop's far end comes in from nothing: what wrapped there stood at the end of the run at once -- found in
    // the source on 03.12.2026)
    float fog = exp( -z * 0.016 ) * smoothstep( L, L - 20.0, z );
    vCol = vec4( col * fog * 1.15, 1.0 );
    vSide = side;
}
