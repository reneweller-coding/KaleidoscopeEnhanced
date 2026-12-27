#version 330 core
/*****************************************************************************\
 *                              HundredMasts.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of HundredMasts.frag: the ship on her course, twice: herself and her image in the water.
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

out vec2       vUV;     ///< Material texture coordinate.
out vec3       vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
out vec3       vPos;    ///< Position relative to the camera, along the world's axes.
out vec3       vLocal;  ///< Position in the model's own frame.
out float      vPart;   ///< 0 the sky, 1 the first model, 2 the second.
flat out vec4  vShip;   ///< Where the ship is on the water (xy) and her course (zw).
flat out float vImage;  ///< 1 for the ship's image in the water, 0 for herself.
flat out vec3  vEye;    ///< The camera's place.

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

const float Afloat = 0.1229; ///< Height of the middle of the ship's box over her water line, ship lengths.

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount;
    float t = sceneTime, len = 103.0 * sizeP;
    vec3  n, q, w, eye, look, up = vec3( 0.0, 1.0, 0.0 );
    vec3  d = normalize( viewP > 1.5 ? vec3( 0.20, 0.0, 1.0 ) : viewP > 0.5 ? vec3( 0.36, 0.0, -1.0 )
                                                                            : vec3( -1.0, 0.0, 0.16 ) );
    vec3  o = ( viewP > 1.5 ? vec3( 0.0, 0.0, 60.0 ) : viewP > 0.5 ? vec3( -52.0, 0.0, 152.0 )
                                                                   : vec3( 52.0, 0.0, 118.0 ) )
              + d * 1.2 * t;
    mat3  h = heading( d, up );
    // She rolls and pitches as much as nine hundred metres do.
    float roll = 0.022 * sin( 0.40 * t ) + 0.03, nod = 0.007 * sin( 0.53 * t + 1.0 );
    q = craft( meshOrient, meshOrientCenter, meshOrientExtent, n );
    vec3 s = q + vec3( 0.0, Afloat, 0.0 );
    s.xy += roll * vec2( -s.y, s.x );
    s.yz += nod * vec2( -s.z, s.y );
    s.y = max( s.y, 0.0 ); // what is under water lies flat under the hull and is hidden by it
    w = h * s * len + o;
    n = h * n;
    if ( viewP > 1.5 ) // from her own rigging, looking aft
    {
        eye = o + h * vec3( 0.215, 0.165, 0.43 ) * len;
        look = h * normalize( vec3( -0.42, -0.10, -1.0 ) );
    }
    else if ( viewP > 0.5 ) // she comes up on us
    {
        eye = vec3( 0.0, 2.0, 0.0 );
        look = normalize( vec3( -0.13, 0.15, 1.0 ) );
    }
    else // abeam
    {
        eye = vec3( 0.0, 2.4, 0.0 );
        look = normalize( vec3( 0.02, 0.17, 1.0 ) );
    }
    vImage = 0.0;
    if ( gl_InstanceID == 1 )
    {
        w.y = -w.y;
        n.y = -n.y;
        vImage = 1.0;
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
    vLocal = q;
    vPart = sky ? 0.0 : 1.0;
    vShip = vec4( o.xz, d.xz );
    vEye = eye;
}
