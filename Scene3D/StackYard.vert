#version 330 core
/*****************************************************************************\
 *                              StackYard.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of StackYard.frag: the camera's path and where everything stands (see there).
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Position of the vertex (xyz) and its texture u (w).
in vec4 attrB; ///< Normal (xyz; its length is the shade) and texture v (w).

uniform mat4  projM;            ///< Projection matrix.
uniform float eyeOff;           ///< Stereo eye offset (0 in mono).
uniform float sceneTime;        ///< Seconds since this activation (starts at 0).
uniform int   meshInstances;    ///< Number of instances the scene draws (the entry's instances).
uniform int   mesh2VertexCount; ///< First vertex of the sky shell (the second model's run ends here).

uniform float viewP; ///< Which of the scene's camera places (see the file description of the .frag).

out vec2  vUV;     ///< Material texture coordinate.
out vec3  vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
out vec3  vPos;    ///< Position relative to the camera, along the world's axes.
out vec3  vLocal;  ///< Position in the model's own frame.
out float vPart;   ///< 0 the sky, 1 the first model, 2 the second.
out float vLamp;   ///< Factor for the piece's own lamps.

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

const vec3 Stack = vec3( 10.8, 27.0, 45.6 ); ///< A rack's size, tens of metres (Tools/shipyard/yonder.py, stack_block).
const vec3 Step = vec3( 25.8, 36.0, 51.6 );  ///< From one rack to the next.

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount;
    float t = sceneTime, lamp = 1.0;
    ivec3 many = viewP > 1.5 ? ivec3( 4, 3, 6 ) : viewP > 0.5 ? ivec3( 7, 1, 8 )
                                                              : ivec3( 4, 2, 7 ); // how the racks are laid out
    int   i = gl_InstanceID, count = many.x * many.y * many.z;
    ivec3 c = ivec3( i % many.x, ( i / many.x ) % many.y, i / ( many.x * many.y ) );
    vec3  n = attrB.xyz, eye, look, up = vec3( 0.0, 1.0, 0.0 );
    // The file holds four pieces side by side: the rack, a gantry, its trolley, a lighter.
    float k = floor( 0.5 - attrA.x );
    vec3  q = vec3( attrA.x + k, attrA.yz ) * 100.0, w = q;
    if ( viewP > 1.5 ) // slantwise down between the levels
    {
        eye = vec3( -9.0 + 0.05 * t, 113.0, 1.10 * t );
        look = normalize( vec3( 0.16, -0.62, 1.0 ) );
    }
    else if ( viewP > 0.5 ) // over the yard
    {
        eye = vec3( -64.0 + 0.22 * t, 78.0, 1.25 * t );
        look = normalize( vec3( 0.42, -0.36, 1.0 ) );
    }
    else // along a lane, between two levels
    {
        eye = vec3( 1.6, 3.4, 1.45 * t );
        look = normalize( vec3( -0.10, 0.09, 1.0 ) );
    }
    // The rows go on for ever: a rack that lies behind the camera comes again at the far end, out of the haze.
    float deep = Step.z * float( many.z ), z = ( float( c.z ) + 0.5 ) * Step.z;
    z += deep * ceil( ( eye.z - 0.9 * Step.z - z ) / deep );
    float row = floor( z / Step.z );
    vec3  rack = vec3( ( float( c.x ) - 0.5 * float( many.x - 1 ) ) * Step.x, float( c.y ) * Step.y, z );
    vec3  h = dice( float( c.x ) * 7.0 + float( c.y ) * 41.0 + mod( row, 64.0 ) * 113.0 + 5.3 );
    float turned = h.x > 0.5 ? 1.0 : -1.0; // half the racks stand the other way round
    if ( k < 0.5 )
    {
        q.xz *= turned;
        w = vec3( turned * w.x, w.y, turned * w.z );
        n.xz *= turned;
    }
    else if ( k < 2.5 ) // the gantry on its rails along the lane, the trolley across it
    {
        float go = 0.36 * Step.z * sin( 0.055 * sceneTime + 6.2831853 * h.y );
        w += vec3( 0.5 * Step.x, 0.5 * Stack.y + 1.5, go );
        if ( k > 1.5 )
            w.x += 4.6 * sin( 0.075 * sceneTime + 6.2831853 * h.z );
    }
    else // a lighter in the lane, up on the one side, down on the other
    {
        float way = c.x % 2 == 0 ? 1.0 : -1.0;
        w.xz *= way;
        n.xz *= way;
        z = ( float( c.z ) + h.y ) * Step.z + way * 1.15 * sceneTime;
        z += deep * ceil( ( eye.z - 0.9 * Step.z - z ) / deep );
        w += vec3( 0.5 * Step.x + way * 4.2, -5.5 + 4.0 * float( c.y % 2 ), z - rack.z );
    }
    w += rack;
    lamp = fract( h.z * 7.31 + 0.13 * k );
    if ( i >= count )
        w = eye - look * 50.0;
    if ( sky )
    {
        w = eye + attrA.xyz * ( gl_InstanceID == 0 ? 1.0 : 0.0 ); // one sky for all the instances
        n = q = vec3( 0.0 );
        k = -1.0;
    }
    gl_Position = project( w, eye, look, up );
    if ( sky )
        gl_Position.z = gl_Position.w * 0.999999;

    vUV = vec2( attrA.w, attrB.w );
    vNormal = n; // not normalised: its length is the shade (MeshImport.cpp)
    vPos = w - eye;
    vLocal = q;
    vLamp = lamp;
    vPart = k + 1.0;
}
