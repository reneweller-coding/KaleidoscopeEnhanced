#version 330 core
/*****************************************************************************\
 *                               PatchHall.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of PatchHall.frag: the camera's path, the racks laid out as a hall or as a valley, the turning knobs
 * and the cables from jack to jack (see there).
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Position of the vertex (xyz) and its texture u (w).
in vec4 attrB; ///< Normal (xyz) and texture v (w).

uniform mat4  projM;            ///< Projection matrix.
uniform float eyeOff;           ///< Stereo eye offset (0 in mono).
uniform float sceneTime;        ///< Seconds since this activation (starts at 0).
uniform float sceneAdvance;     ///< The music's advance since this activation (never jumps, never runs backwards).
uniform int   meshVertexCount;  ///< First vertex of the second model (the cables).
uniform int   mesh2VertexCount; ///< First vertex of the sky shell.
uniform int   meshInstances;    ///< Number of racks.

uniform float formP; ///< 0 a hall, 1 a valley.
uniform float viewP; ///< Which of the two camera ways.

out vec2       vUV;     ///< Material texture coordinate.
out vec3       vNormal; ///< Surface normal.
out vec3       vPos;    ///< Position relative to the camera, along the world's axes.
out vec3       vLocal;  ///< Position on the rack, metres; on a cable: metres along it, its length, round it.
out vec2       vPrint;  ///< Where in the picture over all racks, metres.
flat out int   vKind;   ///< 0 the backdrop, 1 a rack, 2 a knob, 3 a cable.
flat out ivec2 vRack;   ///< The rack: its number, the band of its first module.
flat out vec3  vDice;   ///< Three random numbers of the cable.
flat out vec3  vEye;    ///< The camera's place.

/// The builder's sizes (Tools/workshop/synth.py): the longest side of the rack's box and its middle.
const float RACK_SIZE = 31.4325;
const vec3  RACK_MID = vec3( 0.0, 0.0, 15.1163 ); ///< Middle of its box, x mirrored as in the file.
const float LEADS_SIZE = 12.3;                    ///< The longest side of the cables' box.
const vec3  LEADS_MID = vec3( -5.0, 3.5, 0.0 );   ///< Its middle.
const float FRONT = 30.0;                         ///< The knobs lie this far before the rack.
const float LONG = 10.0;                          ///< A cable's length in the file.
const float PLUG = 1.15;                          ///< What a plug adds to it.
const float THICK = 0.13;                         ///< A cable's radius, metres.
const float NEAR = 0.20;                          ///< Twice the distance of the near plane.
const float CLEAR = 3.4;                          ///< So far the cables keep from the camera's way, metres.
const float HALF = 13.0;                          ///< The hall's walls stand this far to both sides.
/// The hall's outline: the lower edge of every row, metres towards the middle and up.
const vec2 WALL[5] = vec2[]( vec2( 6.90, 0.0 ), vec2( 0.18, 4.70 ), vec2( -0.96, 12.82 ), vec2( 0.99, 20.79 ),
                             vec2( 5.62, 27.55 ) );
/// The valley's outline: the borders of its five racks, metres to the side and up.
const vec2  VALE[6] = vec2[]( vec2( -45.4, 32.6 ), vec2( -33.3, 11.6 ), vec2( -12.1, 0.0 ), vec2( 12.1, 0.0 ),
                              vec2( 33.3, 11.6 ), vec2( 45.4, 32.6 ) );
const float TURN = 6.2831853;          ///< A full turn.
const float WIDE = 24.0;               ///< A rack's width, metres.
const float HIGH = 8.2;                ///< From one row of racks to the next.
const vec2  CALM = vec2( 0.35, 0.75 ); ///< Where the slow clock takes over, from, to.
const int   JACKS = 24;                ///< How many jacks of a rack take a cable.
/// Their places, metres.
const vec2 JACK[JACKS] = vec2[](
    vec2( -11.35, -1.65 ), vec2( -10.25, -1.65 ), vec2( -10.25, -2.70 ), vec2( -8.70, -2.45 ),
    vec2( -7.50, -2.45 ), vec2( -6.30, -2.45 ), vec2( -4.80, -2.60 ), vec2( -3.00, -2.60 ),
    vec2( -1.75, -1.60 ), vec2( -1.75, -2.65 ), vec2( -0.65, -2.65 ), vec2( 0.54, -2.50 ),
    vec2( 2.22, -2.50 ), vec2( 3.06, -2.50 ), vec2( 4.25, -1.65 ), vec2( 5.35, -1.65 ),
    vec2( 5.35, -2.70 ), vec2( 6.54, 2.45 ), vec2( 9.06, 1.23 ), vec2( 7.38, 0.01 ),
    vec2( 8.22, -2.43 ), vec2( 10.25, -1.60 ), vec2( 10.25, -2.65 ), vec2( 11.35, -2.65 ) );
const int KNOBS = 21; ///< How many knobs a rack has.
/// The knobs of a rack: middle and radius, metres.
const vec3 KNOB[KNOBS] = vec3[](
    vec3( -10.80, 1.85, 0.66 ), vec3( -11.40, 0.35, 0.30 ), vec3( -10.20, 0.35, 0.30 ), vec3( -10.80, -0.55, 0.30 ),
    vec3( -8.70, -1.05, 0.32 ), vec3( -7.50, -1.05, 0.32 ), vec3( -6.30, -1.05, 0.32 ), vec3( -4.60, -1.15, 0.33 ),
    vec3( -3.20, -1.15, 0.33 ), vec3( -1.20, 1.95, 0.56 ), vec3( -1.20, 0.10, 0.56 ), vec3( 0.54, -1.05, 0.27 ),
    vec3( 1.38, -1.05, 0.27 ), vec3( 2.22, -1.05, 0.27 ), vec3( 3.06, -1.05, 0.27 ), vec3( 4.80, 1.85, 0.66 ),
    vec3( 4.20, 0.35, 0.30 ), vec3( 5.40, 0.35, 0.30 ), vec3( 4.80, -0.55, 0.30 ), vec3( 10.80, 1.95, 0.56 ),
    vec3( 10.80, 0.10, 0.56 ) );

/**  Projects a world position through a camera that looks from an eye along a direction.
 *
 * @param w     The position (world). (in)
 * @param eye   The camera's place. (in)
 * @param look  The direction it looks in (unit). (in)
 * @param up    Which way is up for it. (in)
 *
 * @return
 *   The clip-space position, its depth without a far plane.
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
    clip.z = clip.w - NEAR;
    return clip;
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

/**  How far a knob is turned: every one wanders slowly between its stops, the music's advance pushes it on.
 *
 * @param k  The knob. (in)
 * @param s  The rack's number. (in)
 *
 * @return
 *   The angle, radians, clockwise from the top.
 **/
