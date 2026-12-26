#version 330 core
/*****************************************************************************\
 *                              BerthParting.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of BerthParting.frag: the camera's path and where everything stands (see there).
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Position of the vertex (xyz) and its texture u (w).
in vec4 attrB; ///< Normal (xyz; its length is the shade) and texture v (w).

uniform mat4  projM;                 ///< Projection matrix.
uniform float eyeOff;                ///< Stereo eye offset (0 in mono).
uniform float time;                  ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float sceneTime;             ///< Seconds since this activation (starts at 0).
uniform float audioSpectrum[32];     ///< Spectrum bands, 0..1.
uniform float audioSpectrumSlow[32]; ///< The spectrum over half a second.
uniform int   meshVertexCount;       ///< Vertices of the first model.
uniform int   mesh2VertexCount;      ///< First vertex of the sky shell (the second model's run ends here).

uniform float viewP; ///< Which of the scene's camera places (see the file description of the .frag).

out vec2  vUV;     ///< Material texture coordinate.
out vec3  vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
out vec3  vPos;    ///< Position relative to the camera, along the world's axes.
out vec3  vLocal;  ///< Position in the model's own frame, metres.
out vec3  vWorld;  ///< Position in the scene, metres.
out vec3  vTint;   ///< What the paint is multiplied by: every cargo drum has a colour of its own.
out float vLamp;   ///< Factor for the piece's own lamps.
out float vPart;   ///< 0 the sky, 1 the first model, 2 the second.

const float Unit = 0.1;        ///< World units to a metre.
const float ShipFile = 1600.0; ///< Metres to a unit of the freighter's file (Tools/shipyard/route.py).
const float RingZ = 520.0;     ///< Where her crew ring sits, metres from the middle of the file.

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

/**  Turns her crew ring, and only it.
 *
 * @param m  The vertex in metres, nose +Z. (in,out)
 * @param n  Its normal. (in,out)
 * @param a  The ring's angle in radians. (in)
 **/
void crewRing( inout vec3 m, inout vec3 n, float a )
{
    float dz = abs( m.z - RingZ ), r = length( m.xy );
    if ( dz > 39.0 || ( r < 38.5 && ( r < 31.0 || dz < 30.5 ) ) )
        return;
    float c = cos( a ), s = sin( a );
    m.xy = vec2( c * m.x - s * m.y, s * m.x + c * m.y );
    n.xy = vec2( c * n.x - s * n.y, s * n.x + c * n.y );
}

/**  Folds one of her six large vanes: laid flat against the stern like a bud's leaf, swung out, turned edge on.
 *
 * @param m     The vertex in metres, nose +Z; anything that is no vane stays as it is. (in,out)
 * @param n     Its normal. (in,out)
 * @param open  How far the vanes are open, 0 folded .. 1 spread. (in)
 *
 * @return
 *   How far out along a vane the vertex lies, 0 root .. 1 tip; -1 on everything else.
 **/
float vaneFold( inout vec3 m, inout vec3 n, float open )
{
    if ( m.z > -463.0 || length( m.xy ) < 81.0 )
        return -1.0;
    float side = floor( atan( m.y, m.x ) / 1.0471976 + 0.5 ) * 1.0471976, c = cos( side ), s = sin( side );
    vec3  q = vec3( c * m.x + s * m.y, c * m.y - s * m.x, m.z + 520.0 ),
          k = vec3( c * n.x + s * n.y, c * n.y - s * n.x, n.z );
    float far_ = ( q.x - 92.0 ) / 236.0;
    float t = 1.5707963 * ( 1.0 - smoothstep( 0.42, 1.0, open ) ), w = 1.42 * ( 1.0 - smoothstep( 0.0, 0.66, open ) );
    q.yz = vec2( cos( t ) * q.y - sin( t ) * q.z, sin( t ) * q.y + cos( t ) * q.z );
    k.yz = vec2( cos( t ) * k.y - sin( t ) * k.z, sin( t ) * k.y + cos( t ) * k.z );
    q.x -= 97.0;
    q.xz = vec2( cos( w ) * q.x + sin( w ) * q.z, cos( w ) * q.z - sin( w ) * q.x );
    k.xz = vec2( cos( w ) * k.x + sin( w ) * k.z, cos( w ) * k.z - sin( w ) * k.x );
    q.x += 97.0;
    m = vec3( c * q.x - s * q.y, s * q.x + c * q.y, q.z - 520.0 );
    n = vec3( c * k.x - s * k.y, s * k.x + c * k.y, k.z );
    return clamp( far_, 0.0, 1.0 );
}

