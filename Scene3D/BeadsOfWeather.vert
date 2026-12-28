#version 330 core
/*****************************************************************************\
 *                              BeadsOfWeather.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of BeadsOfWeather.frag: the string of beads winding along its way, the camera beside it (see there).
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Position of the vertex (xyz) and its texture u (w).
in vec4 attrB; ///< Normal (xyz; its length is the shade) and texture v (w).

uniform mat4  projM;            ///< Projection matrix.
uniform float eyeOff;           ///< Stereo eye offset (0 in mono).
uniform float sceneTime;        ///< Seconds since this activation (starts at 0).
uniform int   meshVertexCount;  ///< Vertices of the first model.
uniform int   meshInstances;    ///< Number of instances the scene draws (the entry's instances).
uniform int   mesh2VertexCount; ///< First vertex of the sky shell (the second model's run ends here).

uniform float viewP; ///< Which of the scene's camera places (see the file description of the .frag).

out vec2       vUV;     ///< Material texture coordinate.
out vec3       vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
out vec3       vPos;    ///< Position relative to the camera, along the world's axes.
out vec3       vLocal;  ///< Position in the model's own frame.
out vec3       vWorld;  ///< Position in the scene, tens of metres.
out float      vPart;   ///< 0 the sky, 1 the first model, 2 the second.
flat out float vBead;   ///< Which bead of the string, from the last one on.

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

/**  The frame of a craft that heads somewhere.
 *
 * @param d   Where its nose points (unit). (in)
 * @param up  Which way its top points, roughly. (in)
 *
 * @return
 *   Its right, its top and its nose as the columns of a matrix.
 **/
mat3 heading( vec3 d, vec3 up )
{
    vec3 x = normalize( cross( up, d ) );
    return mat3( x, cross( d, x ), d );
}

/**  Where the string runs: a wave goes along it, from its first bead to its last.
 *
 * @param s  How far from its end, tens of metres. (in)
 *
 * @return
 *   The place.
 **/
vec3 string( float s )
{
    float a = s / 640.0 - 0.045 * sceneTime;
    return vec3( 150.0 * sin( a ), 74.0 * sin( 0.73 * a + 1.1 ), s );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount, second = gl_VertexID >= meshVertexCount;
    float t = sceneTime;
    vec3  n = attrB.xyz, q = attrA.xyz, w = q, eye, look, up = vec3( 0.0, 1.0, 0.0 );
    float cell;
    q = piece( attrA.xyz, 2.0, cell ) * 220.0;
    float bead = floor( cell + 0.5 ) + 8.0 * float( gl_InstanceID );
    float s = 210.0 * bead;
    vec3  o = string( s ), d = normalize( string( s + 40.0 ) - string( s - 40.0 ) );
    mat3  h = heading( d, up );
    w = o + h * q;
    n = h * n;
    vBead = bead;
    if ( viewP > 1.5 )
    {
        eye = vec3( 330.0, 330.0, 760.0 + 1.6 * t );
        look = normalize( vec3( -0.46, -0.52, 1.0 ) );
        up = vec3( 0.10, 1.0, 0.0 );
    }
    else if ( viewP > 0.5 )
    {
        eye = vec3( 215.0, 118.0, 6700.0 - 0.5 * t );
        look = normalize( vec3( -0.50, -0.20, -1.0 ) );
    }
    else
    {
        eye = vec3( -250.0, 60.0, 620.0 + 1.4 * t );
        look = normalize( vec3( 0.55, -0.12, 1.0 ) );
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
    vLocal = q;
    vWorld = w;
    vPart = sky ? 0.0 : second ? 2.0
                               : 1.0;
}
