#version 330 core
/*****************************************************************************\
 *                              WinterBerth.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of WinterBerth.frag: ships laid up in two rows, the watchman's boat between them.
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

out vec2       vUV;     ///< Material texture coordinate.
out vec3       vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
out vec3       vPos;    ///< Position relative to the camera, along the world's axes.
out vec3       vLocal;  ///< Position in the model's own frame.
out vec3       vWorld;  ///< Position in the scene, tens of metres.
out float      vPart;   ///< 0 the sky, 1 the first model, 2 the second.
flat out float vWho;    ///< Which ship this is.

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

/**  Where the watchman's boat is on its round along the ships.
 *
 * @return
 *   Its place, tens of metres.
 **/
vec3 watch()
{
    float z = 60.0 + 7.5 * sceneTime;
    return vec3( 4.0 + 9.0 * sin( 0.020 * z ), 3.0 + 6.0 * sin( 0.013 * z + 1.0 ), z );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount, second = gl_VertexID >= meshVertexCount;
    float t = sceneTime, i = float( gl_InstanceID );
    vec3  n, q, w, eye, look, up = vec3( 0.0, 1.0, 0.0 ), boat = watch();
    vec3  a = dice( i + 3.5 );
    if ( second )
        q = craft( meshOrient2, meshOrientCenter2, meshOrientExtent2, n );
    else
        q = craft( meshOrient, meshOrientCenter, meshOrientExtent, n );
    // The first model lies on the left, the second on the right, nose to the lane; each a little askew by now.
    float side = second ? 1.0 : -1.0;
    mat3  h = heading( normalize( vec3( -side, 0.10 * ( a.x - 0.5 ), 0.16 * ( a.y - 0.5 ) ) ), up );
    w = h * q * ( 74.0 + 26.0 * a.z )
        + vec3( side * ( 66.0 + 7.0 * a.z ), 14.0 * ( a.x - 0.5 ), 40.0 + 62.0 * i + ( second ? 31.0 : 0.0 ) );
    n = h * n;
    vWho = i + ( second ? 40.0 : 0.0 );
    if ( viewP > 1.5 ) // from above, the row and the wandering light
    {
        eye = vec3( 20.0, 62.0, -70.0 + 6.0 * t );
        look = normalize( vec3( -0.08, -0.36, 1.0 ) );
    }
    else if ( viewP > 0.5 ) // from between two bows
    {
        eye = vec3( 30.0, -9.0, 5.0 + 6.4 * t );
        look = normalize( vec3( -0.34, 0.09, 1.0 ) );
    }
    else // behind the boat
    {
        eye = vec3( 0.0, 8.0, -14.0 + 7.0 * t );
        look = normalize( vec3( 0.02, -0.03, 1.0 ) );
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
    vWorld = w;
    vLocal = q;
    vPart = sky ? 0.0 : second ? 2.0
                               : 1.0;
}
