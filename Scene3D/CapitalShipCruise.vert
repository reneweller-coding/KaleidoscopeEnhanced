#version 330 core
/*****************************************************************************\
 *                           CapitalShipCruise.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of CapitalShipCruise.frag: the camera's path and where the craft stand (see there).
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Position of the vertex (xyz) and its texture u (w).
in vec4 attrB; ///< Normal (xyz; its length is the shade) and texture v (w).

uniform mat4  projM;            ///< Projection matrix.
uniform float eyeOff;           ///< Stereo eye offset (0 in mono).
uniform float time;             ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float sceneTime;        ///< Seconds since this activation (starts at 0).
uniform float sceneProgress;    ///< Progress through this scene's solo time, 0..1.
uniform int   mesh2VertexCount; ///< First vertex of the sky shell (the second model's run ends here).
uniform mat3  meshOrient;       ///< Rotation of the model into its craft frame (nose +Z, up +Y).
uniform vec3  meshOrientExtent; ///< Half-extents of the model in its craft frame.
uniform vec3  meshOrientCenter; ///< Centre of the model in its craft frame.

uniform float ringZP; ///< Where the crew ring sits along the ship (-0.5 stern .. 0.5 bow).
uniform float ringWP; ///< Half the length of what turns with it (0: no ring turns).
uniform float axisP;  ///< Height of the ship's axis over the middle of its box, ship lengths.
uniform float sizeP;  ///< Size of the craft, 1 = as staged.
uniform float sideP;  ///< How far beside the camera it passes, ship lengths (left -, right +).

out vec2  vUV;     ///< Material texture coordinate.
out vec3  vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
out vec3  vPos;    ///< Position relative to the camera, along the world's axes.
out vec3  vLocal;  ///< Position in the model's own frame.
out float vPart;   ///< 0 the sky, 1 the first model, 2 the second.

/**  Projects a world position through a camera that looks from an eye towards a target.
 *
 * @param w     The position (world). (in)
 * @param eye   The camera's place. (in)
 * @param look  The direction it looks in (unit). (in)
 * @param up    Which way is up for it. (in)
 *
 * @return
 *   The clip-space position.  Its depth is that of a projection without a far plane: hulls and halls run on for
 *   more than the engine's 220 units, and what lies behind stays behind.
 *
 * The world is left-handed: x to the right, y up, z away from the camera.
 **/
vec4 project( vec3 w, vec3 eye, vec3 look, vec3 up )
{
    vec3 right = normalize( cross( up, look ) );
    vec3 top = cross( look, right );
    vec3 d = w - eye;
    vec3 vp = vec3( dot( right, d ), dot( top, d ), dot( look, d ) );
    vp.x -= eyeOff;
    vec4 clip = projM * vec4( vp.x, vp.y, -vp.z, 1.0 );
    clip.x += eyeOff * 0.045 * clip.w;
    clip.z = clip.w - 1.0;
    return clip;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount;
    float fit = 0.5 / max( max( meshOrientExtent.x, meshOrientExtent.y ), meshOrientExtent.z );
    vec3  q = ( meshOrient * attrA.xyz - meshOrientCenter ) * fit, n = meshOrient * attrB.xyz; // one unit long, nose +Z
    // The crew ring turns for weight, once in some twenty seconds, whatever the rest of the ship does.
    if ( ringWP > 0.0 && abs( q.z - ringZP ) < ringWP )
    {
        float a = 0.29 * time, c = cos( a ), s = sin( a );
        q.xy = vec2( c * q.x - s * ( q.y - axisP ), s * q.x + c * ( q.y - axisP ) + axisP );
        n.xy = vec2( c * n.x - s * n.y, s * n.x + c * n.y );
    }
    vec3  local = q;
    float len = 250.0 * ( sizeP > 0.01 ? sizeP : 1.0 );
    float t = sceneProgress + 0.0016 * sceneTime;
    vec3  at = vec3( sideP * len, ( meshOrientExtent.y * fit + 0.035 ) * len, ( -0.34 + 1.48 * t ) * len + 14.0 );
    float roll = 0.10 * sign( sideP + 1e-4 ), c = cos( roll ), s = sin( roll );
    vec3  w = vec3( c * q.x - s * q.y, s * q.x + c * q.y, q.z ) * len + at;
    n.xy = vec2( c * n.x - s * n.y, s * n.x + c * n.y );
    vec3 eye = vec3( 0.0 ), up = vec3( 0.0, 1.0, 0.0 );
    vec3 look = normalize( vec3( 0.55 * sideP + 0.03 * sin( 0.05 * time ), 0.40 - 0.10 * sceneProgress, 1.0 ) );
    if ( sky )
    {
        w = eye + attrA.xyz;
        n = vec3( 0.0 );
        local = vec3( 0.0 );
    }
    gl_Position = project( w, eye, look, up );
    if ( sky )
        gl_Position.z = gl_Position.w * 0.999999;

    vUV = vec2( attrA.w, attrB.w );
    vNormal = n; // not normalised: its length is the shade (MeshImport.cpp)
    vPos = w - eye;
    vLocal = local;
    vPart = sky ? 0.0 : 1.0;
}
