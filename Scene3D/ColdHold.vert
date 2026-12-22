#version 330 core
/*****************************************************************************\
 *                               ColdHold.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of ColdHold.frag: the camera's path and where the craft stand (see there).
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
uniform int   mesh2VertexCount; ///< First vertex of the sky shell (the second model's run ends here).

uniform float viewP; ///< Which of the scene's camera places (see the file description of the .frag).

out vec2  vUV;     ///< Material texture coordinate.
out vec3  vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
out vec3  vPos;    ///< Position relative to the camera, along the world's axes.
out vec3  vLocal;  ///< Position in the model's own frame.
out float vPart;   ///< 0 the sky, 1 the first model, 2 the second.
out vec3  vEye;    ///< The camera's place in the world.
out float vMove;   ///< 0 for what stands, else 1 + the lane it travels on.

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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount;
    float t = sceneTime, p = sceneProgress;
    vec3  n = attrB.xyz, local = attrA.xyz * 240.0, w = local, eye, look, up = vec3( 0.0, 1.0, 0.0 );
    vMove = 0.0;
    if ( local.x < -200.0 ) // one that travels: out of its place aside, onto its rails
    {
        vec2  rail[4] = vec2[4]( vec2( 4.4, 9.5 ), vec2( -4.6, 2.5 ), vec2( 4.2, -5.0 ), vec2( -4.4, -12.0 ) );
        float fast[4] = float[4]( 3.4, -4.6, 5.2, -2.8 );
        int   lane = int( clamp( floor( ( -local.x - 390.0 ) / 20.0 ), 0.0, 3.0 ) );
        float mid = 60.0 * floor( local.z / 60.0 ) + 30.0;
        vec3  q = vec3( local.x + 400.0 + 20.0 * float( lane ), local.y, local.z - mid );
        if ( fast[lane] < 0.0 ) // it faces the way it goes
        {
            q.xz = -q.xz;
            n.xz = -n.xz;
        }
        w = vec3( rail[lane], 0.0 ) + q + vec3( 0.0, 0.0, mod( mid + fast[lane] * time + 120.0, 240.0 ) - 120.0 );
        vMove = 1.0 + float( lane );
        local = w;
    }
    if ( viewP > 1.5 )
    {
        eye = vec3( 0.6 * sin( 0.05 * time ), 16.0, -62.0 + 50.0 * p + 0.20 * t );
        look = normalize( vec3( 0.05, -0.80, 0.60 ) );
        up = normalize( vec3( 0.20 * sin( 0.03 * time ), 0.4, 1.0 ) );
    }
    else if ( viewP > 0.5 )
    {
        eye = vec3( -9.0 + 3.0 * p, 7.2 - 1.0 * p, -44.0 + 4.0 * p );
        look = normalize( vec3( -4.2 + 6.0 * p, 4.2, -22.0 ) - eye );
    }
    else
    {
        eye = vec3( 0.5 * sin( 0.05 * time ), 6.2 - 3.5 * p, -84.0 + 74.0 * p + 0.30 * t );
        look = normalize( vec3( 0.06 * sin( 0.033 * time ), -0.10, 1.0 ) );
        up = normalize( vec3( 0.07 * sin( 0.03 * time ), 1.0, 0.0 ) );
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
    vPart = sky ? 0.0 : 1.0;
}
