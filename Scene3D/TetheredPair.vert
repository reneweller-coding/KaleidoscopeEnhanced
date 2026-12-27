#version 330 core
/*****************************************************************************\
 *                              TetheredPair.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of TetheredPair.frag: the camera's path and where everything stands (see there).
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
uniform mat3  meshOrient;        ///< Rotation of the model into its craft frame (nose +Z, up +Y).
uniform vec3  meshOrientCenter;  ///< Centre of the model in its craft frame.
uniform vec3  meshOrientExtent;  ///< Half-extents of the model in its craft frame.
uniform mat3  meshOrient2;       ///< Rotation of the second model into its craft frame.
uniform vec3  meshOrientCenter2; ///< Centre of the second model in its craft frame.
uniform vec3  meshOrientExtent2; ///< Half-extents of the second model in its craft frame.

uniform float viewP; ///< Which of the scene's camera places (see the file description of the .frag).

out vec2      vUV;     ///< Material texture coordinate.
out vec3      vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
out vec3      vPos;    ///< Position relative to the camera, along the world's axes.
out vec3      vLocal;  ///< Position in the model's own frame.
out float     vPart;   ///< 0 the sky, 1 the first model, 2 the second.
flat out vec3 vBowA;   ///< The first ship's bow, where the cable is made fast, relative to the camera.
flat out vec3 vBowB;   ///< The same for the second ship.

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

const float Reach = 60.0; ///< From the middle of the cable to either bow, tens of metres.

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount, second = gl_VertexID >= meshVertexCount;
    float t = sceneTime, a = 0.036 * t;
    // They swing round the middle of the cable in the plane of X and Y; A is its axis.
    vec3 A = normalize( vec3( 0.20, 0.62, -0.76 ) ), X = normalize( cross( A, vec3( 0.0, 1.0, 0.2 ) ) ),
         Y = cross( A, X );
    vec3 n, q, w, eye, look, up = vec3( 0.0, 1.0, 0.0 );
    if ( viewP > 1.5 ) // over the middle of the cable: the ships go by like the hands of a clock
    {
        a += 0.95;
        eye = A * ( 60.0 - 0.04 * t ) - X * ( 66.0 - 0.16 * t );
        look = normalize( X * 100.0 - A * 47.0 );
        up = A;
    }
    else if ( viewP > 0.5 ) // outside the circle: one stern after the other comes by
    {
        a -= 0.95;
        eye = X * 158.0 + A * ( 34.0 - 0.12 * t );
        look = normalize( -X * 158.0 - A * 26.0 );
        up = A;
    }
    else
    {
        a += 0.4;
        eye = vec3( -36.0 + 0.40 * t, 30.0, -238.0 );
        look = normalize( vec3( 18.0, -24.0, 238.0 ) );
    }
    vec3 u = cos( a ) * X + sin( a ) * Y;
    if ( second )
        q = craft( meshOrient2, meshOrientCenter2, meshOrientExtent2, n );
    else
        q = craft( meshOrient, meshOrientCenter, meshOrientExtent, n );
    vec3  o = second ? -u : u;
    float len = second ? 58.0 : 64.0;
    mat3  h = heading( -o, A ); // the bows towards each other: aft is down
    w = h * q * len + o * ( Reach + 0.5 * len );
    n = h * n;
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
    vPart = sky ? 0.0 : second ? 2.0
                               : 1.0;
    vBowA = u * Reach - eye;
    vBowB = -u * Reach - eye;
}
