#version 330 core
/*****************************************************************************\
 *                              HullWalkers.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of HullWalkers.frag: the hull from close by, and the shift that works on it.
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

const float Skin_ = 140.0; ///< Radius of the drum they walk on, metres (Tools/shipyard/nights.py, HULL).
const int   Shift = 24;    ///< How many people are out.

/**  Where one of them is.
 *
 * @param i   Which one. (in)
 * @param up  Away from the hull there (unit). (out)
 * @param go  Which way along the ship they go, +1 or -1. (out)
 * @param h   How high over the hull; some hang on their lines. (out)
 *
 * @return
 *   The place of their belt, metres.
 **/
vec3 walker( int i, out vec3 up, out float go, out float h )
{
    float a = fract( float( i ) * 0.6180 + 0.17 ), b = fract( float( i ) * 0.7549 + 0.61 ),
          c = fract( float( i ) * 0.5698 + 0.33 ), u;
    int   k = i % 4;
    go = b > 0.5 ? 1.0 : -1.0;
    h = 0.98;
    if ( k == 0 ) // along the open patch
        u = c > 0.5 ? -0.014 - 0.03 * a : 0.31 + 0.04 * a;
    else if ( k == 1 ) // on the name, with paint
        u = -0.39 + 0.29 * a;
    else if ( k == 2 ) // along the rails
        u = a > 0.5 ? -0.475 : 0.415;
    else // on their lines, over the patch and beside it
    {
        u = -0.10 + 0.42 * a;
        h = 3.5 + 7.0 * c + 0.35 * sin( 0.16 * sceneTime + 9.0 * a );
    }
    float z = mod( 160.0 * b + go * ( k == 3 ? 0.10 : 0.26 ) * sceneTime + 7.0 * float( i ), 160.0 ) - 92.0;
    up = vec3( -sin( u ), cos( u ), 0.0 ); // the file is mirrored in x
    return vec3( 0.0, -Skin_, z ) + up * ( Skin_ + h );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount, second = gl_VertexID >= meshVertexCount;
    float t = sceneTime, cell, go, h;
    vec3  n = attrB.xyz, q = attrA.xyz, w, eye, look, up = vec3( 0.0, 1.0, 0.0 ), out_;
    if ( second )
    {
        q = piece( attrA.xyz, 2.0, cell ) * 3.0;
        int  who = gl_InstanceID * 8 + int( cell + 0.5 );
        vec3 at = walker( who, out_, go, h ), a = dice( float( who ) + 0.5 );
        // They sway a little with every step; who hangs on a line turns slowly.
        float yaw = ( go > 0.0 ? 0.0 : 3.14159265 ) + 0.5 * ( a.x - 0.5 )
                    + ( h > 2.0 ? 0.6 * sin( 0.10 * t + 6.0 * a.y ) : 0.05 * sin( 1.3 * t + 6.0 * a.y ) );
        float tip = h > 2.0 ? 0.5 * ( a.z - 0.5 ) + 0.2 * sin( 0.13 * t + 6.0 * a.x ) : 0.10;
        q = turnAbout( turnAbout( q, vec3( 1.0, 0.0, 0.0 ), tip ), up, yaw );
        n = turnAbout( turnAbout( n, vec3( 1.0, 0.0, 0.0 ), tip ), up, yaw );
        mat3 f = heading( vec3( 0.0, 0.0, 1.0 ), out_ );
        w = at + f * q;
        n = f * n;
    }
    else
        w = q * 260.0 * ( gl_InstanceID == 0 ? 1.0 : 0.0 ); // one piece of hull
    if ( viewP > 1.5 )                                      // up on a mast, across the ship
    {
        eye = vec3( 34.0, 17.0, -52.0 + 0.55 * t );
        look = normalize( vec3( -1.0, -0.36, 0.62 ) );
    }
    else if ( viewP > 0.5 ) // among them, by the open patch
    {
        eye = vec3( 11.0, 3.6, -74.0 + 0.55 * t );
        look = normalize( vec3( -0.40, -0.09, 1.0 ) );
    }
    else // along the ship
    {
        eye = vec3( 20.0, 21.0, -112.0 + 0.75 * t );
        look = normalize( vec3( -0.14, -0.30, 1.0 ) );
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
