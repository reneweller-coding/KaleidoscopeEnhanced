#version 330 core
/*****************************************************************************\
 *                              RingHarvest.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of RingHarvest.frag: the camera's path and where everything stands (see there).
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Position of the vertex (xyz) and its texture u (w).
in vec4 attrB; ///< Normal (xyz; its length is the shade) and texture v (w).

uniform mat4  projM;            ///< Projection matrix.
uniform float eyeOff;           ///< Stereo eye offset (0 in mono).
uniform float time;             ///< Seconds since this activation, plus a rolled start (see sceneTime).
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
    const float Box = 210.0; // the field repeats after this many units
    bool        sky = gl_VertexID >= mesh2VertexCount, second = gl_VertexID >= meshVertexCount, here = true;
    float       t = sceneTime, way = 2.6 * t;
    vec3        n, q, w, eye, look, up = vec3( 0.10, 1.0, 0.0 );
    // The harvester's middle is the origin and she flies along z; the ice comes towards her.
    if ( viewP > 1.5 ) // ahead of her, looking back into the maw
    {
        eye = vec3( 25.0 - 0.06 * t, 7.0, 72.0 );
        look = normalize( vec3( -0.42, -0.10, -1.0 ) );
    }
    else if ( viewP > 0.5 ) // over the bridge, the way she goes
    {
        eye = vec3( -9.0 + 0.05 * t, 21.0, -44.0 );
        look = normalize( vec3( 0.12, -0.20, 1.0 ) );
    }
    else // abeam
    {
        eye = vec3( -58.0, 11.0 - 0.03 * t, -16.0 + 0.10 * t );
        look = normalize( vec3( 1.0, -0.13, 0.42 ) );
    }
    if ( second )
    {
        float k = floor( 0.5 - 0.5 * attrA.x ); // the hull, and two units off (500 m each) one arm
        q = vec3( attrA.x + 2.0 * k, attrA.yz ) * 50.0;
        n = attrB.xyz;
        w = q;
        if ( k > 0.5 ) // an arm on either shoulder, reaching for the lumps beside the maw, slowly, each in its own time
        {
            here = gl_InstanceID < 2;
            float side = gl_InstanceID == 0 ? 1.0 : -1.0, a = 0.62 + 0.20 * sin( 0.21 * t + 1.7 * side );
            w.x *= side;
            n.x *= side;
            w = turnAbout( w, vec3( 0.0, 1.0, 0.0 ), a * side );
            n = turnAbout( n, vec3( 0.0, 1.0, 0.0 ), a * side );
            w = turnAbout( w, vec3( 1.0, 0.0, 0.0 ), 0.16 * sin( 0.13 * t + side ) ) + vec3( 5.8 * side, 0.6, 5.8 );
        }
        else
            here = gl_InstanceID == 0;
    }
    else
    {
        float cell;
        vec3  m = piece( attrA.xyz, 5.0, cell );
        float key = cell + 125.0 * float( gl_InstanceID );
        vec3  h = dice( key + 2.9 ), g = dice( key + 713.3 ), e = dice( key + 1507.1 );
        vec3  axis = normalize( g - 0.5 + 1e-3 );
        float a = 6.2831853 * e.x + ( 0.03 + 0.12 * e.y ) * ( e.z > 0.5 ? 1.0 : -1.0 ) * time;
        vec3  at = vec3( ( h.x + float( gl_InstanceID ) / float( meshInstances ) ) * Box, 0.0,
                         h.z * Box - way * ( 0.94 + 0.12 * h.x ) );
        at.xz = mod( at.xz + 0.5 * Box, Box ) - 0.5 * Box;
        at.y = ( h.y + g.y + e.y - 1.5 ) * 9.0 - 1.5;
        float len = 5.0 * ( 0.14 + 1.10 * pow( g.z, 5.0 ) );
        len *= smoothstep( 0.5 * Box, 0.40 * Box, max( abs( at.x ), abs( at.z ) ) ); // it grows in and dwindles where
                                                                                     // the field repeats
        // What lies in her way goes into the maw: it draws in towards the throat and is gone behind it.
        float r = length( at.xy * vec2( 1.0, 1.35 ) ), in_ = smoothstep( 14.0, 9.0, r );
        at.xy *= mix( 1.0, mix( 0.22, 1.0, smoothstep( 8.0, 26.0, at.z ) ), in_ );
        len *= mix( 1.0, smoothstep( 8.5, 14.0, at.z ) * 0.62, in_ );
        // and round her hull the rest makes way
        float close = length( at.xy ), hull = smoothstep( 34.0, 24.0, abs( at.z ) );
        at.xy += normalize( at.xy + 1e-3 ) * 13.0 * hull * ( 1.0 - in_ ) * exp( -max( close - 9.0, 0.0 ) / 12.0 );
        vec3  off = at - eye; // and none comes through the window
        float near_ = length( off );
        at += off / max( near_, 0.5 ) * 8.0 * exp( -near_ * near_ / 110.0 );
        w = turnAbout( m, axis, a ) * len + at;
        n = turnAbout( attrB.xyz, axis, a );
        q = vec3( key, m.xy );
    }
    if ( !here )
        w = eye - look * 50.0;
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
    vLocal = q;
    vWorld = w;
    vPart = sky ? 0.0 : second ? 2.0
                               : 1.0;
}