/**  Which of her 48 cargo drums a vertex belongs to.
 *
 * @param m   The vertex in metres, nose +Z. (in)
 * @param at  The drum's middle. (out)
 *
 * @return
 *   Its number, bay * 6 + side; -1: none.
 **/
int drumOf( vec3 m, out vec3 at )
{
    float bay = floor( ( m.z + 330.0 ) / 88.0 ), side = floor( atan( m.y, m.x ) / 1.0471976 + 0.5 );
    at = vec3( 84.0 * cos( side * 1.0471976 ), 84.0 * sin( side * 1.0471976 ), bay * 88.0 - 286.0 );
    if ( bay < 0.0 || bay > 7.0 || length( m.xy - at.xy ) > 32.0 || abs( m.z - at.z ) > 38.0 )
        return -1;
    return int( bay ) * 6 + ( int( side ) + 6 ) % 6;
}

/**  A drum's paint: rust, ochre, green, grey blue, bone, or none.
 *
 * @param k  Its number, -1 none. (in)
 *
 * @return
 *   What the hull's colour is multiplied by.
 **/
vec3 drumPaint( int k )
{
    if ( k < 0 )
        return vec3( 1.0 );
    int c = ( k * 29 + ( k / 5 ) * 7 + 3 ) % 11;
    return c < 3 ? vec3( 1.75, 0.74, 0.46 ) : c < 5 ? vec3( 1.70, 1.16, 0.48 )
                                          : c < 7   ? vec3( 0.80, 1.12, 0.74 )
                                          : c < 9   ? vec3( 0.66, 0.92, 1.28 )
                                                    : vec3( 1.45, 1.38, 1.20 );
}

/**  How bright the lamps of one bay of cargo stand: every bay listens to a band of its own.
 *
 * @param k     A drum's number, -1 none. (in)
 * @param lamp  The factor for its lamps; stays as it is without a drum. (in,out)
 *
 * A light and never a place: it goes to the pixel stage only.
 **/
