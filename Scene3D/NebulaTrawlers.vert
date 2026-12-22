#version 330 core
/*****************************************************************************\
 *                            NebulaTrawlers.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of NebulaTrawlers.frag: the camera's path and where the craft stand (see there).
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

uniform float viewP; ///< Which of the scene's camera places (see the file description of the .frag).

out vec2  vUV;     ///< Material texture coordinate.
out vec3  vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
out vec3  vPos;    ///< Position relative to the camera, along the world's axes.
out vec3  vLocal;  ///< Position in the model's own frame.
out float vPart;   ///< 0 the sky, 1 the first model, 2 the second.
out vec3  vCatch;  ///< Position relative to the catch in the net's end.
out float vKey;    ///< Which boat this is.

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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount;
    float t = sceneTime, p = sceneProgress - 0.5, id = float( gl_InstanceID );
    vec3  q = attrA.xyz, n = attrB.xyz, local = attrA.xyz, h = dice( id + 2.2 ), eye, look, up = vec3( 0.0, 1.0, 0.0 );
    // The net waves: more towards its end.
    float back = smoothstep( 0.12, -0.46, q.z );
    q.xy += back * back
            * vec2( 0.045 * sin( 0.34 * time + 7.0 * q.z + 6.28 * h.x ) + 0.02 * sin( 0.55 * time + 15.0 * q.z ),
                    0.040 * cos( 0.29 * time + 6.0 * q.z + 6.28 * h.y ) );
    q.xy *= 1.0 + 0.035 * back * sin( 0.5 * time + 11.0 * q.z );
    vec3 at = vec3( 0.0 );
    if ( id > 0.5 ) // the others, in a wide line abreast, a little apart in height
    {
        float row = floor( ( id + 1.0 ) * 0.5 ), side = mod( id, 2.0 ) < 0.5 ? -1.0 : 1.0,
              wide = 74.0 * ( 1.0 + 0.4 / float( meshInstances ) );
        at = vec3( side * ( wide * row + 16.0 * h.x ), 34.0 * ( h.y - 0.45 ), -46.0 * row + 60.0 * ( h.z - 0.5 ) );
    }
    at += vec3( 2.5 * sin( 0.05 * time + 6.28 * h.x ), 1.8 * sin( 0.061 * time + 6.28 * h.y ),
                5.0 * sin( 0.037 * time + 6.28 * h.z ) );
    vec3 w = q * 130.0 + at;
    if ( viewP > 1.5 ) // over them, from astern
    {
        eye = vec3( 36.0 - 30.0 * p, 58.0 - 12.0 * p, -104.0 + 30.0 * p );
        look = normalize( vec3( -4.0, -4.0, 18.0 ) - eye );
    }
    else if ( viewP > 0.5 ) // in the net
    {
        eye = vec3( 3.5 * sin( 0.06 * time ), -3.0 + 2.5 * sin( 0.049 * time ), -16.0 + 12.0 * p );
        look = normalize( vec3( 0.07 * sin( 0.05 * time ), 0.05, 1.0 ) );
        up = normalize( vec3( 0.12 * sin( 0.043 * time ), 1.0, 0.0 ) );
    }
    else // before the bow, to one side; the mouth of the net gapes behind it
    {
        float a = 0.62 - 0.30 * p;
        eye = vec3( 66.0 * sin( a ), 13.0 - 8.0 * p, 34.0 + 58.0 * cos( a ) );
        look = normalize( vec3( 2.0, 0.0, 14.0 ) - eye );
    }
    vCatch = ( q - vec3( 0.0, 0.0, -0.36 ) ) * 130.0 + vec3( 0.0 );
    vKey = id;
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
