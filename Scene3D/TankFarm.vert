#version 330 core
/*****************************************************************************\
 *                              TankFarm.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of TankFarm.frag: the camera's path, the rows of blocks and the tanker (see there).
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Position of the vertex (xyz) and its texture u (w).
in vec4 attrB; ///< Normal (xyz; its length is the shade) and texture v (w).

uniform mat4  projM;             ///< Projection matrix.
uniform float eyeOff;            ///< Stereo eye offset (0 in mono).
uniform float sceneTime;         ///< Seconds since this activation (starts at 0).
uniform int   meshVertexCount;   ///< Vertices of the first model.
uniform int   meshInstances;     ///< Number of instances the scene draws (the entry's instances).
uniform int   mesh2VertexCount;  ///< First vertex of the sky shell (the second model's run ends here).
uniform mat3  meshOrient;        ///< Rotation of the model into its craft frame (nose +Z, up +Y).
uniform vec3  meshOrientCenter;  ///< Centre of the model in its craft frame.
uniform vec3  meshOrientExtent;  ///< Half-extents of the model in its craft frame.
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
    bool  sky = gl_VertexID >= mesh2VertexCount, second = gl_VertexID >= meshVertexCount;
    float t = sceneTime, lamp = 0.0;
    ivec3 many = viewP > 1.5 ? ivec3( 4, 2, 5 ) : viewP > 0.5 ? ivec3( 5, 1, 8 )
                                                              : ivec3( 4, 2, 5 );
    int   i = gl_InstanceID;
    ivec3 c = ivec3( i % many.x, ( i / many.x ) % many.y, i / ( many.x * many.y ) );
    vec3  n, q, w, up = vec3( 0.0, 1.0, 0.0 ), Step = vec3( 40.0, 38.0, 50.0 ), ship;
    vec3  eye = vec3( 0.8, 6.0, 1.15 * t ), look = normalize( vec3( -0.16, 0.05, 1.0 ) );
    if ( viewP > 1.5 ) // under its edge, up past the blocks
    {
        eye = vec3( -104.0, -34.0, 1.0 * t );
        look = normalize( vec3( 0.42, 0.24, 1.0 ) );
        ship = vec3( -78.0, 24.0, 190.0 + 2.6 * t );
    }
    else if ( viewP > 0.5 ) // over the rows
    {
        eye = vec3( -26.0 + 0.10 * t, 62.0, 1.35 * t );
        look = normalize( vec3( 0.14, -0.40, 1.0 ) );
        ship = vec3( 20.0, 42.0, 120.0 + 2.3 * t );
    }
    else
        ship = vec3( 16.0, 92.0, 190.0 + 2.1 * t );
    if ( second )
    {
        q = craft( meshOrient2, meshOrientCenter2, meshOrientExtent2, n );
        w = q * 46.0 * sizeP * ( i == 0 ? 1.0 : 0.0 ) + ship;
    }
    else
    {
        q = craft( meshOrient, meshOrientCenter, meshOrientExtent, n );
        // The rows go on for ever: a block that lies behind the camera comes again at the far end, out of the haze.
        float deep = Step.z * float( many.z ), z = ( float( c.z ) + 0.5 ) * Step.z;
        z += deep * ceil( ( eye.z - 0.8 * Step.z - z ) / deep );
        vec3 h = dice( float( c.x ) * 7.0 + float( c.y ) * 41.0 + mod( floor( z / Step.z ), 64.0 ) * 113.0 + 5.3 );
        if ( h.x > 0.5 ) // half the blocks stand the other way round
        {
            q.xz = -q.xz;
            n.xz = -n.xz;
        }
        w = q * 42.5 + vec3( ( float( c.x ) - 0.5 * float( many.x - 1 ) ) * Step.x, float( c.y ) * Step.y, z );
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
