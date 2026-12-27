#version 330 core
/*****************************************************************************\
 *                              BubbleBoats.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of BubbleBoats.frag: a small machine stands in each of the boats (see there).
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
uniform float tintP; ///< Hue of the nebula or the light, radians.

out vec2       vUV;     ///< Material texture coordinate.
out vec3       vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
out vec3       vPos;    ///< Position relative to the camera, along the world's axes.
out float      vPart;   ///< 0 the sky, 1 the first model, 2 the second.
flat out vec3  vEye;    ///< The camera's place; the lake lies at y = 0.
flat out vec3  vAura;   ///< The colour of this boat.
flat out float vImage;  ///< 1 for an image in the lake.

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

const int Boats = 12; ///< How many boats there are.

/**  Where a boat is.
 *
 * @param i  Which one. (in)
 *
 * @return
 *   Its middle, metres; it dips a little into the lake.
 **/
vec3 boat( int i )
{
    float f = float( i ), side = i % 2 == 0 ? 1.0 : -1.0, row = float( i / 2 );
    vec3 p = vec3( side * ( 4.6 + 3.4 * fract( f * 0.618 ) + 2.6 * row ) + 0.5 * sin( 0.13 * sceneTime + 1.7 * f ), 0.0,
                   13.0 + 8.0 * row + 3.0 * fract( f * 0.37 )
                       + 0.42 * sceneTime * ( 0.92 + 0.16 * fract( f * 0.77 ) ) );
    p.y = 0.95 + 0.10 * sin( 0.55 * sceneTime + 2.3 * f );
    return p;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount;
    float t = sceneTime, cell;
    vec3  eye = vec3( 0.0, 1.5, 0.40 * t ), look = normalize( vec3( 0.0, 0.10, 1.0 ) ), up = vec3( 0.0, 1.0, 0.0 );
    if ( viewP > 1.5 )
    {
        eye = vec3( -3.0, 6.0, 0.36 * t );
        look = normalize( vec3( 0.10, -0.10, 1.0 ) );
    }
    else if ( viewP > 0.5 )
    {
        eye = vec3( 1.5, 0.5, 0.38 * t + 3.0 );
        look = normalize( vec3( 0.06, 0.16, 1.0 ) );
    }
    vec3 q = piece( attrA.xyz, 3.0, cell ) * 0.8, n = attrB.xyz, w;
    int  who = gl_InstanceID * 27 + int( cell + 0.5 ), i = who % Boats, seat = who / Boats;
    bool image = who >= 2 * Boats;
    vec3 h = dice( float( who % ( 2 * Boats ) ) + 0.5 );
    if ( image )
        seat -= 2;
    vec3  axis = normalize( vec3( h.x - 0.5, 1.4, h.z - 0.5 ) );
    float spin = ( 0.2 + 0.2 * h.y ) * t + 6.28 * h.x;
    w = turnAbout( q, axis, spin ) * 1.15 + boat( i )
        + vec3( seat == 0 ? -0.42 : 0.42, 0.10 + 0.10 * sin( 0.6 * t + 6.28 * h.z ), 0.25 * ( h.y - 0.5 ) );
    n = turnAbout( n, axis, spin );
    vImage = 0.0;
    if ( image )
    {
        w.y = -w.y;
        n.y = -n.y;
        vImage = 1.0;
    }
    if ( who >= 4 * Boats )
        w = eye - look * 9.0;
    vAura = 0.5
            + 0.5
                  * cos( 6.2831853
                         * ( tintP / 6.2831853 + 0.40 * fract( float( i ) * 0.618 ) + vec3( 0.0, 0.33, 0.67 ) ) );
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
    vPart = sky ? 0.0 : 1.0;
    vEye = eye;
}
