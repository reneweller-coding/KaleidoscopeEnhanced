#version 330 core
/*****************************************************************************\
 *                              StarRailway.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of StarRailway.frag: the camera's path and where the craft stand (see there).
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
out float vHead;   ///< Where the engine's nose is, metres along the line.
out float vAlong;  ///< Metres behind the engine's nose.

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

/**  The line's course.
 *
 * @param s  Metres along it. (in)
 *
 * @return
 *   The place of the rails there: long bends to both sides, long hills, all of it waves without a corner.
 **/
vec3 course( float s )
{
    return vec3( 62.0 * sin( 0.0055 * s ) + 15.0 * sin( 0.0137 * s + 1.0 ),
                 26.0 * sin( 0.0071 * s + 2.1 ) + 6.0 * sin( 0.019 * s ), s );
}

/**  Lays a point of a straight piece along the line.
 *
 * @param s  Metres along the line. (in)
 * @param q  Beside it (x), above it (y). (in)
 * @param n  Direction to be turned with it. (inout) (in,out)
 *
 * @return
 *   The place in the world; the line leans into its bends.
 **/
vec3 laid( float s, vec2 q, inout vec3 n )
{
    vec3  ahead = normalize( course( s + 2.0 ) - course( s - 2.0 ) );
    float bend = -62.0 * 0.0055 * 0.0055 * sin( 0.0055 * s ) - 15.0 * 0.0137 * 0.0137 * sin( 0.0137 * s + 1.0 );
    vec3  side = normalize( cross( vec3( 44.0 * bend, 1.0, 0.0 ), ahead ) ), up = cross( ahead, side );
    n = side * n.x + up * n.y + ahead * n.z;
    return course( s ) + side * q.x + up * q.y;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount;
    bool  second = gl_VertexID >= meshVertexCount, here = !second || gl_InstanceID == 0;
    float t = sceneTime, p = sceneProgress - 0.5,
          head = 900.0 + ( viewP > 0.5 && viewP < 1.5 ? 13.0 : 20.0 ) * time; // where the engine's nose is
    vec3  n = attrB.xyz, w, local, eye, look, up = vec3( 0.0, 1.0, 0.0 ), none = vec3( 0.0 );
    if ( viewP > 1.5 ) // the whole of it, from the side
    {
        eye = course( head - 60.0 ) * vec3( 0.35, 0.35, 1.0 )
              + vec3( 84.0 - 20.0 * p, 20.0 - 14.0 * p, 92.0 - 170.0 * p );
        look = normalize( course( head - 95.0 ) + vec3( 0.0, 4.0, 0.0 ) - eye );
    }
    else if ( viewP > 0.5 ) // on the roof, some way behind the engine
    {
        float s = head - 118.0 + 26.0 * p;
        eye = laid( s, vec2( -2.1, 6.2 ), none );
        look = normalize( course( s + 105.0 ) + vec3( 3.0 * sin( 0.05 * time ), 5.0, 0.0 ) - eye );
        vec3 lean = vec3( 0.0, 1.0, 0.0 );
        laid( s, vec2( 0.0 ), lean );
        up = normalize( lean + vec3( 0.0, 1.0, 0.0 ) );
    }
    else // beside it: first the engine, then window after window
    {
        float s = head + 34.0 - 150.0 * ( p + 0.5 );
        eye = course( s ) + vec3( -27.0 - 9.0 * p, 7.0 + 5.0 * sin( 0.045 * time ), 0.0 );
        look = normalize( course( s - 62.0 ) + vec3( 0.0, 4.0, 0.0 ) - eye );
    }
    if ( second )
    {
        float s = head - 150.0 + 300.0 * attrA.z;
        w = laid( s, attrA.xy * 300.0, n );
        local = vec3( attrA.xy * 300.0, attrA.z );
    }
    else // the pieces ahead of the train and behind it
    {
        float k = floor( head / 80.0 ) - floor( 0.36 * float( meshInstances ) ) + float( gl_InstanceID ),
              s = ( k + 0.5 + attrA.z ) * 80.0;
        vec3  h = dice( k + 3.7 ), q = attrA.xyz * 80.0;
        if ( q.y < -28.0 ) // the rock: every one of its own size, turned its own way
        {
            q.xz *= 0.8 + 1.3 * h.x * h.x;
            float a = 6.28 * h.y;
            q.xz = mat2( cos( a ), sin( a ), -sin( a ), cos( a ) ) * q.xz;
            n.xz = mat2( cos( a ), sin( a ), -sin( a ), cos( a ) ) * n.xz;
            s = ( k + 0.5 ) * 80.0 + q.z;
        }
        q.y -= 34.0 * h.z * smoothstep( 6.0, 20.0, -q.y ); // and its mast of its own height
        w = laid( s, q.xy, n );
        local = vec3( q.xy, s );
    }
    vHead = head;
    vAlong = second ? 150.0 + 300.0 * local.z : head - local.z; // metres behind the engine's nose (the train: before
                                                                // its end)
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
