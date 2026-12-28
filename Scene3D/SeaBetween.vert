#version 330 core
/*****************************************************************************\
 *                              SeaBetween.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of SeaBetween.frag: the two hulls with their sea, the sailing ships on it, the camera (see there).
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
uniform mat3  meshOrient2;       ///< Rotation of the second model into its craft frame.
uniform vec3  meshOrientCenter2; ///< Centre of the second model in its craft frame.
uniform vec3  meshOrientExtent2; ///< Half-extents of the second model in its craft frame.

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

const float Afloat = 0.1229; ///< Height of a ship's middle over her waterline, ship lengths (see HundredMasts.vert).

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount, second = gl_VertexID >= meshVertexCount;
    float t = sceneTime;
    vec3  n = attrB.xyz, q = attrA.xyz, w = q, eye, look, up = vec3( 0.0, 1.0, 0.0 );
    float who = float( gl_InstanceID );
    if ( second )
    {
        vec3  d = dice( who + 1.5 );
        float len = 52.0 + 26.0 * d.x, side = mod( who, 2.0 ) < 0.5 ? 1.0 : -1.0;
        vec3  o = vec3( side * ( 52.0 + 88.0 * d.y ), 0.0, -480.0 + 960.0 * fract( d.z + 0.37 * who ) )
                  + vec3( 0.0, 0.0, side * 0.75 * t );
        float roll = 0.030 * sin( 0.45 * t + 6.0 * d.x ) + 0.05 * side, nod = 0.012 * sin( 0.60 * t + 5.0 * d.y );
        mat3  h = heading( normalize( vec3( 0.10 * ( d.x - 0.5 ), 0.0, side ) ), up );
        q = craft( meshOrient2, meshOrientCenter2, meshOrientExtent2, n );
        q.y += Afloat;
        q.xy += roll * vec2( -q.y, q.x );
        q.yz += nod * vec2( -q.z, q.y );
        q.y = max( q.y, 0.0 ); // what is under water lies flat under the hull
        w = o + h * q * len;
        n = h * n;
    }
    else
    {
        w = q = q * 1420.0;
        if ( gl_InstanceID > 0 )
            w = vec3( 0.0, -1e5, 0.0 );
    }
    if ( viewP > 1.5 )
    {
        eye = vec3( -330.0 + 0.4 * t, 420.0, -860.0 );
        look = normalize( vec3( 0.36, -0.46, 1.0 ) );
        up = vec3( 0.05, 1.0, 0.0 );
    }
    else if ( viewP > 0.5 )
    {
        eye = vec3( 40.0, 13.0, -560.0 + 1.1 * t );
        look = normalize( vec3( -0.12, 0.10, 1.0 ) );
    }
    else
    {
        eye = vec3( -120.0 + 0.3 * t, 40.0, -1010.0 );
        look = normalize( vec3( 0.14, -0.05, 1.0 ) );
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
}
