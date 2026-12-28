#version 330 core
/*****************************************************************************\
 *                              MeshingWheels.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of MeshingWheels.frag: four wheels that roll on each other, the arms that hold them, the camera (see
 * there).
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
out vec3  vLocal;  ///< Position in the model's own frame.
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

const vec3 Hub[8] = vec3[8]( vec3( 0.000, 0.000, 0.0 ), vec3( 132.464, 58.977, 0.0 ), vec3( 120.634, 143.150, 0.0 ),
                             vec3( -119.538, 36.546, 0.0 ), vec3( 66.232, 29.488, 0.0 ), vec3( 126.549, 101.063, 0.0 ),
                             vec3( -59.769, 18.273, 0.0 ), vec3( 0.000, 0.000, 0.0 ) ); ///< Where the kit's pieces
                                                                                        ///< belong: four axles, three
                                                                                        ///< arms, one empty.
const vec2 Turn[8] = vec2[8]( vec2( 1.00000, 0.00000 ), vec2( -1.63636, 4.38871 ), vec2( 3.00000, 0.20362 ),
                              vec2( -2.57143, 0.95993 ), vec2( 0.00000, 0.41888 ), vec2( 0.00000, 1.71042 ),
                              vec2( 0.00000, 2.84489 ), vec2( 0.00000, 0.00000 ) ); ///< How fast each turns against the
                                                                                    ///< big wheel, and where it begins,
                                                                                    ///< so that its teeth mesh.

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount, second = gl_VertexID >= meshVertexCount;
    float t = sceneTime;
    vec3  n = attrB.xyz, q = attrA.xyz, w = q, eye, look, up = vec3( 0.0, 1.0, 0.0 );
    float cell;
    q = piece( attrA.xyz, 2.0, cell );
    int  kind = int( floor( cell + 0.5 ) );
    vec3 z = vec3( 0.0, 0.0, 1.0 ), o = Hub[kind];
    w = q * 214.0;
    if ( kind < 4 )
    {
        w = turnAbout( w, z, Turn[kind].x * 0.0135 * t + Turn[kind].y );
        n = turnAbout( n, z, Turn[kind].x * 0.0135 * t + Turn[kind].y );
    }
    else if ( kind < 7 )
    {
        w = turnAbout( w, z, Turn[kind].y );
        n = turnAbout( n, z, Turn[kind].y );
    }
    else
        w = vec3( 0.0, -1e5, 0.0 );
    w += o;
    if ( viewP > 1.5 )
    {
        eye = vec3( 128.0 - 0.14 * t, -26.0, -300.0 );
        look = normalize( vec3( -0.28, 0.14, 1.0 ) );
        up = vec3( 0.24, 1.0, 0.0 );
    }
    else if ( viewP > 0.5 )
    {
        eye = vec3( 22.0, 132.0, -34.0 + 0.04 * t );
        look = normalize( vec3( 0.62, -0.92, 0.34 ) );
        up = vec3( 0.3, 0.4, -1.0 );
    }
    else
    {
        eye = vec3( 122.0, -34.0 + 0.06 * t, -104.0 );
        look = normalize( vec3( -0.42, 0.52, 1.0 ) );
        up = vec3( 0.34, 1.0, 0.0 );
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
