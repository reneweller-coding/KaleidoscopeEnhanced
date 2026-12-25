#version 330 core
/*****************************************************************************\
 *                              FlapCanyon.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of FlapCanyon.frag: the camera's path, the panels laid out as a canyon, a tunnel or an arena, and every
 *  module's turning card (see there).
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Position of the vertex (xyz) and its texture u (w).
in vec4 attrB; ///< Normal (xyz) and texture v (w).

uniform mat4  projM;           ///< Projection matrix.
uniform float eyeOff;          ///< Stereo eye offset (0 in mono).
uniform float sceneTime;       ///< Seconds since this activation (starts at 0).
uniform float sceneAdvance;    ///< The music's advance since this activation (never jumps, never runs backwards).
uniform float audioAmbient;    ///< How calm the music is, 0..1 (1: a drone).
uniform float audioBarPhase;   ///< Position in the bar, 0..1 (a clock that never jumps).
uniform float audioPhrasePos;  ///< Position within the current 8-bar phrase, 0..1.
uniform float audioSwell;      ///< Slow loudness envelope, 0..1 (seconds).
uniform float interpolation;   ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.
uniform int   meshVertexCount; ///< First vertex of the sky shell.
uniform int   meshInstances;   ///< Number of panels.

uniform float formP; ///< 0 a canyon, 1 a tunnel, 2 an arena.
uniform float viewP; ///< Which of the two camera ways.
uniform float waveP; ///< The figure the lifting cards draw, 0..3.

out vec2      vUV;     ///< Material texture coordinate.
out vec3      vNormal; ///< Surface normal.
out vec3      vPos;    ///< Position relative to the camera, along the world's axes.
out vec3      vLocal;  ///< Position in the module's own frame, metres.
out vec2      vPrint;  ///< Where on the board the print lies, metres (x along, y up).
flat out int  vFace;   ///< 0 the backdrop, 1 a housing, 2 a print.
flat out int  vCard;   ///< The print's number.
flat out vec4 vState;  ///< The module: column, how far its card is lifted 0..1, how late its next photo comes, height.
flat out vec3 vEye;    ///< The camera's place.

/// The builder's sizes (Tools/workshop/flaps.py): the longest side of the panel's box and its middle.
const float PANEL_SIZE = 10.3435;
const vec3  PANEL_MID = vec3( 0.0213, -0.0125, 4.8317 ); ///< Middle of its box, x mirrored as in the file.
const float LEAF = 10.0;                                 ///< The turning cards lie this far before the board.
const float NEAR = 0.16;                                 ///< Twice the distance of the near plane.
const float FALL = 0.085;                                ///< How long a card falls, in waves.
const float TURN = 6.2831853;                            ///< A full turn.
const vec2  CELL = vec2( 1.0, 1.3 );                     ///< A module's width and height, metres.
const float HALF = 6.6;                                  ///< The canyon's walls stand this far to both sides.
const float KNEE = 6.5; ///< Up to here they are upright, metres; above they lean over it.
const float VAULT = 17.0;                                ///< The radius of that bend.
const float PIPE = 5.7295780;                            ///< The tunnel's radius: thirty-six modules round.
const float ARENA = 28.6478898;                          ///< The arena's: a hundred and eighty.
const vec2  CALM = vec2( 0.35, 0.75 );                   ///< Where the slow clock takes over, from, to.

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

/**  Where the canyon's (or the tunnel's) middle line runs.
 *
 * @param z  Way along it, metres. (in)
 *
 * @return
 *   Its place to the side (x) and its slope (y).
 **/
vec2 bend( float z )
{
    vec2 b = vec2( 4.6 * sin( 0.050 * z ) + 1.7 * sin( 0.117 * z + 1.0 ),
                   0.230 * cos( 0.050 * z ) + 0.199 * cos( 0.117 * z + 1.0 ) );
    return formP > 0.5 ? 0.5 * b : b; // the tunnel winds less: its rings would step apart
}

