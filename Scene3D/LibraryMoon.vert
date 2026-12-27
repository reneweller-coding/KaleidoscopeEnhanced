#version 330 core
/*****************************************************************************\
 *                              LibraryMoon.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of LibraryMoon.frag: the moon that turns, and the readers' boats before its shelves.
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount, second = gl_VertexID >= meshVertexCount;
    float t = sceneTime, i = float( gl_InstanceID ), cell,
          a = 3.14159265 + ( viewP < 0.5 ? 0.30 - 0.0075 * t : 0.06 - 0.0030 * t );
    vec3  n = attrB.xyz, q, w, eye, look, up = vec3( 0.0, 1.0, 0.0 );
    if ( second )
    {
        // Boats go up and down before the shelves, each on its own line, always the same way.
        q = piece( attrA.xyz, 3.0, cell ) * 2.3;
        float who = i * 27.0 + floor( cell + 0.5 );
        vec3  r = dice( who + 0.5 ), b = dice( who + 60.5 );
        float side = b.x > 0.5 ? 1.0 : -1.0, way = b.y > 0.5 ? 1.0 : -1.0, far_ = 14.0 + 40.0 * r.x,
              off = 0.62 - 0.44 * r.z;
        float high = mod( 104.0 * r.y + way * ( 0.8 + 0.6 * b.z ) * t, 104.0 ) - 52.0;
        w = vec3( side * far_ * sin( off ), high, far_ * cos( off ) );
        q *= smoothstep( 52.0, 47.0, abs( high ) ) * step( length( w ), 61.0 );
        q = turnAbout( q, vec3( 0.0, 1.0, 0.0 ), 6.28 * r.z + 0.05 * way * t );
        n = turnAbout( n, vec3( 0.0, 1.0, 0.0 ), 6.28 * r.z + 0.05 * way * t );
        w = turnAbout( w + q, vec3( 0.0, 1.0, 0.0 ), a );
        n = turnAbout( n, vec3( 0.0, 1.0, 0.0 ), a );
    }
    else
    {
        q = attrA.xyz;
        w = turnAbout( q * 130.0, vec3( 0.0, 1.0, 0.0 ), a );
        n = turnAbout( n, vec3( 0.0, 1.0, 0.0 ), a );
        if ( gl_InstanceID > 0 )
            w = vec3( 0.0, -1e5, 0.0 );
    }
    if ( viewP > 1.5 ) // up along the stair
    {
        eye = vec3( 5.0, -50.0 + 0.32 * t, -25.0 );
        look = normalize( vec3( -0.10, 1.0, 0.44 ) );
        up = vec3( 0.0, 0.0, -1.0 );
    }
    else if ( viewP > 0.5 ) // before a wall of it
    {
        eye = vec3( -4.0, -32.0 + 0.38 * t, -56.0 );
        look = normalize( vec3( 0.60, 0.16, 1.0 ) );
    }
    else // the moon, cut open
    {
        eye = vec3( -30.0 + 0.25 * t, 16.0, -168.0 );
        look = normalize( vec3( 0.06, -0.07, 1.0 ) );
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