float turned( int k, float s )
{
    vec3 h = dice( s * 23.0 + float( k ) + 3.0 );
    return 2.3 * sin( TURN * h.x + ( 0.05 + 0.10 * h.y ) * sceneTime + ( 0.4 + 0.9 * h.z ) * sceneAdvance );
}

/**  Where the hall's or the valley's middle line runs.
 *
 * @param z  Way along it, metres. (in)
 *
 * @return
 *   To the side (x) and up (y).
 **/
vec2 line( float z )
{
    float x = 9.0 * sin( 0.021 * z ) + 3.0 * sin( 0.047 * z + 1.0 );
    return formP < 0.5 ? vec2( x, 0.0 ) : vec2( 0.7 * x, 1.5 * sin( 0.050 * z ) + 0.7 * sin( 0.110 * z + 1.0 ) );
}

/** Where a rack hangs: a point on it is o + x * ex + y * ey + z * ez. */
struct Frame
{
    vec3 o;  ///< Its middle.
    vec3 ex; ///< To its right.
    vec3 ey; ///< Up along it.
    vec3 ez; ///< Out of it.
};

/**  Lays a rack between the corners it shares with its neighbours, so that no gap opens where the hall winds.
 *
 * @param at  Hall: the side (0, 1) and the row; valley: the place across it (0..4). (in)
 * @param n   Its number along the way. (in)
 *
 * @return
 *   Where it hangs.
 **/
