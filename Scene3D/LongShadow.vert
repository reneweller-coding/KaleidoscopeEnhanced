#version 330 core
/*****************************************************************************\
 *                              LongShadow.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of LongShadow.frag: the camera's path and where the craft stand (see there).
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Position of the vertex (xyz) and its texture u (w).
in vec4 attrB; ///< Normal (xyz; its length is the shade) and texture v (w).

uniform mat4  projM;             ///< Projection matrix.
uniform float eyeOff;            ///< Stereo eye offset (0 in mono).
uniform float time;              ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float sceneTime;         ///< Seconds since this activation (starts at 0).
uniform float sceneProgress;     ///< Progress through this scene's solo time, 0..1.
uniform int   meshVertexCount;   ///< Vertices of the first model.
uniform int   mesh2VertexCount;  ///< First vertex of the sky shell (the second model's run ends here).
uniform mat3  meshOrient;        ///< Rotation of the model into its craft frame (nose +Z, up +Y).
uniform vec3  meshOrientExtent;  ///< Half-extents of the model in its craft frame.
uniform vec3  meshOrientCenter;  ///< Centre of the model in its craft frame.
uniform mat3  meshOrient2;       ///< Rotation of the second model into its craft frame.
uniform vec3  meshOrientExtent2; ///< Half-extents of the second model in its craft frame.
uniform vec3  meshOrientCenter2; ///< Centre of the second model in its craft frame.

uniform float viewP;  ///< Which of the scene's camera places (see the file description of the .frag).
uniform float startP; ///< How much of the hull has passed when the scene begins, 0 none, 1 all of it.

out vec2  vUV;     ///< Material texture coordinate.
out vec3  vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
out vec3  vPos;    ///< Position relative to the camera, along the world's axes.
out vec3  vLocal;  ///< Position in the model's own frame.
out float vPart;   ///< 0 the sky, 1 the first model, 2 the second.
out vec3  vEye;    ///< The camera's place in the world.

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

/**  Where the small craft is that looks at the great one's belly.
 *
 * @return
 *   Its place.
 **/
vec3 tug()
{
    float t = sceneTime;
    vec3  at = viewP > 1.5 ? vec3( 24.0, 20.0, 34.0 ) : viewP > 0.5 ? vec3( -62.0, -16.0, 60.0 )
                                                                    : vec3( -15.0, 8.0, 66.0 );
    return at + vec3( 9.0 * sin( 0.052 * t + 0.5 ), 2.5 * sin( 0.061 * t ), 0.20 * t );
}

/**  Where on the belly its light points.
 *
 * @return
 *   The place.
 **/
vec3 spot()
{
    float t = sceneTime;
    return tug()
           + vec3( 40.0 * sin( 0.11 * t + 1.0 ) + ( viewP > 0.5 && viewP < 1.5 ? 70.0 : 10.0 ), 42.0,
                   34.0 + 22.0 * sin( 0.083 * t ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount;
    float fit = 0.5 / max( max( meshOrientExtent.x, meshOrientExtent.y ), meshOrientExtent.z );
    vec3  q = ( meshOrient * attrA.xyz - meshOrientCenter ) * fit, n = meshOrient * attrB.xyz; // one unit long, nose +Z
    float fit2 = 0.5 / max( max( meshOrientExtent2.x, meshOrientExtent2.y ), meshOrientExtent2.z );
    vec3  q2 = ( meshOrient2 * attrA.xyz - meshOrientCenter2 ) * fit2, n2 = meshOrient2 * attrB.xyz;
    bool  second = gl_VertexID >= meshVertexCount;
    float t = sceneTime, p = sceneProgress - 0.5;
    vec3  eye = vec3( 0.0 ), look, up = vec3( 0.0, 1.0, 0.0 ), w, local = q;
    w = q * 1000.0 + vec3( 0.0, 132.0, -545.0 + 1000.0 * startP + 40.0 * sceneProgress + 8.0 * t ); // its belly 45
                                                                                                    // units overhead
    if ( viewP > 1.5 )
    {
        eye = vec3( 30.0, 0.0, 0.0 );
        up = normalize( vec3( 0.25 + 0.10 * p, 0.0, 1.0 ) );
        look = normalize( vec3( -0.25, 1.0, 0.30 + 0.10 * p ) );
    }
    else if ( viewP > 0.5 )
    {
        eye = vec3( -150.0, -18.0, 40.0 + 0.2 * t );
        look = normalize( vec3( 0.78, 0.34, 0.52 - 0.12 * p ) );
        up = normalize( vec3( 0.12, 1.0, 0.0 ) );
    }
    else
    {
        eye = vec3( 12.0, 0.0, 0.0 );
        look = normalize( vec3( -0.10 + 0.04 * sin( 0.04 * time ), 0.42 - 0.06 * p, 1.0 ) );
    }
    if ( second )
    {
        float a = 0.10 * sin( 0.05 * t ), tip = -0.10;
        vec3  m = turnAbout( turnAbout( q2, vec3( 1.0, 0.0, 0.0 ), tip ), up.y > 0.5 ? up : vec3( 0.0, 1.0, 0.0 ), a );
        n = turnAbout( turnAbout( n2, vec3( 1.0, 0.0, 0.0 ), tip ), up.y > 0.5 ? up : vec3( 0.0, 1.0, 0.0 ), a );
        w = tug() + m * 17.0;
        local = q2;
    }
    vEye = eye;
    if ( sky )
    {
        w = eye + attrA.xyz;
        ;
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
