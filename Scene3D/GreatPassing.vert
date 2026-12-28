#version 330 core
/*****************************************************************************\
 *                              GreatPassing.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of GreatPassing.frag: the city going by, the station before it, the camera (see there).
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Position of the vertex (xyz) and its texture u (w).
in vec4 attrB; ///< Normal (xyz; its length is the shade) and texture v (w).

uniform mat4  projM;            ///< Projection matrix.
uniform float eyeOff;           ///< Stereo eye offset (0 in mono).
uniform float sceneTime;        ///< Seconds since this activation (starts at 0).
uniform int   meshVertexCount;  ///< Vertices of the first model.
uniform int   meshInstances;    ///< Number of instances the scene draws (the entry's instances).
uniform int   mesh2VertexCount; ///< First vertex of the sky shell (the second model's run ends here).
uniform mat3  meshOrient;       ///< Rotation of the model into its craft frame (nose +Z, up +Y).
uniform vec3  meshOrientCenter; ///< Centre of the model in its craft frame.
uniform vec3  meshOrientExtent; ///< Half-extents of the model in its craft frame.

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

const float StationSize = 196.0; ///< The station's length, tens of metres (Tools/shipyard/patina.py, string_town).

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount, second = gl_VertexID >= meshVertexCount;
    float t = sceneTime;
    vec3  n = attrB.xyz, q = attrA.xyz, w = q, eye, look, up = vec3( 0.0, 1.0, 0.0 );
    if ( second )
    {
        w = q = q * StationSize;
        w = turnAbout( w, up, 0.024 * t );
        n = turnAbout( n, up, 0.024 * t );
        w = turnAbout( w, vec3( 1.0, 0.0, 0.0 ), 0.30 );
        n = turnAbout( n, vec3( 1.0, 0.0, 0.0 ), 0.30 );
        w += viewP > 1.5 ? vec3( 74.0, 92.0, 300.0 ) : viewP > 0.5 ? vec3( -52.0, 34.0, 270.0 )
                                                                   : vec3( -66.0, -38.0, 300.0 );
    }
    else
    {
        q = craft( meshOrient, meshOrientCenter, meshOrientExtent, n );
        // On its side beyond the station; upside down above it, a ceiling of streets; coming on and passing beneath.
        vec3 d = viewP > 1.5 ? normalize( vec3( -0.41, 0.0, -0.91 ) ) : vec3( 1.0, 0.0, 0.0 );
        mat3 h = heading( d, viewP > 1.5 ? up : viewP > 0.5 ? vec3( 0.0, -0.86, -0.50 )
                                                            : vec3( 0.0, 0.62, -0.78 ) );
        w = h * q * 1200.0 + ( viewP > 1.5 ? vec3( 330.0, -96.0, 1050.0 ) : viewP > 0.5 ? vec3( -520.0, 330.0, 520.0 )
                                                                                        : vec3( -500.0, 36.0, 700.0 ) )
            + d * 5.0 * t;
        n = h * n;
    }
    eye = vec3( 0.06 * t, 0.0, 0.0 );
    if ( viewP > 1.5 )
    {
        eye.y = 46.0;
        look = normalize( vec3( 0.02, -0.03, 1.0 ) );
    }
    else if ( viewP > 0.5 )
    {
        look = normalize( vec3( 0.0, 0.34, 1.0 ) );
    }
    else
        look = normalize( vec3( 0.0, 0.04, 1.0 ) );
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
