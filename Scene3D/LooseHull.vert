#version 330 core
/*****************************************************************************\
 *                              LooseHull.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of LooseHull.frag: twenty-seven blocks of a hull, drawn apart and together, and the modules between
 * them.
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Position of the vertex (xyz) and its texture u (w).
in vec4 attrB; ///< Normal (xyz; its length is the shade) and texture v (w).

uniform mat4  projM;            ///< Projection matrix.
uniform float eyeOff;           ///< Stereo eye offset (0 in mono).
uniform float sceneTime;        ///< Seconds since this activation (starts at 0).
uniform int   meshVertexCount;  ///< Vertices of the first model.
uniform int   meshInstances;    ///< Number of instances the scene draws (the entry's instances).
uniform int   mesh2VertexCount; ///< First vertex of the sky shell (the second model's run ends here).

uniform float viewP; ///< Which of the scene's camera places (see the file description of the .frag).

out vec2      vUV;     ///< Material texture coordinate.
out vec3      vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
out vec3      vPos;    ///< Position relative to the camera, along the world's axes.
out float     vPart;   ///< 0 the sky, 1 the first model, 2 the second.
out float     vLamp;   ///< Factor for the piece's own lamps.
flat out vec3 vEye;    ///< The camera's place, the hull's middle the origin.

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

/**  How far the blocks stand apart just now.
 *
 * @return
 *   0 closed up, 1 as far as they go.
 **/
float apart()
{
    return 0.5 - 0.5 * cos( 0.075 * sceneTime + 0.9 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount, second = gl_VertexID >= meshVertexCount;
    float t = sceneTime, cell, far_ = apart(), lamp;
    vec3  n = attrB.xyz, q, w, eye, look, up = vec3( 0.0, 1.0, 0.0 );
    if ( second ) // the modules: streams of them run along the lanes between the blocks
    {
        q = piece( attrA.xyz, 3.0, cell ) * 3.4;
        int   who = gl_InstanceID * 27 + int( cell + 0.5 ), lane = who % 6;
        vec3  h = dice( float( who ) + 0.5 );
        float way = lane / 2 == 1 ? -1.0 : 1.0, z = mod( 960.0 * h.x + ( 9.0 + 3.0 * h.y ) * t, 960.0 ) - 480.0;
        if ( way < 0.0 )
        {
            q.xz = -q.xz;
            n.xz = -n.xz;
        }
        float x = ( lane % 2 == 0 ? -0.5 : 0.5 ) * mix( 97.0, 124.0, far_ ) + 4.5 * way + 5.0 * ( h.z - 0.5 );
        float y = ( lane / 2 == 2 ? 62.0 : 8.0 ) + 16.0 * h.y + 2.0 * sin( 0.3 * t + 6.28 * h.z );
        w = q * 1.7 + vec3( x, y, way * z );
        lamp = float( who );
    }
    else
    {
        q = piece( attrA.xyz, 3.0, cell ) * 100.0;
        int  who = int( cell + 0.5 );
        vec3 h = dice( float( who ) + 0.5 ) - 0.5;
        vec2 at = vec2( float( who % 3 ) - 1.0, float( who / 3 ) - 4.0 );
        // Each goes its own way a little and leans; nothing touches, nothing is made fast.
        float a = 0.10 * far_ * h.x + 0.012 * sin( 0.11 * t + 9.0 * h.y );
        w = turnAbout( q, normalize( vec3( h.y, 0.2, h.z ) ), a );
        n = turnAbout( n, normalize( vec3( h.y, 0.2, h.z ) ), a );
        w += vec3( at.x * mix( 97.0, 124.0, far_ ),
                   far_ * ( 46.0 * h.x + 14.0 * at.x * at.x ) + 1.5 * sin( 0.13 * t + 11.0 * h.z ),
                   at.y * mix( 100.0, 121.0, far_ ) );
        if ( gl_InstanceID > 0 )
            w = vec3( 0.0, 1e5, 0.0 );
        lamp = float( who );
    }
    if ( viewP > 1.5 ) // along the lane between two rows
    {
        eye = vec3( 56.0, 24.0, -470.0 + 2.4 * t );
        look = normalize( vec3( -0.10, -0.02, 1.0 ) );
    }
    else if ( viewP > 0.5 ) // over the roofs
    {
        eye = vec3( -210.0 + 0.8 * t, 118.0, -330.0 + 1.9 * t );
        look = normalize( vec3( 0.62, -0.38, 1.0 ) );
    }
    else // the whole of her
    {
        eye = vec3( 640.0 - 1.6 * t, 190.0, -640.0 );
        look = normalize( vec3( -0.80, -0.25, 0.86 ) );
    }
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
    vLamp = lamp;
    vPart = sky ? 0.0 : second ? 2.0
                               : 1.0;
    vEye = eye;
}