Frame hang( ivec2 at, int n )
{
    Frame f;
    if ( formP < 0.5 )
    {
        float side = at.x == 0 ? -1.0 : 1.0, z = WIDE * float( n );
        vec2  a = WALL[at.y], b = WALL[at.y + 1], m = 0.5 * ( a + b ), d = ( b - a ) / HIGH;
        vec3  p = vec3( line( z ), z ), q = vec3( line( z + WIDE ), z + WIDE );
        f.o = 0.5 * ( p + q ) + vec3( side * ( HALF - m.x ), m.y, 0.0 );
        f.ex = -side * ( q - p ) / WIDE;
        f.ey = vec3( -side * d.x, d.y, 0.0 );
        f.ez = vec3( -side * d.y, -d.x, 0.0 );
    }
    else
    {
        float z = HIGH * float( n );
        vec2  a = VALE[at.x], b = VALE[at.x + 1], m = 0.5 * ( a + b );
        vec3  p = vec3( line( z ), z ), q = vec3( line( z + HIGH ), z + HIGH );
        f.o = 0.5 * ( p + q ) + vec3( m, 0.0 );
        f.ex = vec3( b - a, 0.0 ) / WIDE;
        f.ey = ( q - p ) / HIGH;
        f.ez = normalize( cross( f.ey, f.ex ) );
    }
    if ( ( at.x + at.y + n ) % 2 != 0 )
        f.ex = -f.ex; // every other rack the other way round: the same eight modules make no pattern
    return f;
}

/**  The camera's way: where it passes a place along the hall or the valley.
 *
 * @param z  The place, metres. (in)
 *
 * @return
 *   To the side (x) and up (y).
 *
 * It depends on the place alone, so the cables know it as well and keep clear of it.
 **/
vec2 route( float z )
{
    vec2  c = line( z );
    float t = ( z - 30.0 ) / 2.6;
    if ( formP < 0.5 )
        return viewP < 0.5 ? c + vec2( 3.2 * sin( 0.045 * t ), 10.6 + 2.2 * sin( 0.038 * t + 1.0 ) )
                           : c + vec2( -4.6 + 0.8 * sin( 0.06 * t ), 9.4 + 1.6 * sin( 0.050 * t ) );
    return c
           + vec2( viewP < 0.5 ? 2.5 * sin( 0.050 * t ) : 9.0 * sin( 0.031 * t ),
                   ( viewP < 0.5 ? 4.6 : 9.6 ) + 0.6 * sin( 0.06 * t + 1.0 ) );
}

/**  A point of a cable: a Bezier curve that sags.
 *
 * @param a    Its beginning. (in)
 * @param b    The first handle. (in)
 * @param c    The second handle. (in)
 * @param e    Its end. (in)
 * @param sag  How far it hangs through, metres. (in)
 * @param u    Where along it, 0..1. (in)
 *
 * @return
 *   The point.
 **/
