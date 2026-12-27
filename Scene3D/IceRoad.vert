#version 330 core
/*****************************************************************************\
 *                              IceRoad.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of IceRoad.frag: the file of sledges and the camera beside it (see there).
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Position of the vertex (xyz) and its texture u (w).
in vec4 attrB; ///< Normal (xyz; its length is the shade) and texture v (w).

uniform mat4  projM;            ///< Projection matrix.
uniform float eyeOff;           ///< Stereo eye offset (0 in mono).
uniform float sceneTime;        ///< Seconds since this activation (starts at 0).
uniform int   meshInstances;    ///< Number of instances the scene draws (the entry's instances).
uniform int   mesh2VertexCount; ///< First vertex of the sky shell (the second model's run ends here).

uniform float viewP; ///< Which of the scene's camera places (see the file description of the .frag).

out vec2  vUV;     ///< Material texture coordinate.
out vec3  vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
out vec3  vPos;    ///< Position relative to the camera, along the world's axes.
out vec3  vWorld;  ///< Position in the scene, tens of metres.
out float vPart;   ///< 0 the sky, 1 the first model, 2 the second.
out float vLamp;   ///< Factor for the piece's own lamps.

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

/**  Takes a piece out of a kit (Tools/shipyard/kits.py): which cell of the raster this vertex lies in, and where in
 * it.
 *
 * @param p     Position in the file. (in)
 * @param n     Cells along each edge of the raster. (in)
 * @param cell  The number of the piece, x fastest. (out)
 *
 * @return
 *   The place in its cell, -0.5 .. 0.5.
 **/
vec3 piece( vec3 p, float n, out float cell )
{
    vec3 g = ( vec3( -p.x, p.yz ) + 0.5 ) * n, id = clamp( floor( g ), 0.0, n - 1.0 ); // the files are mirrored in x
    cell = id.x + n * ( id.y + n * id.z );
    vec3 q = g - id - 0.5;
    return vec3( -q.x, q.yz );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount, second = false;
    float t = sceneTime, cell;
    vec3  q = piece( attrA.xyz, 2.0, cell ) * 19.0, n = attrB.xyz, w, eye, look, up = vec3( 0.0, 1.0, 0.0 );
    float lamp = float( gl_InstanceID ) * 8.0 + floor( cell + 0.5 ), run = 1.25 * t;
    // The first is number 0, the others follow 240 metres behind each other; on the ice they sway a little.
    float roll = 0.010 * sin( 0.7 * t + 2.1 * lamp );
    w = q + vec3( 0.10 * sin( 0.23 * t + 1.7 * lamp ), 3.0, 0.0 );
    w.xy += vec2( -roll * w.y, roll * w.x );
    w.z += run - 24.0 * lamp;
    if ( viewP > 1.5 ) // standing by the road
    {
        eye = vec3( 13.5, 2.6, 36.0 );
        look = normalize( vec3( -0.42, 0.10, -1.0 ) );
    }
    else if ( viewP > 0.5 ) // over the file
    {
        eye = vec3( 33.0, 25.0, -214.0 + 1.42 * t );
        look = normalize( vec3( -0.40, -0.20, 1.0 ) );
    }
    else // beside the leaders, a little slower than they are
    {
        eye = vec3( -15.0, 4.4, 34.0 + 1.10 * t );
        look = normalize( vec3( 0.34, 0.02, -1.0 ) );
    }
    if ( sky )
    {
        w = eye + attrA.xyz * ( gl_InstanceID == 0 ? 1.0 : 0.0 ); // one sky for all the instances
        n = q = vec3( 0.0 );
    }
    gl_Position = project( w, eye, look, up );
    if ( sky )
        gl_Position.z = gl_Position.w * 0.999999;

    vUV = vec2( attrA.w, attrB.w );
    vNormal = n; // not normalised: its length is the shade (MeshImport.cpp)
    vPos = w - eye;
    vWorld = w;
    vLamp = lamp;
    vPart = sky ? 0.0 : second ? 2.0
                               : 1.0;
}
