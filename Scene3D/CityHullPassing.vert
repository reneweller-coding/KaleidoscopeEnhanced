#version 330 core
/*****************************************************************************\
 *                              CityHullPassing.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of CityHullPassing.frag: a hull twelve kilometres long goes by, modules swarm about her (see there).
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

out vec2      vUV;     ///< Material texture coordinate.
out vec3      vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
out vec3      vPos;    ///< Position relative to the camera, along the world's axes.
out vec3      vLocal;  ///< Position in the model's own frame.
out float     vPart;   ///< 0 the sky, 1 the first model, 2 the second.
flat out vec3 vEye;    ///< The camera's place, the hull's middle the origin.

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

const float Length = 1200.0; ///< The hull's, tens of metres.

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount, second = gl_VertexID >= meshVertexCount;
    float t = sceneTime, cell, wide = 0.5 * Length * meshOrientExtent.x / max( meshOrientExtent.x, meshOrientExtent.z );
    vec3  n, q, w, eye, look, up = vec3( 0.0, 1.0, 0.0 );
    if ( second )
    {
        n = attrB.xyz;
        q = piece( attrA.xyz, 3.0, cell ) * 3.4;
        int   who = gl_InstanceID * 27 + int( cell + 0.5 );
        vec3  h = dice( float( who ) + 0.5 ), g = dice( float( who ) + 700.5 );
        float way = h.z > 0.45 ? 1.0 : -1.0, z = mod( 1300.0 * h.x + ( 6.0 + 5.0 * h.y ) * t, 1300.0 ) - 650.0;
        if ( way < 0.0 )
        {
            q.xz = -q.xz;
            n.xz = -n.xz;
        }
        float out_ = 14.0 + 70.0 * g.x * g.x;
        w = q * 1.6
            + vec3( wide * ( 1.0 - pow( abs( z ) / 640.0, 4.0 ) ) + out_,
                    mix( -46.0, 58.0, g.y ) + 3.0 * sin( 0.25 * t + 6.28 * g.z ), way * z );
    }
    else
    {
        q = craft( meshOrient, meshOrientCenter, meshOrientExtent, n );
        w = q * Length;
        if ( gl_InstanceID > 0 )
            w = vec3( 0.0, 1e5, 0.0 );
    }
    if ( viewP > 1.5 ) // from below, along her keel
    {
        eye = vec3( wide + 120.0, -128.0, -520.0 + 5.2 * t );
        look = normalize( vec3( -0.66, 0.40, 1.0 ) );
    }
    else if ( viewP > 0.5 ) // the whole of her, from ahead
    {
        eye = vec3( wide + 265.0 - 1.2 * t, 128.0, 600.0 );
        look = normalize( vec3( -0.80, -0.22, -1.0 ) );
    }
    else // close along her flank
    {
        eye = vec3( wide + 74.0, 34.0, -430.0 + 6.4 * t );
        look = normalize( vec3( -0.60, -0.10, 1.0 ) );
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
    vPart = sky ? 0.0 : second ? 2.0
                               : 1.0;
    vEye = eye;
}
