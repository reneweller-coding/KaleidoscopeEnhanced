#version 330 core
/*****************************************************************************\
 *                              TheOldRim.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of TheOldRim.frag: the wheel comes apart: its outer ring leaves along the axis, both parts keep
 * turning.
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

out vec2  vUV;     ///< Material texture coordinate.
out vec3  vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
out vec3  vPos;    ///< Position relative to the camera, along the world's axes.
out vec3  vLocal;  ///< Position in the model's own frame.
out float vPart;   ///< 0 the sky, 1 the first model, 2 the second.
out float vLoose;  ///< 1 on the ring that leaves, 0 on what stays, between them where they were cut apart.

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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    const float Cut = 0.262; // the ring's inner edge in the station's own length
    bool        sky = gl_VertexID >= mesh2VertexCount, second = gl_VertexID >= meshVertexCount;
    float       t = sceneTime, i = float( gl_InstanceID ), off = 22.0 + 1.1 * t;
    vec3        n, q, w, eye = vec3( 0.0 ), look = vec3( 0.0, 0.0, 1.0 ), up = vec3( 0.0, 1.0, 0.0 );
    vec3        X = normalize( viewP > 1.5 ? vec3( 0.95, 0.30, -0.30 ) : viewP > 0.5 ? vec3( 0.55, 0.45, -0.85 )
                                                                                     : vec3( 0.80, 0.52, -0.42 ) );
    mat3        h = heading( normalize( cross( vec3( 0.1, 1.0, 0.0 ), X ) ), X );
    vec3        o = viewP > 1.5 ? vec3( -74.0, -10.0, 190.0 ) : viewP > 0.5 ? vec3( -56.0, -28.0, 235.0 )
                                                                            : vec3( -68.0, -30.0, 240.0 );
    float       a = 0.024 * t;
    vLoose = 0.0;
    if ( second )
    {
        // Six pushers on the ring, all turned the way it goes.
        q = craft( meshOrient2, meshOrientCenter2, meshOrientExtent2, n );
        float u = 1.0472 * i + 0.3;
        vec3  c = vec3( 0.315 * sin( u ), -0.075, 0.315 * cos( u ) ) * 250.0;
        q = turnAbout( q, vec3( 1.0, 0.0, 0.0 ), -1.5707963 );
        n = turnAbout( n, vec3( 1.0, 0.0, 0.0 ), -1.5707963 );
        w = h * ( turnAbout( q * 17.0 + c, vec3( 0.0, 1.0, 0.0 ), a ) + vec3( 0.0, off, 0.0 ) ) + o;
        n = h * turnAbout( n, vec3( 0.0, 1.0, 0.0 ), a );
        vLoose = 1.0;
    }
    else
    {
        q = craft( meshOrient, meshOrientCenter, meshOrientExtent, n );
        float r = length( q.xz );
        vLoose = smoothstep( Cut - 0.004, Cut + 0.004, r );
        w = h * ( turnAbout( q * 250.0, vec3( 0.0, 1.0, 0.0 ), a ) + vec3( 0.0, vLoose * off, 0.0 ) ) + o;
        n = h * turnAbout( n, vec3( 0.0, 1.0, 0.0 ), a );
        if ( gl_InstanceID > 0 )
            w = eye - look * 50.0;
    }
    eye.x = -0.12 * t;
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
