#version 330 core
/*****************************************************************************\
 *                              ElbowRoomStreet.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of ElbowRoomStreet.frag: the street, piece after piece, its traffic, the camera flying along it (see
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

/**  Three pseudo-random numbers 0..1 from one.
 *
 * @param n  The number. (in)
 *
 * @return
 *   The three.
 **/
vec3 dice( float n )
{
    vec3 p = fract( vec3( n ) * vec3( 0.1031, 0.1030, 0.0973 ) );
    p += dot( p, p.yzx + 33.33 );
    return fract( ( p.xxy + p.yzz ) * p.zyx );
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

/**  How the street bends: its middle at a place along it.
 *
 * @param z  How far along, tens of metres. (in)
 *
 * @return
 *   How far it lies to the side and up; z is 0.
 **/
vec3 street( float z )
{
    return vec3( 11.0 * sin( z / 83.0 ) + 4.0 * sin( z / 37.0 + 1.0 ), 7.0 * sin( z / 97.0 + 2.0 ), 0.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount, second = gl_VertexID >= meshVertexCount;
    float t = sceneTime;
    vec3  n = attrB.xyz, q = attrA.xyz, w = q, eye, look, up = vec3( 0.0, 1.0, 0.0 );
    float at = 1.05 * t + 20.0; // how far we are
    float speed = 1.0;
    if ( second )
    {
        float cell;
        q = piece( attrA.xyz, 2.0, cell ) * 5.0;
        float who = float( gl_InstanceID ) * 8.0 + floor( cell + 0.5 );
        vec3  d = dice( who + 0.5 );
        float way = d.x < 0.5 ? 1.0 : -1.0, go = way > 0.0 ? 2.0 + 0.8 * d.y : -1.2 - 0.8 * d.y;
        float z = mod( 420.0 * d.z + ( go - 1.05 ) * t, 420.0 ) - 20.0; // from where we are
        vec3  o = vec3( ( way > 0.0 ? 2.6 : -4.6 ) + 2.6 * ( d.y - 0.5 ), -13.0 + 30.0 * d.x * d.y + 12.0 * d.z,
                        z + at );
        o += street( o.z );
        mat3 h = heading( normalize( vec3( ( street( o.z + 1.0 ) - street( o.z - 1.0 ) ).xy * 0.5, 1.0 ) * way ), up );
        w = o + h * q * smoothstep( 0.0, 14.0, z + 20.0 ) * smoothstep( 400.0, 380.0, z );
        n = h * n;
    }
    else
    {
        // Five pieces, each time the one behind us goes to the front; every other one is turned round.
        float k = floor( at / 96.0 ) + float( gl_InstanceID ), turned = mod( k, 2.0 ) < 0.5 ? 1.0 : -1.0;
        w = q = q * 100.0;
        w.xz *= turned;
        n.xz *= turned;
        w.z += 96.0 * ( k + 0.5 );
        w += street( w.z );
        if ( gl_InstanceID > 4 )
            w = vec3( 0.0, -1e5, 0.0 );
    }
    eye = vec3( viewP > 1.5 ? -2.6 : viewP > 0.5 ? 1.8
                                                 : 0.4,
                viewP > 1.5 ? 19.0 : viewP > 0.5 ? -15.0
                                                 : 1.5,
                at );
    eye += street( at );
    vec3 ahead = ( street( at + 30.0 ) - street( at ) ) / 30.0;
    look = normalize( vec3( ahead.xy, 1.0 )
                      + ( viewP > 1.5   ? vec3( 0.14, -0.34, 0.0 )
                          : viewP > 0.5 ? vec3( -0.12, 0.36, 0.0 )
                                        : vec3( 0.10, 0.02, 0.0 ) ) );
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
    vPart = sky ? 0.0 : second ? 2.0
                               : 1.0;
}
