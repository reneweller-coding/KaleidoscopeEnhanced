#version 330 core
/*****************************************************************************\
 *                              SlowFreight.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of SlowFreight.frag: the train on its circle round the world and the camera (see there).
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

out vec2  vUV;     ///< Material texture coordinate.
out vec3  vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
out vec3  vPos;    ///< Position relative to the camera, along the world's axes.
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
    bool        sky = gl_VertexID >= mesh2VertexCount, second = false;
    float       t = sceneTime, lamp = 0.0;
    vec3 n, q = craft( meshOrient, meshOrientCenter, meshOrientExtent, n ), w, eye, look, up = vec3( 0.0, 1.0, 0.0 );
    const float Orbit = 1500.0, Car = 64.0; // the world's middle lies at ( 0, -Orbit, 0 )
    lamp = float( gl_InstanceID );
    float a = ( Car * 1.03 * ( lamp - 5.0 ) + 1.6 * t ) / Orbit, c = cos( a ), s = sin( a );
    q = turnAbout( q, vec3( 0.0, 0.0, 1.0 ), 1.3 * floor( mod( lamp * 2.7, 4.0 ) ) );
    w = q * Car + vec3( 0.0, Orbit, 0.0 );
    w = vec3( w.x, w.y * c - w.z * s - Orbit, w.y * s + w.z * c );
    n = turnAbout( n, vec3( 0.0, 0.0, 1.0 ), 1.3 * floor( mod( lamp * 2.7, 4.0 ) ) );
    n = vec3( n.x, n.y * c - n.z * s, n.y * s + n.z * c );
    if ( viewP > 1.5 ) // from under it, the train across the stars
    {
        eye = vec3( 58.0, -64.0, -30.0 + 0.9 * t );
        look = normalize( vec3( -0.62, 0.55, 1.0 ) );
    }
    else if ( viewP > 0.5 ) // from outside, high over it
    {
        eye = vec3( -205.0, 128.0, -40.0 + 1.1 * t );
        look = normalize( vec3( 1.0, -0.62, 0.38 ) );
    }
    else // along the train, slower than it is
    {
        eye = vec3( -31.0, 24.0, -205.0 + 0.8 * t );
        look = normalize( vec3( 0.16, -0.15, 1.0 ) );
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
    vLamp = lamp;
    vPart = sky ? 0.0 : second ? 2.0
                               : 1.0;
}
