#version 330 core
/*****************************************************************************\
 *                               UnderDeck.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of UnderDeck.frag: the camera's path and where the craft stand (see there).
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Position of the vertex (xyz) and its texture u (w).
in vec4 attrB; ///< Normal (xyz; its length is the shade) and texture v (w).

uniform mat4  projM;            ///< Projection matrix.
uniform float eyeOff;           ///< Stereo eye offset (0 in mono).
uniform float sceneTime;        ///< Seconds since this activation (starts at 0).
uniform float sceneProgress;    ///< Progress through this scene's solo time, 0..1.
uniform int   meshInstances;    ///< Number of instances the scene draws (the entry's instances).
uniform int   mesh2VertexCount; ///< First vertex of the sky shell (the second model's run ends here).

uniform float viewP; ///< Which of the scene's camera places (see the file description of the .frag).

out vec2  vUV;     ///< Material texture coordinate.
out vec3  vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
out vec3  vPos;    ///< Position relative to the camera, along the world's axes.
out vec3  vLocal;  ///< Position in the model's own frame.
out float vPart;   ///< 0 the sky, 1 the first model, 2 the second.
out vec3  vEye;    ///< The camera's place in the world.
out float vAlong;  ///< Where along the way this piece of it begins, metres.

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

/**  The way's course.
 *
 * @param s  Metres along it. (in)
 *
 * @return
 *   The place of its floor there: it follows the bend of the station's wall and goes round what stands in its way.
 **/
vec3 course( float s )
{
    return vec3( 5.6 * sin( 0.050 * s ) + 2.0 * sin( 0.083 * s + 1.0 ), 0.9 * sin( 0.031 * s + 2.0 ), s );
}

/**  Which way is which at a place of the way.
 *
 * @param s      Metres along it. (in)
 * @param ahead  Along it (unit). (out)
 * @param side   Across it (unit). (out)
 * @param up     Up (unit). (out)
 **/
void lie( float s, out vec3 ahead, out vec3 side, out vec3 up )
{
    ahead = normalize( course( s + 0.5 ) - course( s - 0.5 ) );
    side = normalize( cross( vec3( 0.0, 1.0, 0.0 ), ahead ) );
    up = cross( ahead, side );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount;
    float t = sceneTime, p = sceneProgress - 0.5,
          s = viewP > 1.5   ? 167.0 + 8.0 * p + 0.045 * t
              : viewP > 0.5 ? 70.0 + 10.0 * p + 1.0 * t
                            : 104.0 + 10.0 * p + 1.15 * t;
    float base = 96.0 * ( floor( s / 96.0 + 0.5 ) + float( min( gl_InstanceID, meshInstances - 1 ) ) - 1.0 );
    vec3  n = attrB.xyz, local = attrA.xyz * 96.0, ahead, side, up_, eye, look, up;
    lie( base + local.z, ahead, side, up_ );
    vec3 w = course( base + local.z ) + side * local.x + up_ * local.y;
    n = side * n.x + up_ * n.y + ahead * n.z;
    vAlong = base;
    lie( s, ahead, side, up_ );
    if ( viewP > 1.5 )
    {
        eye = course( s ) + side * 1.25 + up_ * 1.35;
        vec3 at = course( 174.0 ) + vec3( 0.0, 0.85, 0.0 );
        vec3 a2, s2, u2;
        lie( 174.0, a2, s2, u2 );
        look = normalize( at - s2 * 3.0 - eye );
    }
    else
    {
        float high = viewP > 0.5 ? 0.62 : 1.62;
        eye = course( s ) + side * ( ( viewP > 0.5 ? 0.35 : -0.10 ) + 0.10 * sin( 0.21 * t ) )
              + up_ * ( high + 0.03 * sin( 0.5 * t ) );
        look = normalize( course( s + 7.0 ) + up_ * ( viewP > 0.5 ? 1.10 : 1.35 ) - eye );
        up_ = normalize( up_ + side * 0.05 * sin( 0.13 * t ) );
    }
    up = up_;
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
    vPart = sky ? 0.0 : 1.0;
}
