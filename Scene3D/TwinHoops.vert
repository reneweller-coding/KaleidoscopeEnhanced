#version 330 core
/*****************************************************************************\
 *                              TwinHoops.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of TwinHoops.frag: the stream of ships between two ring lands (see there).
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Position of the vertex (xyz) and its texture u (w).
in vec4 attrB; ///< Normal (xyz; its length is the shade) and texture v (w).

uniform mat4  projM;            ///< Projection matrix.
uniform float eyeOff;           ///< Stereo eye offset (0 in mono).
uniform float sceneTime;        ///< Seconds since this activation (starts at 0).
uniform int   meshInstances;    ///< Number of instances the scene draws (the entry's instances).
uniform int   mesh2VertexCount; ///< First vertex of the sky shell (the second model's run ends here).
uniform mat3  meshOrient;       ///< Rotation of the model into its craft frame (nose +Z, up +Y).
uniform vec3  meshOrientCenter; ///< Centre of the model in its craft frame.
uniform vec3  meshOrientExtent; ///< Half-extents of the model in its craft frame.

uniform float viewP; ///< Which of the scene's camera places (see the file description of the .frag).
uniform float sizeP; ///< Size of the craft, 1 = as staged.

out vec2  vUV;     ///< Material texture coordinate.
out vec3  vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
out vec3  vPos;    ///< Position relative to the camera, along the world's axes.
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount;
    float t = sceneTime;
    vec3  n, q, w, eye = vec3( 0.0 ), look = vec3( 0.0, 0.0, 1.0 ), up = vec3( 0.0, 1.0, 0.0 );
    q = craft( meshOrient, meshOrientCenter, meshOrientExtent, n );
    vec3 h = dice( float( gl_InstanceID ) + 0.5 );
    // Two lanes, one each way, on a wide bow that comes from one land, passes us and goes on to the other.
    float way = gl_InstanceID % 2 == 0 ? 1.0 : -1.0, count = float( max( meshInstances, 1 ) );
    float u = fract( ( float( gl_InstanceID ) + 0.35 * h.x ) / count + 0.0065 * t ), a = way * ( u - 0.5 );
    vec3  c = vec3( 760.0 * a, 0.0, 92.0 + 1500.0 * a * a ), d = normalize( vec3( 760.0, 0.0, 3000.0 * a ) ) * way;
    c += vec3( 0.0, ( way > 0.0 ? 17.0 : -20.0 ) + 7.0 * ( h.y - 0.5 ) + 60.0 * a,
               26.0 * ( h.z - 0.5 ) + ( way > 0.0 ? 30.0 : 0.0 ) );
    if ( viewP > 1.5 )
        c = vec3( c.y * 1.5 + 6.0, c.x * 0.75, c.z + 20.0 );
    else if ( viewP > 0.5 )
        c.y += 0.30 * c.x;
    if ( viewP > 1.5 )
        d = normalize( vec3( 45.0 * way, 570.0 * way, d.z * 760.0 ) );
    else if ( viewP > 0.5 )
        d = normalize( d + vec3( 0.0, 0.30 * d.x, 0.0 ) );
    float grown_ = smoothstep( 0.0, 0.06, u ) * smoothstep( 1.0, 0.94, u ); // at the far ends they are points of light
    mat3  m = heading( d, abs( d.y ) > 0.9 ? vec3( 0.0, 0.0, -1.0 ) : up );
    w = m * q * 24.0 * sizeP * ( 0.75 + 0.6 * h.z ) * grown_ + c;
    n = m * n;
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
    vLamp = float( gl_InstanceID );
    vPart = sky ? 0.0 : 1.0;
}
