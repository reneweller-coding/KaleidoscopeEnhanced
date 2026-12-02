#version 330 core
/*****************************************************************************\
 *                              GrowthTree.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage companion to GrowthTree.frag -- see that file's header for this scene's description.
 *
 *  @author René Weller
 */
// GrowthTree.vert — vertices arrive finished from GrowthTree.comp; place the
// tree and pass the shading data through.

in vec4 attrA; ///< xyz = object position, w = depth 0..1
in vec4 attrB; ///< xyz = normal, w = 0 wood / 1 leaf

out vec3  vObj;    ///< Object-space position (from the vertex stage).
out vec3  vNormal; ///< Surface normal (from the vertex stage).
out vec3  vView;   ///< View vector (from the vertex stage).
out float vDepth;  ///< Depth (from the vertex stage).
out float vKind;   ///< Element kind (from the vertex stage).

uniform mat4  projM;        ///< Projection matrix.
uniform float eyeOff;       ///< Stereo eye offset (0 in mono).
uniform float audioAdvance; ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                            ///< backwards).
uniform float audioSwell;   ///< Slow swell of the music (seconds), 0..1.

uniform float camDistP; ///< Camera distance knob, 0..1.
uniform float camHP;    ///< Camera height knob, 0..1.

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec3 p = attrA.xyz;

    float ya = audioAdvance * 0.075;
    mat3  yaw = mat3( cos( ya ), 0.0, -sin( ya ), 0.0, 1.0, 0.0, sin( ya ), 0.0, cos( ya ) );
    vec3  pw = yaw * p;

    // The grove needs the camera much further back than the single tree did:
    // its ring reaches ~9.8 units out from the centre, and the eye has to sit
    // clear of that or a trunk swings straight through it as the grove turns.
    // The camera comes closer on the slow swell; on audioLevel it pumped with every hit -- the frame never
    // moves on a fast envelope (jump screening, 02.12.2026).
    float dist = camDistP * 2.15 * ( 1.0 - 0.04 * audioSwell );
    vec3  vp = vec3( pw.x - eyeOff, pw.y - camHP, pw.z + dist );

    vObj = p;
    vNormal = yaw * attrB.xyz;
    vView = normalize( -vp );
    vDepth = attrA.w;
    vKind = attrB.w;

    gl_Position = projM * vec4( vp.x, vp.y, -vp.z, 1.0 );
    gl_Position.x += eyeOff * 0.045 * gl_Position.w;
}
