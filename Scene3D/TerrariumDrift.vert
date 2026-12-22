#version 330 core
/*****************************************************************************\
 *                            TerrariumDrift.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of TerrariumDrift.frag: the camera's path and where the craft stand (see there).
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
uniform int   meshInstances;    ///< Number of instances the scene draws (the entry's instances).
uniform int   mesh2VertexCount; ///< First vertex of the sky shell (the second model's run ends here).

uniform float viewP;  ///< Which of the scene's camera places (see the file description of the .frag).
uniform float firstP; ///< Which of the eight stands nearest to the camera, 0..7.

out vec2  vUV;     ///< Material texture coordinate.
out vec3  vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
out vec3  vPos;    ///< Position relative to the camera, along the world's axes.
out vec3  vLocal;  ///< Position in the model's own frame.
out float vPart;   ///< 0 the sky, 1 the first model, 2 the second.
out vec3  vMid;    ///< The garden's middle, from the camera.
out vec3  vLean;   ///< Which way is up in it.
out float vKey;    ///< Which garden this is.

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
    float t = sceneTime, p = sceneProgress - 0.5, cell;
    vec3  q = piece( attrA.xyz, 2.0, cell ) * 24.0; // metres from the garden's middle
    float key = cell + 8.0 * float( gl_InstanceID ),
          slot = mod( cell - firstP + 8.0, 8.0 ) + 8.0 * float( gl_InstanceID );
    vec3  h = dice( key + 3.3 ), g = dice( key + 71.9 ), local = q;
    vec3  eye = vec3( 0.0 ),
          look = normalize(
              vec3( 0.10 * sin( 0.041 * time ), viewP > 1.5 ? -0.72 : -0.02 + 0.05 * sin( 0.033 * time ), 1.0 ) ),
          up = vec3( 0.0, 1.0, 0.0 );
    float deep = 26.0 + 330.0 * pow( ( slot + 0.5 * h.z ) / ( 8.0 * float( meshInstances ) ), 1.25 ),
          range = 34.0 + 1.25 * deep;
    vec3  at = vec3( mod( h.x * range * 1.9 + ( 0.55 + 0.5 * g.x ) * ( 0.8 + 0.008 * deep ) * t, range * 1.9 )
                         - 0.95 * range,
                     ( h.y - 0.5 ) * range * 1.05 + 1.2 * sin( 0.06 * time + 6.28 * g.y ), deep );
    if ( slot < 0.5 ) // the first stays with the camera
        at = viewP > 0.5 && viewP < 1.5 ? vec3( -3.5 + 7.0 * p, -1.0 + 0.7 * sin( 0.07 * time ), 21.0 )
                                        : vec3( -9.0 + 12.0 * p, -4.0 + 0.9 * sin( 0.06 * time ), 34.0 );
    else if ( at.z < 80.0 ) // and nobody stands in its light: who drifts by gives way, up or down
        at.y += ( h.y < 0.5 ? -26.0 : 26.0 ) * ( 1.0 - smoothstep( 12.0, 40.0, abs( at.x + 9.0 ) ) )
                * ( 1.0 - smoothstep( 14.0, 34.0, abs( h.y - 0.5 ) * range * 1.05 ) );
    if ( viewP > 1.5 )
        at = vec3( at.x, at.y * 0.81 - at.z * 0.585, at.z * 0.81 + at.y * 0.585 );
    float a = 6.28 * g.y + ( slot < 0.5 ? 0.050 : 0.03 + 0.07 * g.z ) * ( h.x > 0.5 ? 1.0 : -1.0 ) * time;
    vec3  lean = normalize( vec3( 0.35 * ( h.y - 0.5 ), 1.0, 0.35 * ( h.z - 0.5 ) - ( slot < 0.5 ? 0.18 : 0.0 ) ) );
    vec3  s = normalize( cross( lean, vec3( 0.0, 0.0, 1.0 ) ) ), f = cross( s, lean );
    q = turnAbout( q, vec3( 0.0, 1.0, 0.0 ), a );
    vec3 n = turnAbout( attrB.xyz, vec3( 0.0, 1.0, 0.0 ), a );
    vec3 w = at + s * q.x + lean * q.y + f * q.z;
    n = s * n.x + lean * n.y + f * n.z;
    vMid = at - eye;
    vLean = lean;
    vKey = key;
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
    vPart = sky ? 0.0 : 1.0;
}
