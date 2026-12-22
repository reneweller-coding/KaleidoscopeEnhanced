#version 330 core
/*****************************************************************************\
 *                              ExplodedViewDiagram.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  EXPLODED VIEW DIAGRAM: hands the model through to the geometry stage, which takes it apart (a part is a matter of
 *  whole triangles, and here there is only a corner).
 *
 *  @author René Weller
 */
in vec4 attrA; ///< mesh: xyz = object-space position, w = U.  shell: xyz = world-space position on the shell.
in vec4 attrB; ///< mesh: xyz = object-space normal,   w = V.  shell: xyz = outward direction.

uniform int meshVertexCount; ///< Vertices of the scene's mesh.

out vec3  gPos;    ///< Position (to the geometry stage).
out vec3  gNormal; ///< Normal (to the geometry stage).
out vec2  gUV;     ///< Texture coordinate (to the geometry stage).
out float gBg;     ///< 1 for the sky shell (to the geometry stage).

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool is_bg = gl_VertexID >= meshVertexCount;
    gPos = attrA.xyz;
    gNormal = attrB.xyz;
    gUV = is_bg ? vec2( 0.0 ) : vec2( attrA.w, attrB.w );
    gBg = is_bg ? 1.0 : 0.0;
    gl_Position = vec4( 0.0, 0.0, 0.0, 1.0 ); // the geometry stage writes the real one
}
