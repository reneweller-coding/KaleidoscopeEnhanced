#version 330 core
/*****************************************************************************\
 *                              KaleidoscopeOrganism.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage companion to KaleidoscopeOrganism.frag -- see that file's header for this scene's description.
 *
 *  @author René Weller
 */
// KaleidoscopeOrganism.vert — the organism arrives already mirror-replicated
// by the compute generator (see KaleidoscopeOrganism.comp); this stage just
// turns the whole thing slowly so the kaleidoscope symmetry reads as real 3D
// volume rather than a flat rosette.

in vec4 attrA; ///< xyz = object position, w = branch age (1 = oldest)
in vec4 attrB; ///< xyz = normal, w = radial depth 0..1

out vec3  vObj;    ///< Object-space position (from the vertex stage).
out vec3  vNormal; ///< Surface normal (from the vertex stage).
out vec3  vView;   ///< View vector (from the vertex stage).
out float vAge;    ///< Age (from the vertex stage).
out float vDepth;  ///< Depth (from the vertex stage).

uniform mat4  projM;        ///< Projection matrix.
uniform float eyeOff;       ///< Stereo eye offset (0 in mono).
uniform float audioAdvance; ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                            ///< backwards).
uniform float audioSwell;   ///< Slow swell of the music (seconds), 0..1.

uniform float camDistP; ///< Camera distance knob, 0..1.

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec3 p = attrA.xyz; // already framed + mirror-replicated by the generator

    float ya = audioAdvance * 0.06;
    mat3  yaw = mat3( cos( ya ), 0.0, -sin( ya ), 0.0, 1.0, 0.0, sin( ya ), 0.0, cos( ya ) );

    vec3 pw = yaw * p;
    // The camera comes closer on the slow swell; on audioLevel it pumped with every hit -- the frame never
    // moves on a fast envelope (jump screening, 02.12.2026).
    float dist = camDistP * ( 1.0 - 0.04 * audioSwell );
    vec3  vp = vec3( pw.x - eyeOff, pw.y, pw.z + dist );

    vObj = p;
    vNormal = yaw * attrB.xyz;
    vView = normalize( -vp );
    vAge = attrA.w;
    vDepth = attrB.w;

    gl_Position = projM * vec4( vp.x, vp.y, -vp.z, 1.0 );
    gl_Position.x += eyeOff * 0.045 * gl_Position.w;
}
