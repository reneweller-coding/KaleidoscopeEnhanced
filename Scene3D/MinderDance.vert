#version 330 core
/*****************************************************************************\
 *                              MinderDance.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of MinderDance.frag: sets the small machines on their rounds over the lake (see there).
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

out vec2      vUV;     ///< Material texture coordinate.
out vec3      vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
out vec3      vPos;    ///< Position relative to the camera, along the world's axes.
out float     vPart;   ///< 0 the sky, 1 the first model, 2 the second.
out float     vLamp;   ///< Factor for the piece's own lamps.
flat out vec3 vAura;   ///< The colour of this machine's aura.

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

const float Pitch = 0.8; ///< Edge of a cell of the kit in metres, which is this scene's unit (Tools/shipyard/glide.py).
const int   Many = 72;   ///< How many of them fly.

/**  Where a machine is on its round: four rounds, one over the other, each against the next.
 *
 * @param i  Which one. (in)
 * @param a  Its angle there, radians. (out)
 *
 * @return
 *   The place, metres; the lake lies at 0.
 **/
vec3 minder( int i, out float a )
{
    int   ring = i % 4;
    float f = float( ring ), k = float( i / 4 ) / 18.0, way = ring % 2 == 0 ? 1.0 : -1.0;
    a = 6.2831853 * k + way * ( 0.15 - 0.02 * f ) * sceneTime + 0.4 * f;
    float r = 5.2 + 2.6 * f + 0.9 * sin( 3.0 * a + 0.21 * sceneTime + f );
    return vec3( r * sin( a ), 2.6 + 1.55 * f + 0.8 * sin( 2.0 * a - 0.27 * sceneTime + 1.7 * f ),
                 19.0 + r * cos( a ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount;
    float t = sceneTime, cell;
    vec3  eye = vec3( 0.0, 1.7, 0.0 ), look, up = vec3( 0.0, 1.0, 0.0 );
    if ( viewP > 1.5 ) // from the midst of them
    {
        eye = vec3( -2.0 + 0.05 * t, 4.6, 11.0 );
        look = normalize( vec3( 0.08, 0.05, 1.0 ) );
    }
    else if ( viewP > 0.5 ) // low over the water
    {
        eye = vec3( -4.5 + 0.10 * t, 0.7, 2.0 );
        look = normalize( vec3( 0.10, 0.20, 1.0 ) );
    }
    else
    {
        eye.x = -2.5 + 0.08 * t;
        look = normalize( vec3( 0.0, 0.16, 1.0 ) );
    }
    vec3  q = piece( attrA.xyz, 3.0, cell ) * Pitch, n = attrB.xyz, w;
    int   who = gl_InstanceID * 27 + int( cell + 0.5 );
    float a;
    vec3  o = minder( who, a ), h = dice( float( who ) + 0.5 );
    // Each turns about itself at its own pace, evenly.
    vec3  axis = normalize( vec3( h.x - 0.5, 1.2, h.z - 0.5 ) );
    float spin = ( 0.25 + 0.35 * h.y ) * ( who % 2 == 0 ? 1.0 : -1.0 ) * t + 6.2831853 * h.x;
    w = turnAbout( q, axis, spin ) * 1.25 + o;
    n = turnAbout( n, axis, spin );
    if ( who >= Many )
        w = eye - look * 9.0;
    float hue = tintP / 6.2831853 + 0.11 * float( who % 4 ) + 0.10 * h.y;
    vAura = 0.5 + 0.5 * cos( 6.2831853 * ( hue + vec3( 0.0, 0.33, 0.67 ) ) );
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
