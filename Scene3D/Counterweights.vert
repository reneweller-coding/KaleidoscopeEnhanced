#version 330 core
/*****************************************************************************\
 *                              Counterweights.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of Counterweights.frag: the two wheels that turn against each other, and the camera (see there).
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
    bool  sky = gl_VertexID >= mesh2VertexCount, second = gl_VertexID >= meshVertexCount;
    float t = sceneTime, lamp = 0.0;
    vec3  n, q, w, eye, look, up = vec3( 0.0, 1.0, 0.0 );
    float a = 0.032 * t;
    if ( second )
    {
        q = craft( meshOrient2, meshOrientCenter2, meshOrientExtent2, n );
        w = turnAbout( q, up, -a ) * 150.0 - vec3( 0.0, 39.0, 0.0 );
        n = turnAbout( n, up, -a );
    }
    else
    {
        q = craft( meshOrient, meshOrientCenter, meshOrientExtent, n );
        w = turnAbout( q, up, a ) * 150.0 + vec3( 0.0, 39.0, 0.0 );
        n = turnAbout( n, up, a );
    }
    if ( viewP > 1.5 )
    {
        eye = vec3( 64.0, -176.0 + 0.14 * t, -128.0 );
        look = normalize( vec3( -0.42, 1.0, 0.78 ) );
    }
    else if ( viewP > 0.5 )
    {
        eye = vec3( -196.0 + 0.40 * t, 44.0, -214.0 );
        look = normalize( vec3( 0.78 - 0.0013 * t, -0.17, 1.0 ) );
    }
    else // at the rims, half way between the two
    {
        eye = vec3( 86.0, 0.6, -66.0 + 0.10 * t );
        look = normalize( vec3( -0.82, 0.03, 1.0 ) );
    }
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
    vWorld = w;
    vPart = sky ? 0.0 : second ? 2.0
                               : 1.0;
}
