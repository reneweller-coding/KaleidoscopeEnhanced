#version 330 core
/*****************************************************************************\
 *                              BrokenWheel.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of BrokenWheel.frag: the camera's path and where the craft stand (see there).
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
uniform int   meshVertexCount;  ///< Vertices of the first model.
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount;
    bool  second = gl_VertexID >= meshVertexCount, here = second ? gl_InstanceID == 0 : gl_InstanceID < meshInstances;
    float t = sceneTime, p = sceneProgress - 0.5;
    vec3  n = attrB.xyz, local = attrA.xyz, w = vec3( 0.0 ), eye, look, up = vec3( 0.0, 1.0, 0.0 ); // 8.7 metres to the
                                                                                                    // unit, the wheel
                                                                                                    // lies flat
    vKey = 0.0;
    if ( viewP > 1.5 ) // behind those who wait
    {
        float a = -0.70 + 0.10 * p + 0.0034 * t;
        eye = vec3( 288.0 * cos( a ), 62.0 - 14.0 * p, 288.0 * sin( a ) );
        look = normalize( vec3( 26.0, 2.0, 24.0 ) - eye );
        up = normalize( vec3( 0.10, 1.0, 0.06 ) );
    }
    else if ( viewP > 0.5 ) // in the gap
    {
        eye = vec3( -84.0 - 10.0 * p, 13.0 - 10.0 * p, 56.0 - 0.22 * t );
        look = normalize( vec3( -20.0, 1.0, 88.0 ) - eye );
        up = normalize( vec3( -0.16, 1.0, 0.0 ) );
    }
    else // the whole of it
    {
        float a = 1.10 - 0.16 * p - 0.0052 * t;
        eye = vec3( cos( a ), 0.62, sin( a ) ) * ( 196.0 - 34.0 * p );
        look = normalize( vec3( -6.0, -5.0, 0.0 ) - eye );
        up = normalize( vec3( 0.13, 1.0, 0.0 ) );
    }
    if ( second )
        w = attrA.xyz * 228.0 + vec3( 0.0, 11.7, 0.0 ); // its wheel's middle at the origin
    else
    {
        float cell;
        vec3  q = piece( attrA.xyz, 2.0, cell );
        vKey = cell + 8.0 * float( gl_InstanceID );
        vec3 h = dice( vKey + 3.7 ), g = dice( vKey + 57.1 );
        // Round the half that has light, in two rows and a crowd behind them, and all of them creep nearer.
        float a = -0.70 + 2.5 * ( h.x - 0.5 ),
              r = 132.0 + 96.0 * g.x * g.x + 5.0 * sin( 0.021 * time + 6.28 * h.y ) - 0.06 * t;
        vec3  at = vec3( r * cos( a ), ( h.y - 0.5 ) * ( 46.0 + 0.5 * ( r - 130.0 ) ), r * sin( a ) );
        vec3  f = normalize( vec3( -at.x, -0.6 * at.y, -at.z ) + 60.0 * ( g - 0.5 ) ),
              s = normalize( cross( vec3( 0.0, 1.0, 0.0 ), f ) ), u = cross( f, s );
        float roll = 6.28 * h.z + 0.05 * sin( 0.05 * time + 6.28 * g.z ), c = cos( roll ), i = sin( roll );
        q.xy = vec2( c * q.x - i * q.y, i * q.x + c * q.y );
        n.xy = vec2( c * n.x - i * n.y, i * n.x + c * n.y );
        w = at + ( s * q.x + u * q.y + f * q.z ) * 58.0;
        n = s * n.x + u * n.y + f * n.z;
        local = q;
    }
    vEye = eye;
    if ( !here )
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
    vPart = sky ? 0.0 : gl_VertexID >= meshVertexCount ? 2.0
                                                       : 1.0;
}
