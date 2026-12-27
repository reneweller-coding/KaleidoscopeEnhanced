#version 330 core
/*****************************************************************************\
 *                              BrokenMoon.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of BrokenMoon.frag: the pieces round their heart, the works in a cleft, the camera (see there).
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Position of the vertex (xyz) and its texture u (w).
in vec4 attrB; ///< Normal (xyz; its length is the shade) and texture v (w).

uniform mat4  projM;             ///< Projection matrix.
uniform float eyeOff;            ///< Stereo eye offset (0 in mono).
uniform float sceneTime;         ///< Seconds since this activation (starts at 0).
uniform int   meshVertexCount;   ///< Vertices of the first model.
uniform int   mesh2VertexCount;  ///< First vertex of the sky shell (the second model's run ends here).
uniform mat3  meshOrient2;       ///< Rotation of the second model into its craft frame.
uniform vec3  meshOrientCenter2; ///< Centre of the second model in its craft frame.
uniform vec3  meshOrientExtent2; ///< Half-extents of the second model in its craft frame.

uniform float viewP; ///< Which of the scene's camera places (see the file description of the .frag).
uniform float sizeP; ///< Size of the craft, 1 = as staged.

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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool        sky = gl_VertexID >= mesh2VertexCount, second = gl_VertexID >= meshVertexCount;
    float       t = sceneTime, lamp = 0.0;
    const float R = 520.0; // the moon's radius, tens of metres
    vec3        n = attrB.xyz, q, w, eye, look, up = vec3( 0.0, 1.0, 0.0 );
    if ( second )
    {
        q = craft( meshOrient2, meshOrientCenter2, meshOrientExtent2, n );
        float a = 0.6 + 0.010 * t;
        w = turnAbout( q, up, a ) * 118.0 * sizeP + vec3( 0.0, 40.0, -300.0 );
        n = turnAbout( n, up, a );
    }
    else
    {
        // A piece's place in the whole is that of its number on a spiral over the sphere (claims.py, shard_dirs).
        float cell;
        q = piece( attrA.xyz, 3.0, cell ) * 1.26;
        float i = floor( cell + 0.5 ), y = 1.0 - ( 2.0 * i + 1.0 ) / 27.0, r = sqrt( 1.0 - y * y ), b = 2.39996323 * i;
        vec3  d = vec3( -r * cos( b ), y, r * sin( b ) ), g = dice( i + 3.5 ); // x is mirrored like the file
        vec3  from = q + 0.72 * d; // where the point was in the whole, its radius 1
        lamp = length( from );
        vec3  axis = normalize( g - 0.5 + 1e-3 );
        float a = ( 0.0035 + 0.0045 * g.y ) * t * ( g.x > 0.5 ? 1.0 : -1.0 ) + 0.10 * ( g.z - 0.5 );
        w = ( turnAbout( q, axis, a ) + d * ( 0.72 + 0.17 + 0.16 * g.x ) ) * R;
        n = turnAbout( n, axis, a );
        // The whole goes round, once in a quarter of an hour, and stands so that a cleft lies towards the works.
        float b2 = 0.55 + 0.0055 * t;
        w = turnAbout( w, up, b2 );
        n = turnAbout( n, up, b2 );
        q = from * 100.0;
    }
    if ( viewP > 1.5 ) // over the edge of a crust
    {
        eye = vec3( -420.0 + 0.8 * t, 330.0, -560.0 );
        look = normalize( vec3( 0.62, -0.50, 1.0 ) );
    }
    else if ( viewP > 0.5 ) // before the works, the heart behind it
    {
        // It goes round with the moon, so the cleft stays open before it.
        eye = turnAbout( vec3( -196.0, 128.0, -815.0 ), up, 0.0050 * t ) * ( 1.0 - 0.0011 * t );
        look = normalize( vec3( 30.0, 20.0, -160.0 ) - eye );
    }
    else
    {
        eye = vec3( -330.0 + 1.3 * t, 210.0, -1330.0 );
        look = normalize( vec3( 0.26 - 0.0010 * t, -0.17, 1.0 ) );
    }
    if ( sky )
    {
        w = eye + attrA.xyz;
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
