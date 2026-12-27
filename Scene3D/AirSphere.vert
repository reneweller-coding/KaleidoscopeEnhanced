#version 330 core
/*****************************************************************************\
 *                              AirSphere.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of AirSphere.frag: a herd of living giants goes its way through endless air (see there).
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
uniform mat3  meshOrient;       ///< Rotation of the model into its craft frame (nose +Z, up +Y).
uniform vec3  meshOrientCenter; ///< Centre of the model in its craft frame.
uniform vec3  meshOrientExtent; ///< Half-extents of the model in its craft frame.

uniform float viewP; ///< Which of the scene's camera places (see the file description of the .frag).
uniform float sizeP; ///< Size of the craft, 1 = as staged.

out vec2      vUV;     ///< Material texture coordinate.
out vec3      vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
out vec3      vPos;    ///< Position relative to the camera, along the world's axes.
out vec3      vLocal;  ///< Position in the model's own frame.
out float     vPart;   ///< 0 the sky, 1 the first model, 2 the second.
flat out vec3 vGo;     ///< How far the camera has come.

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

/**  Takes a vertex of a model into its craft's own frame: one unit long, nose +Z, top +Y, its middle at the origin.
 *
 * @param o  Rotation of the file into that frame. (in)
 * @param c  Centre of the box there. (in)
 * @param e  Half its size. (in)
 * @param n  The normal, turned with it; its length stays the shade. (out)
 *
 * @return
 *   The place.
 **/
vec3 craft( mat3 o, vec3 c, vec3 e, out vec3 n )
{
    n = o * attrB.xyz;
    return ( o * attrA.xyz - c ) * ( 0.5 / max( max( e.x, e.y ), e.z ) );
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

/**  Lets one of the living giants beat its fins and sway, slowly.
 *
 * @param q  The vertex in its own frame: one unit long, nose +Z, the fins along X. (in)
 * @param a  Where it is in its beat, radians. (in)
 *
 * @return
 *   The place.
 **/
vec3 beat( vec3 q, float a )
{
    float f = max( abs( q.x ) - 0.095, 0.0 ); // how far out on a fin
    q.y += f * ( 0.42 * sin( a - 7.0 * f + 2.2 * q.z ) - 0.06 );
    q.z -= f * 0.16 * cos( a - 7.0 * f + 2.2 * q.z );
    q.y += 0.010 * sin( 0.5 * a + 4.5 * q.z ) + 0.075 * max( -q.z - 0.30, 0.0 ) * sin( a - 5.0 * q.z );
    return q;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    const vec3 Place[7] = vec3[7]( vec3( -150.0, -34.0, 330.0 ), vec3( 210.0, 74.0, 560.0 ),
                                   vec3( -30.0, -150.0, 760.0 ), vec3( -520.0, 120.0, 1000.0 ),
                                   vec3( 560.0, -90.0, 1250.0 ), vec3( 120.0, 260.0, 1700.0 ),
                                   vec3( -640.0, -210.0, 2300.0 ) );
    bool       sky = gl_VertexID >= mesh2VertexCount, second = gl_VertexID >= meshVertexCount;
    float      t = sceneTime, cell;
    vec3       n, q, w, eye = vec3( 0.0 ), look, up = vec3( 0.0, 1.0, 0.0 );
    int        i = min( gl_InstanceID, 6 );
    // The herd goes to the right and a little away; the camera goes with it, slower.
    vec3 d = normalize( viewP > 1.5 ? vec3( 0.30, 0.0, -1.0 ) : viewP > 0.5 ? vec3( -0.55, 0.04, 1.0 )
                                                                            : vec3( 1.0, 0.02, 0.24 ) );
    mat3 h = heading( d, up );
    if ( second ) // people out for a ride
    {
        n = attrB.xyz;
        q = piece( attrA.xyz, 3.0, cell ) * 3.4;
        int   who = gl_InstanceID * 27 + int( cell + 0.5 );
        vec3  a = dice( float( who ) + 0.5 ), b = dice( float( who ) + 400.5 );
        float u = fract( a.x + 0.010 * ( 0.7 + 0.6 * a.y ) * t );
        vec3 c = Place[i]
                 + h
                       * ( vec3( 60.0 + 130.0 * b.x, 26.0 + 70.0 * b.y, 0.0 ) * vec3( b.z > 0.5 ? 1.0 : -1.0, 1.0, 1.0 )
                           + vec3( 0.0, 0.0, ( u - 0.5 ) * 620.0 ) );
        w = h * q * 0.9 * smoothstep( 0.0, 0.05, u ) * smoothstep( 1.0, 0.95, u ) + c + d * 1.6 * t;
        n = h * n;
    }
    else
    {
        q = beat( craft( meshOrient, meshOrientCenter, meshOrientExtent, n ), 0.30 * t + 1.7 * float( i ) );
        w = h * q * 250.0 * sizeP * ( 0.85 + 0.12 * float( i % 4 ) ) + Place[i]
            + d * ( 1.6 + 0.12 * float( i % 3 ) ) * t;
        n = h * n;
    }
    if ( viewP > 1.5 ) // they come towards us
        look = normalize( vec3( -0.04, -0.02, 1.0 ) );
    else if ( viewP > 0.5 ) // behind them, a little under
        look = normalize( vec3( -0.10, 0.10, 1.0 ) );
    else
        look = normalize( vec3( 0.02, -0.02, 1.0 ) );
    vec3 go = d * 0.7 * t;
    w -= go;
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
    vGo = go;
}