void drumLamp( int k, inout float lamp )
{
    int b = 1 + ( max( k, 0 ) / 6 ) * 3;
    if ( k >= 0 )
        lamp = 0.5 + 2.2 * clamp( 1.5 * ( 0.8 * audioSpectrumSlow[b] + 0.2 * audioSpectrum[b] ), 0.0, 1.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount, second = gl_VertexID >= meshVertexCount;
    // All by the scene's own clock: she gathers way over half a minute and then slides out at one even pace for as long
    // as somebody looks (26.12.2026: on the scene's progress she hurried when it was laid anew and hung still at its
    // end).
    float t = sceneTime, off = max( t - 26.0, 0.0 ), gap = 1.6 * off * off / ( off + 18.0 );
    float lamp = 1.0;
    vec3  m = attrA.xyz * ShipFile, n = attrB.xyz, local = m, tint = vec3( 1.0 ), w, eye, look,
          up = vec3( 0.0, 1.0, 0.0 );
    if ( !second )
    {
        crewRing( m, n, 0.15 * time );
        vaneFold( m, n, 0.0 );
        vec3 at;
        int  k = drumOf( m, at );
        tint = drumPaint( k );
        drumLamp( k, lamp );
        if ( m.z > 611.5 && ( m.z > 616.5 || length( m.xy ) > 38.0 ) )
            m = vec3( 0.0, 0.0, 612.0 ); // her bow is drawn from the other file, finer
        w = m + vec3( 0.0, 0.0, -724.0 - gap );
    }
    else
    {
        // The file keeps what moves 1000 m apart: 0 the wall, 1..4 the claws, 5..10 the hoses, 11 her bow.
        m = attrA.xyz * 420.0;
        int i = int( clamp( floor( ( 300.0 - m.x ) / 1000.0 ), 0.0, 11.0 ) );
        m.x += 1000.0 * float( i );
        local = m;
        w = m;
        if ( i > 10 )
            w = m + vec3( 0.0, 0.0, -112.0 - gap );
        else if ( i > 4 )
        {
            int   j = ( i - 5 ) % 3;
            float side = i < 8 ? 1.0 : -1.0, f = float( j ), y = 26.0 * ( f - 1.0 );
            float late = 4.0 + 1.7 * float( ( i * 5 ) % 6 ), go = smoothstep( late, late + 13.0, t );
            vec3  a = vec3( side * ( 118.0 + 9.0 * f ), 30.0 * ( f - 1.0 ), -12.0 );
            vec3  d = vec3( side * sqrt( 3136.0 - y * y ), y, -100.0 );
            vec3  b = a + vec3( side * 24.0, 0.0, -62.0 - 12.0 * f ),
                  c = d + vec3( side * ( 60.0 + 8.0 * f ), 0.4 * y, -34.0 );
            vec3 hang = a + vec3( side * 10.0 * sin( 0.23 * t + f ), 6.0 * sin( 0.19 * t + 2.0 * f ), -46.0 - 6.0 * f );
            d = mix( d, hang, go ) + vec3( side * 30.0, 22.0 * ( f - 1.0 ), -40.0 ) * 4.0 * go * ( 1.0 - go );
            c = mix( c, a + vec3( side * 6.0, 3.0, -34.0 ), go );
            b = mix( b, a + vec3( 0.0, 0.0, -16.0 ), go );
            float s = clamp( m.z / 100.0, 0.0, 1.0 ), q = 1.0 - s;
            vec3  along = normalize( 3.0 * q * q * ( b - a ) + 6.0 * q * s * ( c - b ) + 3.0 * s * s * ( d - c ) );
            vec3  x = normalize( cross( vec3( 0.0, 1.0, 0.0 ), along ) ), h = cross( along, x );
            w = q * q * q * a + 3.0 * q * q * s * b + 3.0 * q * s * s * c + s * s * s * d + x * m.x + h * m.y;
            n = x * n.x + h * n.y + along * n.z;
        }
        else if ( i > 0 )
        {
            float o = 1.08 * smoothstep( 14.0 + 1.6 * float( i ), 28.0 + 1.6 * float( i ), t ), c = cos( o ),
                  s = sin( o );
            m.xz = vec2( c * m.x + s * m.z, c * m.z - s * m.x );
            n.xz = vec2( c * n.x + s * n.z, c * n.z - s * n.x );
            float a = 1.5707963 * float( i - 1 );
            c = -cos( a );
            s = -sin( a );
            w = vec3( c * m.x - s * m.y - 97.0 * c, s * m.x + c * m.y - 97.0 * s, m.z - 3.0 );
            n = vec3( c * n.x - s * n.y, s * n.x + c * n.y, n.z );
        }
    }
    // The eyes follow her bow out, the feet drift a hand's breadth a second.
    if ( viewP > 1.5 )
    {
        eye = vec3( -106.0 - 0.10 * t, -88.0 - 0.04 * t, -138.0 );
        look = normalize( vec3( 4.0, 4.0, -46.0 - 0.95 * gap ) - eye );
    }
    else if ( viewP > 0.5 )
    {
        eye = vec3( 74.0 + 0.12 * t, 116.0 + 0.05 * t, -64.0 );
        look = normalize( vec3( -8.0, -16.0 + 12.0 * gap / ( gap + 80.0 ), -196.0 - 0.9 * gap ) - eye );
    }
    else
    {
        eye = vec3( -186.0 + 0.09 * t, 52.0 + 0.05 * t, -152.0 ); // well off the ring: its windows would flash past
        look = normalize( vec3( 8.0, -8.0, -58.0 - 0.55 * gap ) - eye );
    }

    if ( sky )
    {
        w = eye + attrA.xyz / Unit;
        n = vec3( 0.0 );
        local = vec3( 0.0 );
    }
    gl_Position = project( w * Unit, eye * Unit, look, up );
    if ( sky )
        gl_Position.z = gl_Position.w * 0.999999;

    vUV = vec2( attrA.w, attrB.w );
    vNormal = n; // not normalised: its length is the shade (MeshImport.cpp)
    vPos = ( w - eye ) * Unit;
    vLocal = local;
    vWorld = w;
    vTint = tint;
    vLamp = lamp;
    vPart = sky ? 0.0 : second ? 2.0
                               : 1.0;
}