/**  A soft crest that comes back with every whole number.
 *
 * @param x  Where, one crest a unit. (in)
 * @param k  How narrow it is. (in)
 *
 * @return
 *   0..1.
 **/
float crest( float x, float k )
{
    return exp( k * ( cos( TURN * x ) - 1.0 ) );
}

/**  How late a wave comes to a module.
 *
 * @param n  The wave's number, 0..3. (in)
 * @param p  The module's place on the board, metres, seen from the middle of the picture. (in)
 *
 * @return
 *   0..0.8 of the time between two waves.
 **/
float late( int n, vec2 p )
{
    vec2  q = p / vec2( 46.0, 16.0 );
    float grain = 0.05 * dice( dot( floor( p / CELL ), vec2( 1.0, 71.0 ) ) + 9.0 ).x;
    float x = n == 0   ? 0.5 + 0.5 * q.x                                        // along the board
              : n == 1 ? length( q * vec2( 1.0, 0.45 ) ) * 0.92                 // in a ring from the middle
              : n == 2 ? 0.5 + 0.34 * q.x + 0.20 * q.y                          // aslant
                       : 0.5 - 0.5 * cos( 9.0 * q.x ) * cos( 4.0 * q.y ) * 0.9; // from many places at once
    return clamp( 0.72 * x + grain, 0.0, 0.80 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= meshVertexCount;
    int   id = gl_InstanceID;
    float t = sceneTime;
    vec3  up = vec3( 0.0, 1.0, 0.0 ), eye, look;

    // the camera
    if ( formP < 0.5 )
    {
        float z = 2.6 * t, side = viewP < 0.5 ? 0.0 : -3.4 + 0.8 * sin( 0.06 * t );
        vec2  b = bend( z ), far = bend( z + ( viewP < 0.5 ? 17.0 : 9.0 ) );
        eye = vec3( b.x + side, viewP < 0.5 ? 5.3 + 2.2 * sin( 0.055 * t ) : 6.6 + 2.6 * sin( 0.050 * t + 2.0 ), z );
        look = vec3( far.x + ( viewP < 0.5 ? 0.0 : 2.6 ), viewP < 0.5 ? 7.0 : 8.0, z + ( viewP < 0.5 ? 17.0 : 9.0 ) )
               - eye;
    }
    else if ( formP < 1.5 )
    {
        float z = 3.0 * t;
        vec2  b = bend( z ), far = bend( z + 14.0 );
        eye = vec3( b.x + 1.5 * sin( 0.070 * t ), 1.2 * cos( 0.052 * t ), z );
        look = vec3( far.x, 0.0, z + 14.0 ) - eye;
        up = vec3( sin( 0.030 * t ), cos( 0.030 * t ), 0.0 );
    }
    else
    {
        float a = 0.022 * t, r = viewP < 0.5 ? 13.0 : 21.0;
        eye = vec3( r * sin( a ), 5.0 + 3.0 * sin( 0.040 * t + 0.4 ), r * cos( a ) );
        a += viewP < 0.5 ? 0.30 : 0.95;
        look = vec3( ARENA * sin( a ), 8.5, ARENA * cos( a ) ) - eye;
    }
    look = normalize( look );

    // the module: a panel has four times three
    vec3 local = attrA.xyz * PANEL_SIZE + PANEL_MID, n = vec3( -attrB.x, attrB.yz );
    local.x = -local.x;
    ivec2 m = ivec2( clamp( floor( vec2( local.x + 2.0, local.y / CELL.y + 1.5 ) ), vec2( 0.0 ), vec2( 3.0, 2.0 ) ) );
    local.xy -= ( vec2( m ) - vec2( 1.5, 1.0 ) ) * CELL;
    bool leaf = local.z > 0.5 * LEAF;
    local.z -= leaf ? LEAF : 0.0;

    // where its panel hangs: the middle o, its right, its way up, and out of the board
    vec3 o, ex, ey, ez;
    vec2 at, mid; // the module's place on the board and the middle of the picture, metres
    if ( formP < 0.5 )
    {
        float side = id % 2 == 0 ? -1.0 : 1.0, first = floor( eye.z / 4.0 ) - 1.0;
        int   col = id / 8, row = ( id / 2 ) % 4;
        float i = 4.0 * ( first + float( col ) ) + ( side < 0.0 ? float( m.x ) : 3.0 - float( m.x ) ) + 0.5;
        at = vec2( i, ( float( 3 * row + m.y ) + 0.5 ) * CELL.y );
        mid = vec2( eye.z + 24.0, 7.0 );
        vec2  b = bend( i );
        float over = max( at.y - KNEE, 0.0 ) / VAULT, c = cos( over ), s = sin( over );
        vec3  along = normalize( vec3( b.y, 0.0, 1.0 ) ), in_ = -side * normalize( vec3( 1.0, 0.0, -b.y ) );
        o = vec3( b.x + side * HALF, min( at.y, KNEE ) + VAULT * s, i ) + in_ * VAULT * ( 1.0 - c );
        ex = -side * along;
        ey = up * c + in_ * s;
        ez = in_ * c - up * s;
        if ( col > 32 )
            o = eye - look * 60.0;
    }
    else if ( formP < 1.5 )
    {
        float first = floor( eye.z / 3.9 ) - 1.0, j = 3.0 * ( first + float( id / 9 ) ) + float( m.y ) + 0.5;
        float i = float( 4 * ( id % 9 ) + m.x ) + 0.5, a = TURN * i / 36.0;
        at = vec2( i, j * CELL.y );
        mid = vec2( 18.0, eye.z + 20.0 );
        vec2 b = bend( at.y );
        o = vec3( b.x - PIPE * sin( a ), -PIPE * cos( a ), at.y );
        ey = normalize( vec3( b.y, 0.0, 1.0 ) );
        ez = vec3( sin( a ), cos( a ), 0.0 );
        ez = normalize( ez - ey * dot( ez, ey ) );
        ex = cross( ez, ey );
    }
    else
    {
        float i = float( 4 * ( id / 6 ) + m.x ) + 0.5, a = TURN * i / 180.0;
        at = vec2( i, ( float( 3 * ( id % 6 ) + m.y ) + 0.5 ) * CELL.y );
        mid = vec2( mod( 180.0 * atan( eye.x, eye.z ) / TURN + 15.0, 180.0 ), 11.0 );
        o = vec3( ARENA * sin( a ), at.y, ARENA * cos( a ) );
        ez = vec3( -sin( a ), 0.0, -cos( a ) );
        ex = vec3( cos( a ), 0.0, -sin( a ) );
        ey = up;
    }
    vec2 rel = at - mid;
    if ( formP > 1.5 )
        rel.x -= 180.0 * floor( rel.x / 180.0 + 0.5 );
    if ( formP > 0.5 && formP < 1.5 )
        rel = rel.yx; // round the tunnel is up

    // its cards: every two bars a wave, and over a drone one every now and then, turns one of them after the other
    vec2  place = formP > 1.5 ? vec2( mod( at.x, 180.0 ), at.y ) : at;
    float beat = 4.0 * audioPhrasePos + 0.045 * t + 0.6 * sceneAdvance, x = fract( beat );
    int   wave = int( mod( floor( beat ), 4.0 ) );
    // seen from where the camera is now a wave would shift under the cards: its middle is a place of the board
    vec2  span = formP < 0.5   ? vec2( at.x - 92.0 * floor( at.x / 92.0 ) - 46.0, at.y - 7.8 )
                 : formP < 1.5 ? vec2( at.y - 62.4 * floor( at.y / 62.4 ) - 31.2, ( at.x - 18.0 ) * 0.8 )
                               : vec2( place.x - 90.0 * floor( place.x / 90.0 ) - 45.0, at.y - 11.7 );
    float p = clamp( ( x - late( wave, span ) ) / FALL, 0.0, 1.0 ), q = p / 0.74;
    float fall = q < 1.0 ? q * q : 1.0 - 0.09 * sin( 0.5 * TURN * ( p - 0.74 ) / 0.26 );
    int   now = p < 1.0 ? wave + 3 : wave, next = now + 1;

    // the beat lifts them a little, and light falls out from behind
    float calm = smoothstep( CALM.x, CALM.y, audioAmbient ), way;
    if ( waveP < 0.5 )
        way = rel.x * 0.085;
    else if ( waveP < 1.5 )
        way = length( rel * vec2( 1.0, 1.4 ) ) * 0.095;
    else if ( waveP < 2.5 )
        way = abs( rel.x ) * 0.06 + abs( rel.y ) * 0.13;
    else
        way = 0.5 * mod( floor( at.x / 2.0 ) + floor( at.y / 2.6 ), 2.0 ) + 0.02 * rel.x;
    float lift = mix( crest( 4.0 * audioBarPhase - way, 5.0 ), crest( 0.22 * t - 0.6 * way, 4.0 ), calm );
    lift *= ( 0.25 + 0.75 * smoothstep( 0.05, 0.6, audioSwell ) );
    float busy = p > 0.0 && p < 1.0 ? 0.0 : 1.0;
    // the new photo comes module by module
    float lag = dice( dot( floor( at / CELL ), vec2( 1.0, 57.0 ) ) ).y; // the same share as photo() in FlapCanyon.frag
    float turnTo = clamp( ( 1.0 - interpolation ) * 1.35 - 0.35 * lag, 0.0, 1.0 );
    lift = max( lift, sin( 0.5 * TURN * smoothstep( 0.15, 0.85, turnTo ) ) );
    float free = p >= 1.0 ? smoothstep( 0.0, 0.10, x - late( wave, span ) - FALL ) : 1.0 - smoothstep( 0.0, 0.25, p );
    float angle = 0.95 * lift * free + ( p < 1.0 ? 0.5 * TURN * fall : 0.0 );

    vec3 q0 = local;
    vPrint = local.xy;
    vFace = 1;
    vCard = next;
    if ( leaf )
    {
        float c = cos( angle ), s = sin( angle );
        q0 = vec3( local.x, local.y * c - local.z * s, local.y * s + local.z * c + 0.012 );
        n = vec3( n.x, n.y * c - n.z * s, n.y * s + n.z * c );
        vFace = 2;
        vCard = attrB.z > -0.3 ? now : next;
        vPrint.y *= attrB.z > -0.3 ? 1.0 : -1.0;
    }
    else if ( local.z > -0.004 && local.z < 0.0045 && abs( local.x ) < 0.455 && abs( local.y ) < 0.60 )
    {
        vFace = 2;
        vCard = local.y > 0.0 ? next : now;
    }
    vPrint += place;
    if ( formP < 0.5 && id % 2 == 1 )
        vPrint.x = place.x - local.x; // the right wall mirrors the left one
    vec3 w = o + ex * q0.x + ey * q0.y + ez * q0.z;
    n = ex * n.x + ey * n.y + ez * n.z;
    vState = vec4( place.x, lift * free, lag, place.y );
    if ( sky )
    {
        w = eye + attrA.xyz * ( id == meshInstances - 1 ? 1.0 : 0.0 ); // one backdrop for all, the last to be drawn
        n = vec3( 0.0 );
        vFace = 0;
        vCard = wave + 3; // the floor mirrors the board: the old picture going over into the new one
        vState = vec4( smoothstep( 0.10, 0.75, x ), 0.0, 0.0, 0.0 );
    }
    gl_Position = project( w, eye, look, up );
    if ( sky )
        gl_Position.z = gl_Position.w * 0.999999;
    vUV = vec2( attrA.w, attrB.w );
    vNormal = n;
    vPos = w - eye;
    vLocal = local;
    vEye = eye;
}