vec3 bow( vec3 a, vec3 b, vec3 c, vec3 e, float sag, float u )
{
    float v = 1.0 - u;
    vec3  p = v * v * v * a + 3.0 * v * v * u * b + 3.0 * v * u * u * c + u * u * u * e;
    p.y -= sag * 16.0 * u * u * v * v;
    return p;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount, lead = !sky && gl_VertexID >= meshVertexCount;
    int   id = gl_InstanceID;
    float z = 2.6 * sceneTime + 30.0;
    vec3  eye, look, w, n = vec3( -attrB.x, attrB.yz );

    // the camera
    vec2 far = line( z + 24.0 );
    eye = vec3( route( z ), z );
    if ( formP < 0.5 )
        look = viewP < 0.5 ? vec3( far.x, 11.0, z + 24.0 ) - eye
                           : vec3( line( z + 10.0 ).x - 13.0, 8.4, z + 10.0 ) - eye;
    else
        look = vec3( far.x + ( viewP < 0.5 ? 0.0 : 1.5 * ( eye.x - line( z ).x ) ), far.y + ( viewP < 0.5 ? 0.6 : 1.0 ),
                     z + 24.0 )
               - eye;
    look = normalize( look );

    // which rack this is
    ivec2 at = formP < 0.5 ? ivec2( id % 2, ( id / 2 ) % 4 ) : ivec2( id % 5, 0 );
    int   along = int( floor( eye.z / ( formP < 0.5 ? WIDE : HIGH ) ) ) - 1 + ( formP < 0.5 ? id / 8 : id / 5 );
    bool  spare = formP < 0.5 && id >= 56;
    Frame f = hang( at, along );
    int   number = 40 * along + 5 * at.x + at.y;

    vKind = 1;
    vDice = vec3( 0.0 );
    vRack = ivec2( number, formP < 0.5 ? 8 * at.y : 31 - abs( along % 62 - 31 ) );
    if ( !lead )
    {
        vec3 p = attrA.xyz * RACK_SIZE + RACK_MID;
        p.x = -p.x;
        if ( p.z > 0.5 * FRONT ) // a knob: round its own axis
        {
            p.z -= FRONT;
            int   k = 0;
            float best = 1e9;
            for ( int i = 0; i < KNOBS; ++i )
            {
                float d = dot( p.xy - KNOB[i].xy, p.xy - KNOB[i].xy );
                if ( d < best )
                {
                    best = d;
                    k = i;
                }
            }
            float a = turned( k, float( number ) ), s = sin( a ), co = cos( a );
            mat2  r = mat2( co, -s, s, co );
            p.xy = KNOB[k].xy + r * ( p.xy - KNOB[k].xy );
            n.xy = r * n.xy;
            vKind = 2;
        }
        w = f.o + f.ex * p.x + f.ey * p.y + f.ez * p.z;
        n = f.ex * n.x + f.ey * n.y + f.ez * n.z;
        vLocal = p;
        float x = p.x * ( ( at.x + at.y + along ) % 2 != 0 ? -1.0 : 1.0 );
        vPrint = formP < 0.5
                     ? vec2( WIDE * ( float( along ) + 0.5 ) + ( at.x == 0 ? x : -x ), HIGH * float( at.y ) + p.y )
                     : vec2( WIDE * float( at.x ) + x, HIGH * float( along ) + p.y );
    }
    else // a cable, from a jack of this rack to one of a rack nearby
    {
        vec3 p = attrA.xyz * LEADS_SIZE + LEADS_MID;
        p.x = -p.x;
        int   k = int( clamp( floor( p.y + 0.5 ), 0.0, 7.0 ) );
        vec3  h = dice( 8.0 * float( number ) + float( k ) + 0.5 ),
              g = dice( 8.0 * float( number ) + float( k ) + 700.5 );
        ivec2 to = at;
        int   there = along;
        bool  over = false; // across the hall, high above
        if ( formP < 0.5 )
        {
            over = k > 4 && at.y > 1;
            to = over ? ivec2( 1 - at.x, 2 + int( 2.0 * h.x ) )
                      : ivec2( at.x, clamp( at.y + int( 3.0 * h.x ) - 1, 0, 3 ) );
            there += over ? int( 3.0 * h.y ) - 1 : int( 2.0 * h.y );
        }
        else
        {
            to.x = clamp( at.x + int( 3.0 * h.x ) - 1, 0, 4 );
            there += int( 4.0 * h.y );
        }
        Frame e = hang( to, there );
        vec2  ja = JACK[( 2 * ( k + 8 * int( 2.0 * g.x ) ) ) % JACKS], jb = JACK[( 2 * int( 12.0 * g.y ) + 1 ) % JACKS];
        vec3  a = f.o + f.ex * ja.x + f.ey * ja.y, b = e.o + e.ex * jb.x + e.ey * jb.y;
        vec3  p0 = a + f.ez * ( PLUG + 0.10 ), p3 = b + e.ez * ( PLUG + 0.10 );
        float span = length( p3 - p0 ), sag = formP < 0.5 ? ( over ? 0.20 : 0.14 ) * span * ( 0.6 + 0.8 * g.z ) : 0.0;
        vec2  rise = vec2( 0.8 + 0.20 * span );
        if ( formP > 0.5 ) // stiff arches, low where the camera flies
            rise = 0.9
                   + 0.36 * span
                         * mix( vec2( 0.30 ), vec2( 1.0 ),
                                smoothstep( 7.0, 20.0, abs( vec2( p0.x - line( p0.z ).x, p3.x - line( p3.z ).x ) ) ) );
        vec3  p1 = p0 + f.ez * rise.x, p2 = p3 + e.ez * rise.y;
        float u = clamp( p.x / LONG, 0.0, 1.0 ), v = 1.0 - u;
        vec3  mid = bow( p0, p1, p2, p3, sag, u );
        vec3  way = 3.0 * ( v * v * ( p1 - p0 ) + 2.0 * v * u * ( p2 - p1 ) + u * u * ( p3 - p2 ) );
        way.y -= sag * 32.0 * u * v * ( v - u );
        // where it comes closest to the camera's way: there it is pushed aside, the whole cable in one bow
        vec3 near = vec3( 1e3, 0.0, 0.5 );
        for ( int i = 1; i < 12; ++i )
        {
            float s = float( i ) / 12.0;
            vec3  q = bow( p0, p1, p2, p3, sag, s );
            vec2  off = q.xy - route( q.z );
            if ( dot( off, off ) < dot( near.xy, near.xy ) )
                near = vec3( off, s );
        }
        float gap = length( near.xy ), swell = 4.0 * near.z * ( 1.0 - near.z );
        vec2  push = near.xy / max( gap, 0.05 ) * max( CLEAR - gap, 0.0 ) / max( swell * swell, 0.30 );
        mid.xy += push * 16.0 * u * u * v * v;
        way.xy += push * 32.0 * u * v * ( v - u );
        way = normalize( way );
        if ( p.x < 0.0 )
            mid = p0 + f.ez * p.x;
        if ( p.x > LONG )
            mid = p3 - e.ez * ( p.x - LONG );
        vec3  ref = normalize( cross( p3 - p0, f.ez + e.ez + vec3( 0.0, -0.6, 0.13 ) ) );
        vec3  s0 = normalize( ref - way * dot( ref, way ) ), s1 = cross( way, s0 );
        float far = length( mid - eye );
        float wide = max( min( far / 3.5, 1.0 ), 0.0011 * far / THICK ); // never thinner than a pixel, never a wall
                                                                         // before the eye
        w = mid + ( s0 * ( p.y - float( k ) ) + s1 * p.z ) * wide;
        n = way * n.x + s0 * n.y + s1 * n.z;
        vKind = 3;
        vDice = g.zxy;
        vLocal = vec3( p.x < 0.0 || p.x > LONG ? p.x : u * LONG, span, 0.0 );
        vPrint = vec2( u * span, 0.0 );
    }
    if ( spare || ( lead && vDice.x > ( formP < 0.5 ? 0.62 : 0.42 ) ) ) // not every jack has its cable
        w = eye - look * 80.0;
    if ( sky )
    {
        w = eye + attrA.xyz * ( id == meshInstances - 1 ? 1.0 : 0.0 ); // one backdrop for all, the last to be drawn
        n = vec3( 0.0 );
        vKind = 0;
    }
    gl_Position = project( w, eye, look, vec3( 0.0, 1.0, 0.0 ) );
    if ( sky )
        gl_Position.z = gl_Position.w * 0.999999;
    vUV = vec2( attrA.w, attrB.w );
    vNormal = n;
    vPos = w - eye;
    vEye = eye;
}
