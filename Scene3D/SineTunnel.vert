#version 330 core
/*****************************************************************************\
 *                              SineTunnel.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage companion to SineTunnel.frag -- see that file's header for this scene's description.
 *
 *  @author René Weller
 */
// SineTunnel.vert — a smooth procedural warp tunnel (the MilkDrop classic
// without the image): the tube's radius carries slow harmonic ripples
// travelling toward the camera; colours flow along the walls in the frag.
// attrA.x = angle, attrA.y = length.  Static mesh — motion lives in the
// ripple phases and the flowing shading, so nothing tears.

in vec4 attrA; ///< Vertex attribute A (meaning per geometry kind, see the stage's header; e.g. position or u/v and an
               ///< index).
in vec4 attrB; ///< Vertex attribute B (meaning per geometry kind; e.g. normal or per-element seeds).

uniform mat4  projM;  ///< Projection matrix.
uniform float eyeOff; ///< Stereo eye offset (0 in mono).
uniform float time;   ///< Seconds since this activation, plus a rolled start (see sceneTime).

uniform float audioBass;     ///< Bass band level, 0..1.
uniform float audioSwell;    ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioAdvance;  ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                             ///< backwards).
uniform float audioKick;     ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioDrop;     ///< Drop envelope: high after a detected drop, decaying.
uniform float audioRotPhase; ///< Accumulated rotation angle (radians), driven by the music.

out vec2  vUV;   ///< Texture coordinate 0..1 over the screen (from the vertex stage).
out float vDist; ///< Distance (from the vertex stage).
out float vAng;  ///< Ang (from the vertex stage).

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float u = attrA.x;
    float w = attrA.y;

    float z = 1.5 + w * 140.0;
    float ang = u * 6.2831853;

    // Harmonic radius ripples travelling down the tube — all smooth.
    float ph = time * 0.8 + audioAdvance * 1.0;
    // (03.12.2026: the frame follows the slow swell, V7d)
    float r = 10.0
              + sin( z * 0.20 - ph ) * ( 0.7 + 1.4 * audioSwell )
              + sin( z * 0.09 + ph * 0.5 ) * 0.8
              + sin( ang * 3.0 + z * 0.06 - ph * 0.3 ) * 0.6;
    r *= 1.0 + 0.06 * audioSwell;

    // KICK PUNCH: a sharp constriction ring races away from the camera on
    // every kick; a DROP blows the whole tube wide for a beat.
    float punch_z = fract( z * 0.02 - audioAdvance * 0.15 );
    // (kick punch wave removed, V7d)
    r *= 1.0 + 0.10 * audioSwell;

    // SERPENTINE FLIGHT: the tube winds through ABSOLUTE space and the
    // camera flies its centreline — sweeping banked curves keep revealing
    // new tunnel around each bend (the fixed straight "hole" is gone).
    float cam_z = time * 9.0 + audioAdvance * 14.0;
    float z_abs = z + cam_z;
    vec2  path = vec2( sin( z_abs * 0.022 + 1.0 ), cos( z_abs * 0.017 ) ) * 10.0
                 + vec2( sin( z_abs * 0.008 ), cos( z_abs * 0.006 + 2.0 ) ) * 7.0;
    vec2  cam_p = vec2( sin( cam_z * 0.022 + 1.0 ), cos( cam_z * 0.017 ) ) * 10.0
                  + vec2( sin( cam_z * 0.008 ), cos( cam_z * 0.006 + 2.0 ) ) * 7.0;

    vec3  vp = vec3( cos( ang ) * r + path.x - cam_p.x,
                     sin( ang ) * r + path.y - cam_p.y, z );
    float roll_a = audioRotPhase * 0.4 + 0.5 * cos( cam_z * 0.022 + 1.0 );
    vp.xy = mat2( cos( roll_a ), -sin( roll_a ), sin( roll_a ), cos( roll_a ) ) * vp.xy;

    vp.x -= eyeOff;
    gl_Position = projM * vec4( vp.x, vp.y, -vp.z, 1.0 );
    gl_Position.x += eyeOff * 0.06 * gl_Position.w;

    vUV = vec2( u, w );
    vDist = z;
    vAng = ang;
}
