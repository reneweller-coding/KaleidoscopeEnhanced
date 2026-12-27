#version 330 core
/*****************************************************************************\
 *                              ModuleSwarm.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of ModuleSwarm.frag: some seven hundred modules on one closed stream before a hull (see there).
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Position of the vertex (xyz) and its texture u (w).
in vec4 attrB; ///< Normal (xyz; its length is the shade) and texture v (w).

uniform mat4  projM;                 ///< Projection matrix.
uniform float eyeOff;                ///< Stereo eye offset (0 in mono).
uniform float sceneTime;             ///< Seconds since this activation (starts at 0).
uniform float audioSpectrumSlow[32]; ///< The spectrum over half a second.
uniform int   meshVertexCount;       ///< Vertices of the first model.
uniform int   meshInstances;         ///< Number of instances the scene draws (the entry's instances).
uniform int   mesh2VertexCount;      ///< First vertex of the sky shell (the second model's run ends here).
uniform mat3  meshOrient2;           ///< Rotation of the second model into its craft frame.
uniform vec3  meshOrientCenter2;     ///< Centre of the second model in its craft frame.
uniform vec3  meshOrientExtent2;     ///< Half-extents of the second model in its craft frame.

uniform float viewP; ///< Which of the scene's camera places (see the file description of the .frag).

out vec2  vUV;     ///< Material texture coordinate.
out vec3  vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
out vec3  vPos;    ///< Position relative to the camera, along the world's axes.
out vec3  vLocal;  ///< Position in the model's own frame.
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

/**  The middle of the stream.
 *
 * @param s  Where along it, radians. (in)
 *
 * @return
 *   The place.
 **/
vec3 stream( float s )
{
    return vec3( 150.0 * sin( s ) + 46.0 * sin( 2.0 * s + 0.7 ), 44.0 * sin( 2.0 * s ) + 20.0 * cos( 3.0 * s + 0.3 ),
                 88.0 * cos( s ) + 30.0 * sin( 3.0 * s ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount, second = gl_VertexID >= meshVertexCount;
    float t = sceneTime, cell, lamp = 0.0;
    vec3  n, q, w, eye, look, up = vec3( 0.0, 1.0, 0.0 );
    if ( second )
    {
        q = craft( meshOrient2, meshOrientCenter2, meshOrientExtent2, n );
        mat3 h = heading( normalize( vec3( 1.0, 0.0, viewP > 1.5 ? 0.9 : 0.28 ) ), up );
        w = h * q * 1200.0 + vec3( -90.0 + 1.5 * t, -40.0, 760.0 );
        n = h * n;
        if ( gl_InstanceID > 0 )
            w = vec3( 0.0, 1e5, 0.0 );
    }
    else
    {
        n = attrB.xyz;
        q = piece( attrA.xyz, 3.0, cell ) * 3.4;
        int  who = gl_InstanceID * 27 + int( cell + 0.5 );
        vec3 h = dice( float( who ) + 0.5 ), g = dice( float( who ) + 900.5 );
        // Each keeps its place in the flock; the flock is thick or thin with the music, part by part of the stream.
        float s = 6.2831853 * h.x + 0.060 * t, at = 11.0 * ( 0.5 - 0.5 * cos( s ) );
        int   b = int( at );
        float e = mix( audioSpectrumSlow[b * 2], audioSpectrumSlow[b * 2 + 2], fract( at ) );
        float r = ( 5.0 + 24.0 * sqrt( h.y ) ) * ( 0.62 + 0.9 * clamp( e, 0.0, 1.0 ) ),
              a = 6.2831853 * h.z + 2.0 * s + 0.16 * t;
        vec3  c = stream( s ), d = normalize( stream( s + 0.02 ) - c ),
              x = normalize( cross( vec3( 0.0, 1.0, 0.0 ), d ) ), y = cross( d, x );
        // They lean into the curve as birds do.
        vec3 turn_ = normalize( stream( s + 0.05 ) - c ) - d;
        mat3 m = heading( d, normalize( vec3( 0.0, 1.0, 0.0 ) + 9.0 * turn_ ) );
        w = m * q * ( 0.75 + 0.5 * g.x ) + c + r * ( cos( a ) * x + sin( a ) * y );
        n = m * n;
        lamp = float( who );
    }
    if ( viewP > 1.5 ) // in the midst of the flock
    {
        eye = vec3( 0.35 * t - 12.0, 6.0, -36.0 );
        look = normalize( vec3( 0.22, 0.06, 1.0 ) );
    }
    else if ( viewP > 0.5 ) // from below
    {
        eye = vec3( -60.0 + 0.5 * t, -88.0, -190.0 );
        look = normalize( vec3( 0.16, 0.42, 1.0 ) );
    }
    else
    {
        eye = vec3( 34.0 - 0.6 * t, 30.0, -285.0 );
        look = normalize( vec3( -0.06, -0.08, 1.0 ) );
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
    vLamp = lamp;
    vPart = sky ? 0.0 : second ? 2.0
                               : 1.0;
}
