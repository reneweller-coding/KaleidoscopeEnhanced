#version 330 core
/*****************************************************************************\
 *                              CanStream.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of CanStream.frag: the camera's path and where everything stands (see there).
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Position of the vertex (xyz) and its texture u (w).
in vec4 attrB; ///< Normal (xyz; its length is the shade) and texture v (w).

uniform mat4  projM;                 ///< Projection matrix.
uniform float eyeOff;                ///< Stereo eye offset (0 in mono).
uniform float time;                  ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float sceneTime;             ///< Seconds since this activation (starts at 0).
uniform float sceneProgress;         ///< Progress through this scene's solo time, 0..1.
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
 * @param m  The vertex in metres, nose +Z. (in/out)
 * @param n  Its normal. (in/out)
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
 * @param lamp  The factor for its lamps; stays as it is without a drum. (inout)
 *
 * A light and never a place: it goes to the pixel stage only.
 **/
void drumLamp( int k, inout float lamp )
{
    int b = 1 + ( max( k, 0 ) / 6 ) * 3;
    if ( k >= 0 )
        lamp = 0.5 + 2.2 * clamp( 1.5 * ( 0.8 * audioSpectrumSlow[b] + 0.2 * audioSpectrum[b] ), 0.0, 1.0 );
}

/**  The place of a drum in the row in which they leave.
 *
 * @param k  Its number, bay * 6 + side. (in)
 *
 * @return
 *   0 the first .. 47; 99 for the two behind the ship's name, which stay.
 **/
int turnOf( int k )
{
    int bay = k / 6, side = k % 6;
    if ( bay == 3 && ( side == 0 || side == 3 ) )
        return 99;
    // The three sides towards the lanes first, the foremost bay first: nobody has to pass anybody.
    return side < 2 ? ( 7 - bay ) * 3 + side : side == 5 ? ( 7 - bay ) * 3 + 2
                                                         : 24 + ( 7 - bay ) * 3 + side - 2;
}

/**  How far a drum is on its way.
 *
 * @param k  Its number. (in)
 *
 * @return
 *   0 in its cradle .. 1 deep in the hold.
 **/
float under( int k )
{
    return clamp( ( sceneTime + 47.0 - 5.0 * float( turnOf( k ) ) ) / 68.0, 0.0, 1.0 );
}

/**  Where a drum is.
 *
 * @param k     Its number. (in)
 * @param home  Its cradle's middle on the ship, metres. (in)
 * @param u     How far it is on its way (under()). (in)
 *
 * @return
 *   Its middle in the scene.
 **/
vec3 wayOf( int k, vec3 home, float u )
{
    int  o = turnOf( k );
    vec2 out_ = normalize( home.xy );
    vec3 a = home + vec3( -430.0, 0.0, -790.0 );
    vec3 b = a + vec3( out_ * 200.0, 60.0 ), c = vec3( o % 2 == 0 ? 48.0 : -48.0, -28.0, -360.0 ),
         d = vec3( c.xy, 380.0 );
    if ( o > 23 ) // those on the far side go over the top or below
        b.y += out_.y < -0.1 ? -420.0 : 420.0;
    float s = u * u * ( 1.7 - 0.7 * u ), q = 1.0 - s;
    return q * q * q * a + 3.0 * q * q * s * b + 3.0 * q * s * s * c + s * s * s * d;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount, second = gl_VertexID >= meshVertexCount;
    float t = sceneTime, p = sceneProgress;
    float lamp = 1.0;
    vec3  m = attrA.xyz * ShipFile, n = attrB.xyz, local = m, tint = vec3( 1.0 ), w, eye, look,
          up = vec3( 0.0, 1.0, 0.0 );
    if ( !second )
    {
        crewRing( m, n, 0.27 * time );
        vec3 at;
        int  k = drumOf( m, at );
        tint = drumPaint( k );
        drumLamp( k, lamp );
        w = m + vec3( -430.0, 0.0, -790.0 );
        if ( k >= 0 )
            w = m - at + wayOf( k, at, under( k ) );
    }
    else
    {
        // The file keeps what moves 1000 m apart: 0 the hold, 1 and 2 the cranes, 3..50 the sleds.
        m = attrA.xyz * 640.0;
        int i = int( clamp( floor( ( 400.0 - m.x ) / 1000.0 ), 0.0, 50.0 ) );
        if ( m.x > -600.0 )
            i = 0;
        m.x += 1000.0 * float( i );
        local = m;
        w = m;
        if ( i == 1 || i == 2 )
            w.z += i == 1 ? -92.0 + 58.0 * sin( 0.071 * t ) : -238.0 + 66.0 * sin( 0.053 * t + 1.7 );
        else if ( i > 2 )
        {
            int   k = i - 3;
            float side = float( k % 6 ) * 1.0471976, u = under( k );
            vec3  home = vec3( 84.0 * cos( side ), 84.0 * sin( side ), float( k / 6 ) * 88.0 - 286.0 );
            vec3  wait = home
                         + vec3( -430.0 + 230.0 * cos( side ), 230.0 * sin( side ) + 3.0 * sin( 0.31 * t + float( k ) ),
                                 -790.0 );
            w = m + mix( wait, wayOf( k, home, u ), smoothstep( 0.02, 0.32, u ) ) + vec3( 0.0, 0.0, -39.0 );
            lamp = turnOf( k ) > 47 ? 0.0 : 1.0;
        }
    }
    if ( viewP > 1.5 )
    {
        eye = vec3( -150.0 + 40.0 * p, 150.0, -1230.0 + 120.0 * p );
        look = normalize( vec3( -270.0 + 120.0 * p, -20.0, -640.0 ) - eye );
    }
    else if ( viewP > 0.5 )
    {
        eye = vec3( 128.0, 96.0 + 10.0 * p, -26.0 - 40.0 * p );
        look = normalize( vec3( -190.0 + 40.0 * p, -20.0, -560.0 ) - eye );
    }
    else
    {
        eye = vec3( 268.0 - 60.0 * p, 170.0 - 20.0 * p, -960.0 + 130.0 * p );
        look = normalize( vec3( -96.0, -10.0, -210.0 ) - eye );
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
