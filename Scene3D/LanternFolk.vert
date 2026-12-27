#version 330 core
/*****************************************************************************\
 *                              LanternFolk.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of LanternFolk.frag: seven hundred paper ships rising (see there).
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
out vec3  vTint;   ///< What the paint is multiplied by.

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
    bool  sky = gl_VertexID >= mesh2VertexCount;
    float t = sceneTime, cell;
    vec3  eye = vec3( 0.0, 0.10 * t, 0.32 * t ), look = normalize( vec3( 0.0, 0.05, 1.0 ) ), up = vec3( 0.0, 1.0, 0.0 );
    if ( viewP > 1.5 ) // looking up the stream
        look = normalize( vec3( 0.05, 0.62, 1.0 ) );
    else if ( viewP > 0.5 ) // looking down on it
        look = normalize( vec3( 0.0, -0.52, 1.0 ) );
    vec3 q = piece( attrA.xyz, 3.0, cell ) * 4.8, n = attrB.xyz, w;
    int  who = gl_InstanceID * 27 + int( cell + 0.5 );
    vec3 h = dice( float( who ) + 0.5 ), g = dice( float( who ) + 1300.5 );
    // A box of air that goes with the camera; in it each rises at its own pace and comes in again far below, too small
    // to be seen there.
    const vec3 Room = vec3( 210.0, 190.0, 300.0 );
    float      rise = fract( h.y + ( 0.75 + 0.55 * g.x ) * t / Room.y );
    vec3       at = vec3( ( h.x - 0.5 ) * Room.x, ( rise - 0.5 ) * Room.y, 7.0 + h.z * h.z * Room.z );
    at.x += 2.2 * sin( 0.11 * t + 6.28 * g.y ) + 0.10 * at.z * sin( 6.28 * g.z );
    float grown_ = smoothstep( 0.0, 0.12, rise ) * smoothstep( 1.0, 0.88, rise );
    // They lean a little as the air moves them, and turn slowly.
    vec3  axis = normalize( vec3( g.x - 0.5, 0.0, g.y - 0.5 ) + 1e-4 );
    float lean = 0.10 * sin( 0.35 * t + 6.28 * g.z ), spin = ( 0.05 + 0.10 * g.x ) * t + 6.28 * h.x;
    q = turnAbout( turnAbout( q, up, spin ), axis, lean );
    n = turnAbout( turnAbout( n, up, spin ), axis, lean );
    w = q * ( 0.8 + 0.7 * g.z ) * grown_ + at + eye;
    // Five kinds of paper.
    float p = fract( float( who ) * 0.61803 );
    vTint = p < 0.34 ? vec3( 1.0, 0.36, 0.18 ) : p < 0.62 ? vec3( 1.0, 0.72, 0.34 )
                                             : p < 0.78   ? vec3( 1.0, 0.92, 0.78 )
                                             : p < 0.90   ? vec3( 0.42, 0.86, 0.70 )
                                                          : vec3( 0.52, 0.62, 1.0 );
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
