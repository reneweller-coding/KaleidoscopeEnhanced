#version 330 core
/*****************************************************************************\
 *                              ShiftChange.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of ShiftChange.frag: the wheel, the shuttles on their lanes, the camera (see there).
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

out vec2  vUV;     ///< Material texture coordinate.
out vec3  vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
out vec3  vPos;    ///< Position relative to the camera, along the world's axes.
out vec3  vLocal;  ///< Position in the model's own frame.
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount, second = gl_VertexID >= meshVertexCount;
    float t = sceneTime, lamp = 0.0;
    vec3  n = attrB.xyz, q, w, eye, look, up = vec3( 0.0, 1.0, 0.0 );
    if ( second )
    {
        float cell;
        q = piece( attrA.xyz, 2.0, cell );
        int who = gl_InstanceID * 8 + int( cell + 0.5 ), lane = who % 16;
        // Sixteen lanes, eight over the hub and eight under it; every second one leads home.  Eleven shuttles to a
        // lane, evenly spaced, all at the same speed.
        float       turn = 0.7853982 * float( lane / 2 ) + 0.20, side = lane % 2 == 0 ? 1.0 : -1.0,
                    high = ( lane / 2 ) % 2 == 0 ? 1.0 : -1.0;
        const float Way = 460.0;
        float u = fract( float( who / 16 ) / 11.0 + 0.37 * fract( float( lane ) * 0.618 ) + side * 2.6 * t / Way ),
              s = u * Way;
        vec3        out_ = vec3( cos( turn ), 0.0, sin( turn ) ), across = vec3( -out_.z, 0.0, out_.x );
        vec3        at = out_ * 0.0026 * s * s + across * ( side * 3.2 * smoothstep( 0.0, 60.0, s ) )
                         + vec3( 0.0, high * ( 36.0 + s ), 0.0 );
        vec3        way = normalize( out_ * 0.0052 * s + vec3( 0.0, high, 0.0 ) ) * side;
        mat3        h = heading( way, normalize( out_ + 0.3 * across ) );
        float seen = smoothstep( 0.0, 0.03, u ) * smoothstep( 1.0, 0.95, u ); // in the hub's door, and far out in the
                                                                              // dark
        w = h * q * 9.0 * 1.35 * seen + at;
        n = h * n;
        lamp = float( lane );
    }
    else
    {
        q = craft( meshOrient, meshOrientCenter, meshOrientExtent, n );
        w = turnAbout( q, up, 0.028 * t ) * 150.0 * ( gl_InstanceID == 0 ? 1.0 : 0.0 );
        n = turnAbout( n, up, 0.028 * t );
    }
    if ( viewP > 1.5 )
    {
        eye = vec3( -128.0 + 0.30 * t, 245.0, -150.0 );
        look = normalize( vec3( 0.50, -1.0, 0.72 ) );
    }
    else if ( viewP > 0.5 ) // beside a lane, down its bend towards the hub
    {
        eye = vec3( 92.0 - 0.12 * t, 196.0 - 0.50 * t, -10.0 );
        look = normalize( vec3( -0.62, -1.0, 0.16 ) );
    }
    else
    {
        eye = vec3( -150.0 + 0.40 * t, 62.0, -188.0 );
        look = normalize( vec3( 0.58, -0.06, 1.0 ) );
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
    vLamp = lamp;
    vPart = sky ? 0.0 : second ? 2.0
                               : 1.0;
}
