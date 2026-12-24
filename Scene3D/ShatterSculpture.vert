#version 330 core
/*****************************************************************************\
 *                              ShatterSculpture.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage companion to ShatterSculpture.geom/.frag -- see the .frag header for this scene's description.
 *
 *  This stage is a PASS-THROUGH: it hands object-space data on unchanged, because the shatter needs each triangle's
 *  centroid, and a centroid is not a property any single vertex has -- it only exists once the whole triangle is in
 *  view, which is exactly what the geometry stage gets. All placement and projection therefore happens in
 *  ShatterSculpture.geom.
 *
 *  @author René Weller
 */

#define MESH_EVEN 110000 ///< About so many triangles of one size: the loader cuts the large ones (Scene3DShader.cpp).

in vec4 attrA; ///< mesh: xyz = object-space position, w = U.  shell: xyz = world-space position on the shell.
in vec4 attrB; ///< mesh: xyz = object-space normal,   w = V.  shell: xyz = outward direction (reused as "sky
               ///< direction").

uniform int meshVertexCount; ///< Vertices of the scene's mesh.

out vec3  gPos;    ///< Positions of the four magnets.
out vec3  gNormal; ///< Normal (from the geometry stage).
out vec2  gUV;     ///< UV (from the geometry stage).
out float gBg;     ///< Bg (from the geometry stage).

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    gPos = attrA.xyz;
    gNormal = attrB.xyz;
    gUV = vec2( attrA.w, attrB.w );
    gBg = ( gl_VertexID >= meshVertexCount ) ? 1.0 : 0.0;
}
