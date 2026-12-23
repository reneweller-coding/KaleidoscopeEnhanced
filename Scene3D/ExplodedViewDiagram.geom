#version 330 core
/*****************************************************************************\
 *                              ExplodedViewDiagram.geom
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  EXPLODED VIEW DIAGRAM: a ship as the exploded drawing of a technical manual.
 *
 *  The craft is taken apart as a manual does it: cut into sections across its longest axis, which are drawn apart
 *  along that axis, and what lies outside the core -- plating, tanks, rings, vanes -- lifted off outward in eight
 *  directions.  Every panel goes with the part its middle lies in, so the parts are rigid.  (Until 22.12.2026 the
 *  vertices moved along a smooth field of the position: nothing tore, but nothing came apart either -- the hull bent
 *  like a banana.)  The outer parts go first and come back last.  All of it on sceneProgress, never on a beat; the
 *  model turns slowly on the scene clock.  No camera motion.
 *
 *  @author René Weller
 */

/// Layout qualifiers of this stage (work-group size, or the primitive in or out).
layout( triangles ) in;
/// Layout qualifiers of this stage (work-group size, or the primitive in or out).
layout( triangle_strip, max_vertices = 3 ) out;

in vec3  gPos[];    ///< Object-space position (from the vertex stage).
in vec3  gNormal[]; ///< Normal (from the vertex stage).
in vec2  gUV[];     ///< Texture coordinate (from the vertex stage).
in float gBg[];     ///< 1 for the sky shell (from the vertex stage).

out vec2  vUV;     ///< Texture coordinate 0..1 over the material.
out vec3  vNormal; ///< Surface normal.
out vec3  vObj;    ///< Object-space position.
out vec3  vPos;    ///< Position.
out float vBg;     ///< Background flag.
out float vSpread; ///< How far this part has moved out.

uniform mat4  projM;         ///< Projection matrix.
uniform float eyeOff;        ///< Stereo eye offset (0 in mono).
uniform float sceneAdvance;  ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float sceneTime;     ///< Seconds since this scene was activated.
uniform float sceneProgress; ///< Progress through this scene's solo time, 0..1.
uniform vec3  meshExtent;    ///< Half size of the scene's mesh bounding box.
uniform vec3  meshCenter;    ///< Centre of the scene's mesh bounding box.

uniform float sizeP;   ///< Size knob, 0..1.
uniform float spreadP; ///< Spread knob, 0..1.

const float kSections = 7.0; ///< Sections along the longest axis.

/**  How far apart the parts of one shell stand, 0..1, over the scene's arc.
 *
 * @param prog  Progress through the scene, 0..1. (in)
 * @param late  0 = the outermost shell (first out, last back), 1 = the sections themselves. (in)
 *
 * @return
 *   0 = in place, 1 = fully drawn out.
 **/
float drawnOut( float prog, float late )
{
    float s = 0.10 * late;
    return smoothstep( 0.06 + s, 0.34 + s, prog ) * ( 1.0 - smoothstep( 0.70 - s, 0.96 - s, prog ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    if ( gBg[0] > 0.5 ) // the paper
    {
        for ( int i = 0; i < 3; ++i )
        {
            vUV = vec2( 0.0 );
            vNormal = normalize( gNormal[i] );
            vObj = gPos[i];
            vPos = gPos[i];
            vBg = 1.0;
            vSpread = 0.0;
            gl_Position = projM * vec4( gPos[i].x - eyeOff, gPos[i].y, -gPos[i].z, 1.0 );
            gl_Position.z = gl_Position.w * 0.999999;
            EmitVertex();
        }
        EndPrimitive();
        return;
    }

    // The craft's own axes: a along its longest side, b and c across.  One unit is half its length.
    float len = max( max( meshExtent.x, meshExtent.y ), max( meshExtent.z, 1e-4 ) );
    vec3  a = meshExtent.z >= len ? vec3( 0.0, 0.0, 1.0 ) : meshExtent.y >= len ? vec3( 0.0, 1.0, 0.0 )
                                                                                : vec3( 1.0, 0.0, 0.0 );
    vec3  b = a.yzx, c = a.zxy;

    // Which part this triangle belongs to: the section, the shell and the direction its middle lies in.  The middle of
    // the longest edge stands for it: a panel is two triangles that share it, so both go the same way (by their own
    // middles they parted, and every cut had teeth).
    vec3  e0 = gPos[1] - gPos[0], e1 = gPos[2] - gPos[1], e2 = gPos[0] - gPos[2];
    float l0 = dot( e0, e0 ), l1 = dot( e1, e1 ), l2 = dot( e2, e2 );
    vec3  mid = l0 >= l1 && l0 >= l2 ? gPos[0] + gPos[1] : l1 >= l2 ? gPos[1] + gPos[2]
                                                                    : gPos[2] + gPos[0];
    mid = ( 0.5 * mid - meshCenter ) / len;
    float sec = clamp( floor( ( dot( mid, a ) * 0.5 + 0.5 ) * kSections ), 0.0, kSections - 1.0 );
    float along = ( sec + 0.5 ) / kSections * 2.0 - 1.0;
    vec2  q = vec2( dot( mid, b ), dot( mid, c ) );
    float r = length( q );
    float shell = r < 0.045 ? 0.0 : r < 0.17 ? 0.4
                                             : 1.0;
    float way = floor( atan( q.y, q.x + 1e-6 ) / 0.78539816 + 0.5 ) * 0.78539816; // the nearest of eight directions

    float prog = clamp( sceneProgress, 0.0, 1.0 );
    float reach = 0.6 + 0.6 * clamp( spreadP, 0.0, 1.0 );
    vec3  off = a * ( along * 0.55 * reach * drawnOut( prog, 1.0 ) )
                + ( b * cos( way ) + c * sin( way ) ) * ( shell * 0.30 * reach * drawnOut( prog, 1.0 - shell ) );

    float ry = sceneAdvance * 0.1 + sceneTime * 0.025 + 0.6;
    float rx = 0.35;
    mat3  RY = mat3( cos( ry ), 0.0, -sin( ry ), 0.0, 1.0, 0.0, sin( ry ), 0.0, cos( ry ) );
    mat3  RX = mat3( 1.0, 0.0, 0.0, 0.0, cos( rx ), sin( rx ), 0.0, -sin( rx ), cos( rx ) );
    mat3  R = RX * RY;
    float size = 5.4 * ( sizeP > 0.05 ? sizeP : 1.0 );
    for ( int i = 0; i < 3; ++i )
    {
        vec3 p = ( gPos[i] - meshCenter ) / len;
        vec3 world = R * ( p + off ) * size + vec3( 0.0, 0.0, 15.0 );
        vUV = gUV[i];
        vNormal = R * normalize( gNormal[i] );
        vObj = p;
        vPos = world;
        vBg = 0.0;
        vSpread = 0.6 * length( off );
        gl_Position = projM * vec4( world.x - eyeOff, world.y, -world.z, 1.0 );
        gl_Position.x += eyeOff * 0.045 * gl_Position.w;
        EmitVertex();
    }
    EndPrimitive();
}
