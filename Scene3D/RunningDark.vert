#version 330 core
/*****************************************************************************\
 *                              RunningDark.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of RunningDark.frag: the camera's path and where the craft stand (see there).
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

/**  Takes a piece out of a kit (Tools/shipyard/kits.py): which cell of the raster this vertex lies in, and where in
 * it.
 *
 * @param p     Position in the file. (in)
 * @param n     Cells along each edge of the raster. (in)
 * @param cell  The number of the piece, x fastest. (out)
 *
 * @return
 *   The place in its cell, -0.5 .. 0.5.
 **/
vec3 piece( vec3 p, float n, out float cell )
{
    vec3 g = ( vec3( -p.x, p.yz ) + 0.5 ) * n, id = clamp( floor( g ), 0.0, n - 1.0 ); // the files are mirrored in x
    cell = id.x + n * ( id.y + n * id.z );
    vec3 q = g - id - 0.5;
    return vec3( -q.x, q.yz );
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

/**  Where a ship of the convoy is.
 *
 * @param i  Its number, 0 the first. (in)
 *
 * @return
 *   Its place; they go along z, one behind the other, none quite in line.
 **/
vec3 berth( float i )
{
    vec3  h = dice( i + 2.3 ), g = dice( i + 40.9 );
    float side = mod( i, 2.0 ) < 0.5 ? -1.0 : 1.0;
    vec3  at = vec3( side * ( 20.0 + 34.0 * h.x ), ( h.y - 0.5 ) * 46.0, 560.0 - 27.0 * i + 9.0 * ( h.z - 0.5 ) );
    return at
           + vec3( 2.2 * sin( 0.041 * time + 6.28 * g.x ), 1.6 * sin( 0.035 * time + 6.28 * g.y ),
                   4.5 * sin( 0.027 * time + 6.28 * g.z ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount;
    float t = sceneTime, p = sceneProgress - 0.5, cell;
    vec3  q = piece( attrA.xyz, 2.0, cell ), n = attrB.xyz, local = q, eye, look, up = vec3( 0.0, 1.0, 0.0 );
    vKey = mod( cell * 3.0, 8.0 ) + 8.0 * float( gl_InstanceID );
    vec3  h = dice( vKey + 7.9 );
    float roll = 0.8 * ( h.x - 0.5 ) + 0.06 * sin( 0.05 * time + 6.28 * h.y ),
          yaw = 0.05 * sin( 0.04 * time + 6.28 * h.z );
    q = turnAbout( turnAbout( q, vec3( 0.0, 0.0, 1.0 ), roll ), up, yaw );
    n = turnAbout( turnAbout( n, vec3( 0.0, 0.0, 1.0 ), roll ), up, yaw );
    vec3 w = berth( vKey ) + q * 62.0;
    if ( viewP > 1.5 ) // the last one's wake
    {
        eye = vec3( 6.0 + 4.0 * sin( 0.04 * time ), 20.0 + 5.0 * p, -170.0 + 46.0 * p + 0.90 * t );
        look = normalize( vec3( -0.10, -0.07, 1.0 ) );
    }
    else if ( viewP > 0.5 ) // from the side, a little below
    {
        eye = vec3( 158.0 - 10.0 * p, -30.0, 60.0 + 120.0 * p + 1.7 * t );
        look = normalize( vec3( -0.86, 0.11, 0.50 + 0.04 * sin( 0.03 * time ) ) );
        up = normalize( vec3( 0.05, 1.0, 0.08 ) );
    }
    else // among them
    {
        eye = vec3( 3.0 * sin( 0.05 * time ), 4.0 + 3.0 * sin( 0.041 * time + 1.0 ), 30.0 + 90.0 * p + 1.5 * t );
        look = normalize( vec3( -0.16 + 0.10 * sin( 0.033 * time ), 0.05, 1.0 ) );
        up = normalize( vec3( -0.12, 1.0, 0.0 ) );
    }
    if ( gl_InstanceID >= meshInstances )
        w = eye - look * 50.0;
    vEye = eye;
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
