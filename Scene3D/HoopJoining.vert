#version 330 core
/*****************************************************************************\
 *                              HoopJoining.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of HoopJoining.frag: the lowest plates of the ring, the one that is still missing, the tugs under it.
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Position of the vertex (xyz) and its texture u (w).
in vec4 attrB; ///< Normal (xyz; its length is the shade) and texture v (w).

uniform mat4  projM;             ///< Projection matrix.
uniform float eyeOff;            ///< Stereo eye offset (0 in mono).
uniform float sceneTime;         ///< Seconds since this activation (starts at 0).
uniform float sceneProgress;     ///< Progress through this scene's solo time, 0..1.
uniform int   meshVertexCount;   ///< Vertices of the first model.
uniform int   meshInstances;     ///< Number of instances the scene draws (the entry's instances).
uniform int   mesh2VertexCount;  ///< First vertex of the sky shell (the second model's run ends here).
uniform mat3  meshOrient2;       ///< Rotation of the second model into its craft frame.
uniform vec3  meshOrientCenter2; ///< Centre of the second model in its craft frame.
uniform vec3  meshOrientExtent2; ///< Half-extents of the second model in its craft frame.

uniform float viewP; ///< Which of the scene's camera places (see the file description of the .frag).

out vec2       vUV;     ///< Material texture coordinate.
out vec3       vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
out vec3       vPos;    ///< Position relative to the camera, along the world's axes.
out vec3       vWorld;  ///< Position in the scene, tens of metres.
out float      vPart;   ///< 0 the sky, 1 the first model, 2 the second.
flat out float vPlate;  ///< Which plate, 0 the one that comes; 100 a tug.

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

const float Round = 640.0; ///< Radius of the ring land, tens of metres.
const float Step = 0.0605; ///< The angle of one plate; a plate is 38 long (Tools/shipyard/reaches.py, SPAN).
const int   Row = 24;      ///< How many plates are models; the rest of the ring is reckoned.

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount, second = gl_VertexID >= meshVertexCount;
    float t = sceneTime, i = float( gl_InstanceID ), left = max( 1.0 - sceneProgress / 0.90, 0.0 );
    vec3  n, q, w, eye, look, up = vec3( 0.0, 1.0, 0.0 );
    // The way that is left becomes shorter ever more slowly, and she sits.
    float low = 26.0 * left * left, tip = 0.05 * left * left;
    if ( second )
    {
        // Eight tugs push from below, their noses against the ribs.
        q = craft( meshOrient2, meshOrientCenter2, meshOrientExtent2, n ) * 7.0;
        mat3 h = heading( vec3( 0.0, 1.0, 0.0 ), vec3( 0.0, 0.0, 1.0 ) );
        vec3 at = vec3( 30.0 * mod( i, 4.0 ) - 45.0, -9.2 - low, i < 3.5 ? -12.0 : 12.0 );
        w = h * q + at;
        w.y += tip * at.z;
        n = h * n;
        if ( gl_InstanceID > 7 )
            w = vec3( 0.0, -1e5, 0.0 );
    }
    else
    {
        q = attrA.xyz * 100.0;
        n = attrB.xyz;
        float j = i - 11.0, a = j * Step;
        if ( gl_InstanceID == 11 )
            q.y += tip * q.z - low;
        vec3 top = vec3( 0.0, cos( a ), -sin( a ) ), on = vec3( 0.0, sin( a ), cos( a ) );
        w = vec3( q.x, Round, 0.0 ) + ( q.y - Round ) * top + q.z * on;
        n = vec3( n.x, 0.0, 0.0 ) + n.y * top + n.z * on;
    }
    vPlate = second ? 100.0 : i - 11.0;
    if ( viewP > 1.5 ) // from far off: the foot of the ring
    {
        eye = vec3( -330.0, 40.0, -330.0 + 0.8 * t );
        look = normalize( vec3( 1.0, 0.13, 0.94 ) );
    }
    else if ( viewP > 0.5 ) // over the land, towards the gap
    {
        eye = vec3( -34.0, 17.0, -106.0 + 0.40 * t );
        look = normalize( vec3( 0.30, -0.10, 1.0 ) );
    }
    else // from outside and below
    {
        eye = vec3( -92.0, -40.0, -88.0 + 0.35 * t );
        look = normalize( vec3( 0.80, 0.23, 0.80 ) );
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
