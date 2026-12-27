#version 330 core
/*****************************************************************************\
 *                              MethaneSide.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of MethaneSide.frag: the hall behind the wall, and those who live in it.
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

out vec2  vUV;     ///< Material texture coordinate.
out vec3  vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
out vec3  vPos;    ///< Position relative to the camera, along the world's axes.
out vec3  vLocal;  ///< Position in the model's own frame.
out vec3  vWorld;  ///< Position in the scene, tens of metres.
out float vPart;   ///< 0 the sky, 1 the first model, 2 the second.
out float vBody;   ///< 1 on the body of one of them, 0 on the ribbons.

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

const float Long = 30.0; ///< Length of the piece of hall (Tools/shipyard/nights.py, FOG), tens of metres.

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount, second = gl_VertexID >= meshVertexCount;
    float t = sceneTime, i = float( gl_InstanceID ), cell;
    vec3  n = attrB.xyz, q, w, eye, look, up = vec3( 0.0, 1.0, 0.0 );
    vBody = 0.0;
    if ( second )
    {
        q = piece( attrA.xyz, 2.0, cell ) * 4.2;
        float who = i * 8.0 + floor( cell + 0.5 );
        vec3  a = dice( who + 0.5 ), b = dice( who + 70.5 );
        vBody = smoothstep( 0.30, 0.75, q.z );
        // The ribbons trail: a wave runs back along them, wider the further it comes.
        float back = max( 0.9 - q.z, 0.0 ), swim = 0.10 * back * back;
        q.xy += swim * vec2( sin( 1.9 * back - 0.80 * t + 6.28 * a.x ), cos( 1.6 * back - 0.67 * t + 6.28 * a.y ) );
        q.xy *= 1.0 + 0.07 * sin( 0.80 * t + 6.28 * a.x ) * vBody; // they breathe
        float way = b.z > 0.5 ? 1.0 : -1.0, r = 1.2 + 4.6 * a.z, u = 6.2831853 * a.y + 0.035 * way * t;
        q = turnAbout( q, vec3( 0.0, 0.0, 1.0 ), 0.10 * t * way + 6.28 * b.y );
        n = turnAbout( n, vec3( 0.0, 0.0, 1.0 ), 0.10 * t * way + 6.28 * b.y );
        q.xz *= way;
        n.xz *= way;
        w = 0.75 * ( 0.7 + 0.7 * b.x ) * q
            + vec3( 1.15 * r * cos( u ), r * sin( u ),
                    mod( 96.0 * a.x + way * ( 0.45 + 0.35 * b.x ) * t, 96.0 ) - 4.0 );
    }
    else
    {
        q = attrA.xyz;
        w = q * 100.0 + vec3( 0.0, 0.0, Long * i );
    }
    if ( viewP > 1.5 ) // low, up among the nests
    {
        eye = vec3( 4.0, -5.2, 6.0 + 0.45 * t );
        look = normalize( vec3( -0.26, 0.40, 1.0 ) );
    }
    else if ( viewP > 0.5 ) // out of the traders' cart, through its pane
    {
        eye = vec3( -5.6, 0.5, 4.0 + 0.50 * t );
        look = normalize( vec3( 0.52, -0.05, 1.0 ) );
    }
    else // down the middle
    {
        eye = vec3( 0.4, 0.6, 3.0 + 0.60 * t );
        look = normalize( vec3( 0.04, -0.03, 1.0 ) );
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
    vWorld = w;
    vLocal = q;
    vPart = sky ? 0.0 : second ? 2.0
                               : 1.0;
}
