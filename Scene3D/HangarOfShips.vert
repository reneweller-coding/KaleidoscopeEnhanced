#version 330 core
/*****************************************************************************\
 *                              HangarOfShips.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of HangarOfShips.frag: sets the hangar's lengths one behind the other and the ships into their places.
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
uniform float sizeP; ///< Size of the craft, 1 = as staged.

out vec2       vUV;     ///< Material texture coordinate.
out vec3       vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
out vec3       vPos;    ///< Position relative to the camera, along the world's axes.
out vec3       vWorld;  ///< Position in the scene, tens of metres.
out float      vPart;   ///< 0 the sky, 1 the first model, 2 the second.
flat out float vHue;    ///< The colour of this ship's family, in turns of the colour circle.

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

const float Bay = 40.0; ///< Length of the piece of hangar (Tools/shipyard/havens.py, HALL), tens of metres.
const int   Bays = 18;  ///< How many of them there are.

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount, second = gl_VertexID >= meshVertexCount;
    float t = sceneTime, i = float( gl_InstanceID );
    vec3  n, q, w, eye, look, up = vec3( 0.0, 1.0, 0.0 );
    if ( second )
    {
        // Two ranks on either side, one over the other; the last two are under way, one out, one home.
        vec3 a = dice( i + 0.5 );
        q = craft( meshOrient2, meshOrientCenter2, meshOrientExtent2, n );
        float side = gl_InstanceID % 2 == 0 ? 1.0 : -1.0, nose = 1.0;
        vec3  o = vec3( side * ( 13.5 + 1.5 * a.x ), ( gl_InstanceID / 2 ) % 2 == 0 ? -8.0 : 4.5, Bay * ( i - 0.4 ) );
        if ( gl_InstanceID == Bays - 1 )
            o = vec3( 0.5, -3.0, 74.0 + 3.6 * t );
        else if ( gl_InstanceID == Bays - 2 )
        {
            nose = -1.0;
            o = vec3( -1.5, 7.0, 640.0 - 4.4 * t );
        }
        q.xz *= nose;
        n.xz *= nose;
        w = q * 25.0 * sizeP + o;
    }
    else
    {
        n = attrB.xyz;
        q = attrA.xyz;
        w = q * 100.0 + vec3( 0.0, 0.0, Bay * ( i - 1.0 ) );
    }
    vHue = fract( 0.57 + 0.382 * i );
    if ( viewP > 1.5 ) // from up under the ceiling, back along the ranks
    {
        eye = vec3( 6.0, 11.5, 520.0 - 2.0 * t );
        look = normalize( vec3( -0.12, -0.17, -1.0 ) );
    }
    else if ( viewP > 0.5 ) // over the floor, past the keels
    {
        eye = vec3( -2.0, -14.4, 10.0 + 1.6 * t );
        look = normalize( vec3( 0.26, 0.20, 1.0 ) );
    }
    else // down the middle
    {
        eye = vec3( -1.0, -1.0, 10.0 + 2.1 * t );
        look = normalize( vec3( 0.05, -0.01, 1.0 ) );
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
    vPart = sky ? 0.0 : second ? 2.0
                               : 1.0;
}
