#version 330 core
/*****************************************************************************\
 *                              DeepWell.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of DeepWell.frag: length under length of the shaft, the lifts on their six rails.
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

out vec2  vUV;     ///< Material texture coordinate.
out vec3  vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
out vec3  vPos;    ///< Position relative to the camera, along the world's axes.
out vec3  vWorld;  ///< Position in the scene, tens of metres.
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

/**  Turns a vector about an axis.
 *
 * @param v  The vector. (in)
 * @param k  The axis (unit). (in)
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The turned vector.
 **/
vec3 turnAbout( vec3 v, vec3 k, float a )
{
    float c = cos( a ), s = sin( a );
    return v * c + cross( k, v ) * s + k * dot( k, v ) * ( 1.0 - c );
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

const float Long = 48.0; ///< Length of the piece of shaft (Tools/shipyard/nights.py, SHAFT), tens of metres.

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount, second = gl_VertexID >= meshVertexCount;
    float t = sceneTime, i = float( gl_InstanceID ), cell;
    vec3  n = attrB.xyz, q, w, eye, look, up = vec3( 0.0, 0.0, 1.0 );
    if ( second )
    {
        // Every rail carries eight pieces, all the same way, so none ever meets another.
        q = piece( attrA.xyz, 2.0, cell ) * 9.0;
        cell = floor( cell + 0.5 );
        float rail = mod( i, 6.0 ), a = -1.0471976 * rail - 0.3490659, way = mod( rail, 2.0 ) < 0.5 ? 1.0 : -1.0;
        float y = mod( 48.0 * mod( cell * 3.0 + rail, 8.0 ) + 11.0 * rail + way * ( 2.6 + 0.35 * rail ) * t, 384.0 )
                  - 96.0;
        q = turnAbout( q, vec3( 0.0, 1.0, 0.0 ), a );
        n = turnAbout( n, vec3( 0.0, 1.0, 0.0 ), a );
        w = q + vec3( 17.0 * sin( a ), y, 17.0 * cos( a ) );
        if ( gl_InstanceID > 5 )
            w = vec3( 0.0, -1e5, 0.0 );
    }
    else
    {
        q = attrA.xyz;
        w = q * 130.0 + vec3( 0.0, Long * ( i - 2.0 ), 0.0 );
    }
    if ( viewP > 1.5 ) // up, to where the stars are
    {
        eye = vec3( -8.0, 6.0 + 1.5 * t, -5.0 );
        look = normalize( vec3( 0.30, 1.0, 0.18 ) );
    }
    else if ( viewP > 0.5 ) // by a ledge, across
    {
        eye = vec3( 9.5, 92.0 - 1.1 * t, -13.0 );
        look = normalize( vec3( -0.74, -0.34, 1.0 ) );
        up = vec3( 0.0, 1.0, 0.0 );
    }
    else // down
    {
        eye = vec3( 8.0, 236.0 - 1.7 * t, -6.0 );
        look = normalize( vec3( -0.30, -1.0, 0.24 ) );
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
    vPart = sky ? 0.0 : second ? 2.0
                               : 1.0;
}
