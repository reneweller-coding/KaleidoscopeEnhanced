#version 330 core
/*****************************************************************************\
 *                               DarkMass.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of DarkMass.frag: the camera's path and where the craft stand (see there).
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Position of the vertex (xyz) and its texture u (w).
in vec4 attrB; ///< Normal (xyz; its length is the shade) and texture v (w).

uniform mat4  projM;            ///< Projection matrix.
uniform float eyeOff;           ///< Stereo eye offset (0 in mono).
uniform float time;             ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float sceneTime;        ///< Seconds since this activation (starts at 0).
uniform float sceneProgress;    ///< Progress through this scene's solo time, 0..1.
uniform int   meshInstances;    ///< Number of instances the scene draws (the entry's instances).
uniform int   mesh2VertexCount; ///< First vertex of the sky shell (the second model's run ends here).
uniform mat3  meshOrient;       ///< Rotation of the model into its craft frame (nose +Z, up +Y).
uniform vec3  meshOrientExtent; ///< Half-extents of the model in its craft frame.
uniform vec3  meshOrientCenter; ///< Centre of the model in its craft frame.

uniform float viewP; ///< Which of the scene's camera places (see the file description of the .frag).
uniform float sizeP; ///< Size of the craft, 1 = as staged.

out vec2  vUV;     ///< Material texture coordinate.
out vec3  vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
out vec3  vPos;    ///< Position relative to the camera, along the world's axes.
out vec3  vLocal;  ///< Position in the model's own frame.
out float vPart;   ///< 0 the sky, 1 the first model, 2 the second.
out vec3  vEye;    ///< The camera's place in the world.
out float vKey;    ///< Which ship this is.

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

const float Big = 430.0;                          ///< The dark star's radius, world units.
const vec3  Mass = vec3( -250.0, -170.0, 760.0 ); ///< Its middle.

/**  Where the camera stands and where it looks.
 *
 * @param eye   Its place. (out)
 * @param look  Its direction (unit). (out)
 * @param up    What is up for it. (out)
 **/
void stage( out vec3 eye, out vec3 look, out vec3 up )
{
    float p = sceneProgress - 0.5, t = sceneTime;
    up = normalize( vec3( 0.10 + 0.04 * sin( 0.03 * time ), 1.0, 0.0 ) );
    if ( viewP > 1.5 ) // low over it, the ships above the horizon
    {
        float a = 0.30 + 0.05 * p + 0.0034 * t;
        vec3  o = normalize( vec3( 0.30, 0.90, -0.20 ) ), f = normalize( cross( vec3( 1.0, 0.0, 0.25 ), o ) );
        eye = Mass + ( o * cos( a ) + f * sin( a ) ) * ( Big + 9.0 );
        up = normalize( eye - Mass );
        look = normalize( f * cos( a ) - o * sin( a ) - 0.12 * up );
    }
    else if ( viewP > 0.5 ) // from the side: they go by before it
    {
        eye = vec3( 172.0 + 26.0 * p, 30.0, 96.0 + 1.10 * t );
        look = normalize( vec3( -152.0, -45.0, 122.0 ) );
    }
    else // behind them
    {
        eye = vec3( 26.0 + 4.0 * sin( 0.05 * time ), 13.0, -34.0 + 14.0 * p + 0.75 * t );
        look = normalize( vec3( -0.17 + 0.03 * sin( 0.037 * time ), -0.05, 1.0 ) );
    }
}

/**  Where a ship is now and which way it goes.
 *
 * @param i     Which. (in)
 * @param nose  The way its nose points (unit). (out)
 *
 * @return
 *   Its place.
 **/
vec3 ship( float i, out vec3 nose )
{
    float t = sceneTime, h = fract( 0.618 * i + 0.13 ), g = fract( 0.755 * i + 0.41 ),
          s = 30.0 + 86.0 * i + 1.3 * t + 34.0 * ( 1.0 - exp( -t / 22.0 ) );
    if ( viewP > 1.5 )
    {
        vec3 eye, look, up;
        stage( eye, look, up );
        vec3 side = normalize( cross( up, look ) );
        nose = normalize( look * 0.80 + side * 0.60 );
        return Mass
               + normalize( eye - Mass + look * ( 105.0 + 52.0 * i )
                            + side * ( -58.0 + 0.8 * t + 110.0 * ( h - 0.5 ) ) )
                     * ( Big + 24.0 + 16.0 * g + 9.0 * i );
    }
    // Round the dark star: a bend that gets sharper the nearer they are.
    vec3 q = vec3( 44.0 - 0.00062 * s * s, 6.0 - 0.00010 * s * s, s ), e = vec3( -0.00124 * s, -0.00020 * s, 1.0 );
    nose = normalize( e );
    return q + vec3( 34.0 * ( h - 0.5 ), 26.0 * ( g - 0.5 ), 0.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount;
    float fit = 0.5 / max( max( meshOrientExtent.x, meshOrientExtent.y ), meshOrientExtent.z );
    vec3  q = ( meshOrient * attrA.xyz - meshOrientCenter ) * fit, n = meshOrient * attrB.xyz; // one unit long, nose +Z
    vec3  eye, look, up, nose, at = ship( float( gl_InstanceID ), nose ), local = q;
    stage( eye, look, up );
    vec3  side = normalize( cross( vec3( 0.0, 1.0, 0.0 ), nose ) ), top = cross( nose, side );
    float roll = 0.35 * sin( 2.1 * float( gl_InstanceID ) + 1.0 ) + 0.05 * sin( 0.06 * time + float( gl_InstanceID ) ),
          c = cos( roll ), s = sin( roll );
    q.xy = vec2( c * q.x - s * q.y, s * q.x + c * q.y );
    n.xy = vec2( c * n.x - s * n.y, s * n.x + c * n.y );
    vec3 w = at + ( side * q.x + top * q.y + nose * q.z ) * 44.0 * ( sizeP > 0.01 ? sizeP : 1.0 );
    n = side * n.x + top * n.y + nose * n.z;
    vEye = eye;
    vKey = float( gl_InstanceID );
    if ( gl_InstanceID >= meshInstances )
        w = eye - look * 50.0;
    if ( sky )
    {
        w = eye + attrA.xyz * ( gl_InstanceID == 0 ? 1.0 : 0.0 ); // one sky for all the instances;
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
    vPart = sky ? 0.0 : 1.0;
}
