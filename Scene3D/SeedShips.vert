#version 330 core
/*****************************************************************************\
 *                              SeedShips.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of SeedShips.frag: seeds with crowns of down leave a world (see there).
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
    float t = sceneTime, cell;
    vec3  eye = vec3( 0.0 ), look = vec3( 0.0, 0.0, 1.0 ), up = vec3( 0.0, 1.0, 0.0 );
    vec3  q = piece( attrA.xyz, 3.0, cell ) * 4.4, n = attrB.xyz, w;
    int   who = gl_InstanceID * 27 + int( cell + 0.5 );
    vec3  h = dice( float( who ) + 0.5 ), g = dice( float( who ) + 2100.5 );
    // From the world's edge, far off and low, past the camera and out over it, on a fan of straight ways.
    vec3 from = vec3( -40.0, -62.0, 420.0 ), to = vec3( 60.0, 46.0, -30.0 );
    if ( viewP > 1.5 )
    {
        from = vec3( 120.0, 70.0, 420.0 );
        to = vec3( -46.0, -50.0, -26.0 );
    }
    else if ( viewP > 0.5 )
    {
        from = vec3( -190.0, -30.0, 230.0 );
        to = vec3( 170.0, 40.0, 70.0 );
    }
    float u = fract( h.x + ( 0.75 + 0.5 * h.y ) * 0.0125 * t );
    vec2  r = 2.0 * vec2( h.z, g.x ) - 1.0;
    r *= 0.30 + 0.70 * abs( r ); // thicker in the middle of the stream
    vec3 d = normalize( to - from ), x = normalize( cross( up, d ) ), y = cross( d, x );
    vec3 c = mix( from, to, u ) + ( x * r.x + y * r.y ) * mix( 26.0, 96.0, u );
    d = normalize( d + 0.16 * ( x * r.x + y * r.y ) );
    // The crown goes first, the seed hangs after it; it turns as it goes.
    float a = ( 0.10 + 0.14 * g.y ) * t + 6.28 * g.z, wag = 0.16 * sin( 0.23 * t + 6.28 * g.x );
    vec3  top = normalize( d + wag * x + 0.4 * ( g - 0.5 ) ), s = normalize( cross( top, vec3( 0.31, 0.12, 0.94 ) ) );
    mat3  m = mat3( cos( a ) * s + sin( a ) * cross( top, s ), top,
                    cross( cos( a ) * s + sin( a ) * cross( top, s ), top ) );
    w = m * q * ( 0.9 + 0.9 * g.y ) * smoothstep( 0.0, 0.10, u ) * smoothstep( 1.0, 0.92, u ) + c;
    n = m * n;
    if ( sky )
    {
        w = eye + attrA.xyz * ( gl_InstanceID == 0 ? 1.0 : 0.0 ); // one sky for all the instances
        n = q = vec3( 0.0 );
    }
    gl_Position = project( w, eye, look, up );
    if ( sky )
        gl_Position.z = gl_Position.w * 0.999999;

    vUV = vec2( attrA.w, attrB.w );
    vNormal = n; // not normalised: its length is the shade (MeshImport.cpp)
    vPos = w - eye;
    vLamp = float( who );
    vPart = sky ? 0.0 : 1.0;
}
