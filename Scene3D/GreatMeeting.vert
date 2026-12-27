#version 330 core
/*****************************************************************************\
 *                              GreatMeeting.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of GreatMeeting.frag: fifty-four hulls on three rounds about nothing at all (see there).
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

/**  The frame of a craft that heads somewhere.
 *
 * @param d   Where its nose points (unit). (in)
 * @param up  Which way its top points, roughly. (in)
 *
 * @return
 *   Its right, its top and its nose as the columns of a matrix.
 **/
mat3 heading( vec3 d, vec3 up )
{
    vec3 x = normalize( cross( up, d ) );
    return mat3( x, cross( d, x ), d );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount;
    float t = sceneTime, cell;
    vec3  q = piece( attrA.xyz, 3.0, cell ) * 100.0, n = attrB.xyz, w, eye, look, up = vec3( 0.0, 1.0, 0.0 );
    int   who = gl_InstanceID * 27 + int( cell + 0.5 ), ring = who % 3;
    vec3  h = dice( float( who ) + 0.5 );
    float f = float( ring ),
          a = 6.2831853 * ( float( who / 3 ) + 0.25 * ( h.x - 0.5 ) ) / 18.0 + ( ring == 1 ? -0.011 : 0.013 ) * t;
    float r = 290.0 + 128.0 * f, size_ = 0.75 + 0.55 * h.y;
    vec3  o = vec3( r * sin( a ), ( f - 1.0 ) * 58.0 + 34.0 * ( h.z - 0.5 ), r * cos( a ) );
    vec3  in_ = normalize( vec3( -o.x, 0.0, -o.z ) ), side = cross( vec3( 0.0, 1.0, 0.0 ), in_ );
    // Half of them turn their bows to the middle, the others lie along the round.
    mat3 m = heading( h.x > 0.5 ? in_ : ring == 1 ? -side
                                                  : side,
                      up );
    w = m * q * size_ + o;
    n = m * n;
    if ( viewP > 1.5 ) // from the middle of the ring
    {
        float b = 0.4 + 0.008 * t;
        eye = vec3( 0.0, -14.0, 0.0 );
        look = normalize( vec3( sin( b ), 0.10, cos( b ) ) );
    }
    else if ( viewP > 0.5 ) // close behind one of the outer hulls
    {
        eye = vec3( -330.0 + 1.6 * t, 92.0, -690.0 );
        look = normalize( vec3( 0.42, -0.10, 1.0 ) );
    }
    else // from above
    {
        eye = vec3( -90.0 + 1.5 * t, 400.0, -900.0 );
        look = normalize( vec3( 0.06, -0.42, 1.0 ) );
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
    vLamp = float( who );
    vPart = sky ? 0.0 : 1.0;
}
