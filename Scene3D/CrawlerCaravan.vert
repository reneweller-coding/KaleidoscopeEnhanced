#version 330 core
/*****************************************************************************\
 *                            CrawlerCaravan.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of CrawlerCaravan.frag: the camera's path and where the craft stand (see there).
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Position of the vertex (xyz) and its texture u (w).
in vec4 attrB; ///< Normal (xyz; its length is the shade) and texture v (w).

uniform mat4  projM;            ///< Projection matrix.
uniform float eyeOff;           ///< Stereo eye offset (0 in mono).
uniform float time;             ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float sceneTime;        ///< Seconds since this activation (starts at 0).
uniform float sceneProgress;    ///< Progress through this scene's solo time, 0..1.
uniform int   meshInstances;    ///< Number of instances the scene draws (the entry's instances).
uniform int   mesh2VertexCount; ///< First vertex of the sky shell (the second model's run ends here).

uniform float viewP; ///< Which of the scene's camera places (see the file description of the .frag).

out vec2  vUV;     ///< Material texture coordinate.
out vec3  vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
out vec3  vPos;    ///< Position relative to the camera, along the world's axes.
out vec3  vLocal;  ///< Position in the model's own frame.
out float vPart;   ///< 0 the sky, 1 the first model, 2 the second.
out vec3  vEye;    ///< The camera's place in the world.
out float vKey;    ///< Which crawler this is.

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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount;
    float t = sceneTime, p = sceneProgress - 0.5, id = float( gl_InstanceID ), gone = 3.2 * t;
    vec3  h = dice( id + 5.5 ), n = attrB.xyz, local = attrA.xyz * 190.0, eye, look, up = vec3( 0.0, 1.0, 0.0 );
    float rock = 0.006 * sin( 0.7 * time + 6.28 * h.x ), nod = 0.004 * sin( 0.53 * time + 6.28 * h.y ); // it is heavy:
                                                                                                        // it hardly
                                                                                                        // rocks
    vec3 w = turnAbout( turnAbout( attrA.xyz * 95.0, vec3( 0.0, 0.0, 1.0 ), rock ), vec3( 1.0, 0.0, 0.0 ), nod );
    w += vec3( 5.0 * ( h.z - 0.5 ) + 2.0 * sin( 0.05 * time + 6.28 * h.x ), 0.0,
               -135.0 * ( id - floor( 0.2 * float( meshInstances ) ) ) + 6.0 * ( h.y - 0.5 ) );
    if ( viewP > 1.5 ) // from the side and above
    {
        eye = vec3( -128.0 + 20.0 * p, 38.0 + 14.0 * p, 92.0 - 150.0 * p );
        look = normalize( vec3( 10.0, 8.0, -70.0 - 40.0 * p ) - eye );
    }
    else if ( viewP > 0.5 ) // on the deck of the second
    {
        eye = vec3( 7.0 + 1.2 * sin( 0.05 * time ), 37.0 + 2.0 * p, -190.0 + 22.0 * p );
        look = normalize( vec3( 0.0, 24.0, 0.0 ) - eye );
    }
    else // before the first
    {
        eye = vec3( 47.0 - 16.0 * p, 7.5 + 3.0 * p, 104.0 - 74.0 * p );
        look = normalize( vec3( -4.0, 15.0, 6.0 - 46.0 * p ) - eye );
    }
    vEye = eye;
    vKey = id;
    if ( sky )
    {
        w = eye + attrA.xyz * ( gl_InstanceID == 0 ? 1.0 : 0.0 ); // one sky for all the instances;
        n = vec3( 0.0 );
        local = vec3( 0.0 );
    }
    gl_Position = project( w, eye, look, up );
    if ( sky )
        gl_Position.z = gl_Position.w * 0.999999;

    vUV = vec2( attrA.w, attrB.w );
    vNormal = n; // not normalised: its length is the shade (MeshImport.cpp)
    vPos = w - eye;
    vLocal = local;
    vPart = sky ? 0.0 : 1.0;
}
