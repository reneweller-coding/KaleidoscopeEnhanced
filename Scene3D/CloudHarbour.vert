#version 330 core
/*****************************************************************************\
 *                             CloudHarbour.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of CloudHarbour.frag: the camera's path and where the craft stand (see there).
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Position of the vertex (xyz) and its texture u (w).
in vec4 attrB; ///< Normal (xyz; its length is the shade) and texture v (w).

uniform mat4  projM;             ///< Projection matrix.
uniform float eyeOff;            ///< Stereo eye offset (0 in mono).
uniform float time;              ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float sceneTime;         ///< Seconds since this activation (starts at 0).
uniform int   meshVertexCount;   ///< Vertices of the first model.
uniform int   meshInstances;     ///< Number of instances the scene draws (the entry's instances).
uniform int   mesh2VertexCount;  ///< First vertex of the sky shell (the second model's run ends here).
uniform mat3  meshOrient2;       ///< Rotation of the second model into its craft frame.
uniform vec3  meshOrientExtent2; ///< Half-extents of the second model in its craft frame.
uniform vec3  meshOrientCenter2; ///< Centre of the second model in its craft frame.

uniform float viewP; ///< Which of the scene's camera places (see the file description of the .frag).

out vec2  vUV;     ///< Material texture coordinate.
out vec3  vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
out vec3  vPos;    ///< Position relative to the camera, along the world's axes.
out vec3  vLocal;  ///< Position in the model's own frame.
out float vPart;   ///< 0 the sky, 1 the first model, 2 the second.
out float vHigh;   ///< The camera's height over the harbour's middle.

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
    float fit2 = 0.5 / max( max( meshOrientExtent2.x, meshOrientExtent2.y ), meshOrientExtent2.z );
    vec3  q2 = ( meshOrient2 * attrA.xyz - meshOrientCenter2 ) * fit2, n2 = meshOrient2 * attrB.xyz;
    bool  second = gl_VertexID >= meshVertexCount, here = true;
    float id = float( gl_InstanceID ), t = sceneTime;
    vec3  n, w, local, up = vec3( 0.0, 1.0, 0.0 );
    if ( second ) // the shuttles: long bends round the harbour, up and down
    {
        vec3  h = dice( id + 4.1 );
        float dir = h.x > 0.5 ? 1.0 : -1.0, r = 74.0 + 60.0 * h.y;
        float a = 6.2831853 * ( id / float( meshInstances ) + 0.12 * h.z ) + dir * 0.055 * t;
        vec3  at = vec3( r * cos( a ), -14.0 + 26.0 * sin( 0.061 * t + 6.28 * h.z ), r * sin( a ) );
        vec3  ahead = normalize(
            vec3( -sin( a ) * dir, 26.0 * 0.061 / ( 0.055 * r ) * cos( 0.061 * t + 6.28 * h.z ), cos( a ) * dir ) );
        vec3 side = normalize( cross( normalize( up - 0.35 * vec3( cos( a ), 0.0, sin( a ) ) ), ahead ) ),
             top = cross( ahead, side );
        w = at + ( side * q2.x + top * q2.y + ahead * q2.z ) * 8.5;
        n = side * n2.x + top * n2.y + ahead * n2.z;
        local = q2 + id;
    }
    else
    {
        here = gl_InstanceID == 0;
        float sway = 0.012 * sin( 0.11 * time );
        n = turnAbout( attrB.xyz, vec3( 0.0, 0.0, 1.0 ), sway );
        w = turnAbout( attrA.xyz, vec3( 0.0, 0.0, 1.0 ), sway ) * 118.0;
        local = attrA.xyz;
    }
    float a = ( viewP > 0.5 ? -1.00 : -0.62 ) + 0.012 * t + 0.10 * sin( 0.027 * time ); // the sun to our left
    vec3  eye, look;
    if ( viewP > 0.5 )
    {
        eye = vec3( 82.0 * sin( a ), -30.0 + 0.08 * t, -82.0 * cos( a ) );
        look = normalize( vec3( 4.0, 6.0, 0.0 ) - eye );
    }
    else
    {
        eye = vec3( 128.0 * sin( a ), 21.0 - 0.10 * t, -128.0 * cos( a ) );
        look = normalize( vec3( -8.0, -2.0, 0.0 ) - eye );
    }
    vHigh = eye.y;
    if ( !here )
        w = eye - look * 50.0;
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
    vPart = sky ? 0.0 : gl_VertexID >= meshVertexCount ? 2.0
                                                       : 1.0;
}
