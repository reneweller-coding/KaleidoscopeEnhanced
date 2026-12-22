#version 330 core
/*****************************************************************************\
 *                            SolarSailArmada.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of SolarSailArmada.frag: the camera's path and where the craft stand (see there).
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Position of the vertex (xyz) and its texture u (w).
in vec4 attrB; ///< Normal (xyz; its length is the shade) and texture v (w).

uniform mat4  projM;            ///< Projection matrix.
uniform float eyeOff;           ///< Stereo eye offset (0 in mono).
uniform float time;             ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float sceneTime;        ///< Seconds since this activation (starts at 0).
uniform int   meshInstances;    ///< Number of instances the scene draws (the entry's instances).
uniform int   mesh2VertexCount; ///< First vertex of the sky shell (the second model's run ends here).

uniform float sizeP; ///< Size of the craft, 1 = as staged.
uniform float viewP; ///< Which of the scene's camera places (see the file description of the .frag).

out vec2  vUV;     ///< Material texture coordinate.
out vec3  vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
out vec3  vPos;    ///< Position relative to the camera, along the world's axes.
out vec3  vLocal;  ///< Position in the model's own frame.
out float vPart;   ///< 0 the sky, 1 the first model, 2 the second.
out float vShip;   ///< Which ship of the fleet.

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
    float id = float( gl_InstanceID );
    vec3  q = attrA.xyz, n = attrB.xyz, h = dice( id + 3.7 ), local = q;
    float len = 34.0 * ( sizeP > 0.01 ? sizeP : 1.0 ) * ( 0.85 + 0.35 * h.x );
    q.z += 0.012 * sin( 0.55 * time + 6.28 * h.y + 7.0 * length( q.xy ) ) * smoothstep( 0.06, 0.40, length( q.xy ) )
           * step( q.z, 0.04 );
    float roll = 6.2831853 * h.z + 0.05 * time * ( h.x > 0.5 ? 1.0 : -1.0 );
    // A long line in three files, slanting past the camera; every ship keeps its own small lead.
    float row = floor( id / 3.0 ), file = mod( id, 3.0 ) - 1.0;
    vec3  way = normalize( vec3( 0.86, 0.10, 0.50 ) ); // away from the sun
    vec3  at = vec3( 30.0, 13.0, 124.0 )
               + ( row - 0.5 * ( float( meshInstances ) / 3.0 - 1.0 ) ) * vec3( 35.0, 5.0, 27.0 )
               + file * vec3( -15.0, 32.0, 21.0 ) + ( h - 0.5 ) * vec3( 13.0, 9.0, 13.0 );
    at += way * ( 1.4 + 0.35 * h.y ) * ( sceneTime - 14.0 );
    vec3 ahead = normalize( way
                            + 0.16 * vec3( sin( 0.05 * time + 6.28 * h.x ), sin( 0.043 * time + 6.28 * h.y ), 0.0 ) );
    vec3 side = normalize( cross( vec3( 0.0, 1.0, 0.0 ), ahead ) ), top = cross( ahead, side );
    vec2 c = vec2( cos( roll ), sin( roll ) );
    vec3 r = vec3( c.x * q.x - c.y * q.y, c.y * q.x + c.x * q.y, q.z ),
         m = vec3( c.x * n.x - c.y * n.y, c.y * n.x + c.x * n.y, n.z );
    vec3 w = at + ( side * r.x + top * r.y + ahead * r.z ) * len;
    n = side * m.x + top * m.y + ahead * m.z;
    vShip = id;
    vec3  eye = vec3( 0.0 ), up = normalize( vec3( 0.07 * sin( 0.03 * time ), 1.0, 0.0 ) );
    float turn = ( viewP > 0.5 ? 0.86 : -0.42 ) + 0.10 * sin( 0.035 * time );
    if ( viewP > 0.5 ) // with the sun at our back: from between the files
        eye = vec3( -60.0, -12.0, 4.0 );
    vec3 look = normalize( vec3( sin( turn ), 0.04, cos( turn ) ) );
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
