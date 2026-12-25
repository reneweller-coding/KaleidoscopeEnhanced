#version 330 core
/*****************************************************************************\
 *                              SilverShoal.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of SilverShoal.frag: the camera's path, the whale's, every fish's way in the shoal, the plankton (see
 *  there).
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Position of the vertex (xyz) and its texture u (w).
in vec4 attrB; ///< Normal (xyz) and texture v (w).

uniform mat4  projM;            ///< Projection matrix.
uniform vec2  resolution;       ///< The picture's size, pixels.
uniform float eyeOff;           ///< Stereo eye offset (0 in mono).
uniform float sceneTime;        ///< Seconds since this activation (starts at 0).
uniform float sceneAdvance;     ///< The music's advance since this activation (never jumps, never runs backwards).
uniform float audioAmbient;     ///< How calm the music is, 0..1 (1: a drone).
uniform float audioBarPhase;    ///< Position in the bar, 0..1 (a clock that never jumps).
uniform int   meshVertexCount;  ///< First vertex of the second model (the whale).
uniform int   mesh2VertexCount; ///< First vertex of the sky shell.
uniform int   meshInstances;    ///< Number of schools.

uniform float formP; ///< 0 a ball that turns, 1 a tunnel of fish.
uniform float viewP; ///< Which of the two camera ways.

out vec2      vUV;     ///< Material texture coordinate.
out vec3      vNormal; ///< Surface normal.
out vec3      vPos;    ///< Position relative to the camera, along the world's axes.
out vec3      vLocal;  ///< Position on the fish or the whale, in its own lengths; plankton: place on its disc.
flat out int  vKind;   ///< 0 the water, 1 a fish, 2 the whale, 3 plankton.
flat out vec4 vFish;   ///< Where the fish is in the picture (xy), a random number, how far the wave has it lean over.
flat out vec3 vEye;    ///< The camera's place.

/// The builder's sizes (Tools/workshop/shoal.py): the longest side of the school's box and its middle.
const float SCHOOL_SIZE = 14.3080;
const vec3  SCHOOL_MID = vec3( -7.0, 7.0040, 4.7500 ); ///< Middle of its box, x mirrored as in the file.
const float WHALE_SIZE = 2.9850;                       ///< The longest side of the whale's box.
const vec3  WHALE_MID = vec3( 0.0, -0.0439, -0.0075 ); ///< Its middle.
const float WHALE = 4.7;                               ///< Metres to one of its units: she is thirteen metres long.
const float CELL = 2.0;                                ///< The fish lie so far apart in the file.
const float DRIFT = 10.0;                              ///< So far off, in z, lies the plankton.
const float NEAR = 0.16;                               ///< Twice the distance of the near plane.
const float BALL = 11.5;                               ///< The ball's radius, metres.
const float LENGTH = 62.0;                             ///< The tunnel's piece that is filled, metres.
const float TURN = 6.2831853;                          ///< A full turn.
const vec2  CALM = vec2( 0.35, 0.75 );                 ///< Where the slow clock takes over, from, to.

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

/**  Where the tunnel's middle line runs.
 *
 * @param z  Way along it, metres. (in)
 *
 * @return
 *   Its place to the side and up.
 **/
vec2 line( float z )
{
    return vec2( 6.0 * sin( 0.024 * z ) + 2.0 * sin( 0.057 * z + 1.0 ), 3.0 * sin( 0.031 * z + 2.0 ) );
}

/**  Where the whale is.
 *
 * @param t  When, seconds. (in)
 *
 * @return
 *   Her middle.
 **/
vec3 cow( float t )
{
    if ( formP > 0.5 )
    {
        float z = 2.4 * t + 17.0 + 4.0 * sin( 0.05 * t );
        return vec3( line( z ) + vec2( 1.8 * sin( 0.09 * t ), 1.2 * sin( 0.07 * t + 1.0 ) ), z );
    }
    float a = 2.6 - 0.085 * t, r = viewP < 0.5 ? 13.0 + 2.5 * sin( 0.071 * t ) : 7.5;
    return vec3( r * sin( a ), ( viewP < 0.5 ? 0.0 : 12.5 ) + 3.5 * sin( 0.060 * t + 0.6 ), r * cos( a ) );
}

/**  Where a fish swims.
 *
 * @param h     Its random numbers. (in)
 * @param g     Three more. (in)
 * @param z0    In the tunnel: its place along it now, metres. (in)
 * @param c     The shoal's clock. (in)
 * @param t     The time, seconds. (in)
 * @param on    A moment later, seconds: for the direction it swims in. (in)
 * @param seat  Where it is in the picture the shoal carries. (out)
 *
 * @return
 *   The place.
 **/
vec3 swim( vec3 h, vec3 g, float z0, float c, float t, float on, out vec2 seat )
{
    vec3 p;
    c += on;
    t += on;
    if ( formP < 0.5 )
    {
        float deep = viewP < 0.5 ? pow( h.x, 0.42 ) : 0.46 + 0.54 * sqrt( h.x ), high = 2.0 * h.y - 1.0,
              wide = sqrt( 1.0 - high * high );
        float a = TURN * h.z + ( 0.150 + 0.060 * ( 1.0 - deep ) ) * c;
        float r = BALL * deep * ( 1.0 + 0.17 * wide * sin( 2.0 * a - 0.13 * t ) + 0.13 * sin( 4.0 * high + 0.19 * t ) );
        p = vec3( r * wide * sin( a ), r * high * 0.66 + 1.3 * wide * sin( a + 0.21 * t ), r * wide * cos( a ) );
        seat = vec2( 2.0 * ( a - 0.150 * c ) / TURN, 0.5 + 0.5 * high * deep );
    }
    else
    {
        float z = z0 + 3.4 * on, a = TURN * h.z + 0.11 * c + 0.035 * z;
        float r = 7.2 + 3.2 * h.x + 1.3 * sin( 0.21 * z + 2.0 * a - 0.2 * t ) + 0.7 * sin( 0.47 * z + 0.3 * t );
        p = vec3( line( z ) + r * vec2( sin( a ), 0.85 * cos( a ) ), z );
        seat = vec2( 2.0 * a / TURN, z / 17.0 );
    }
    p += 0.35 * sin( t * ( 0.5 + 0.5 * g ) + TURN * g.zxy );
    // it keeps away from the whale: from the nearest point of her back
    vec3  m = cow( t ), way = normalize( cow( t + 0.5 ) - cow( t - 0.5 ) );
    vec3  q = p - m - way * clamp( dot( p - m, way ), -5.0, 6.0 ) + 0.01;
    float r = length( q );
    return p + q * ( sqrt( r * r + 13.0 ) / r - 1.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount, whale = !sky && gl_VertexID >= meshVertexCount, hide = false;
    int   id = gl_InstanceID;
    float t = sceneTime, c = t + 1.3 * sceneAdvance;
    vec3  eye, look, w, n = vec3( -attrB.x, attrB.yz ), roof = vec3( 0.0, 1.0, 0.0 );

    // the camera
    if ( formP < 0.5 && viewP < 0.5 )
    {
        float a = 0.035 * t, r = 23.0 + 2.5 * sin( 0.043 * t );
        eye = vec3( r * sin( a ), -5.5 + 4.0 * sin( 0.05 * t ), r * cos( a ) );
        look = vec3( 0.0, 0.8, 0.0 ) - eye;
    }
    else if ( formP < 0.5 ) // in the hollow middle, looking up
    {
        float a = -0.05 * t, up = 0.75 + 0.35 * sin( 0.041 * t );
        eye = vec3( 0.0, -2.5, 0.0 );
        look = vec3( cos( up ) * sin( a ), sin( up ), cos( up ) * cos( a ) );
    }
    else
    {
        float z = 2.4 * t;
        eye = vec3( line( z ) + vec2( 1.6 * sin( 0.06 * t ), viewP < 0.5 ? 0.8 * sin( 0.05 * t ) : -4.2 ), z );
        look = vec3( line( z + 20.0 ) + vec2( 0.0, viewP < 0.5 ? 0.0 : 3.4 ), z + 20.0 ) - eye;
        roof = vec3( 0.18 * sin( 0.05 * t ), 1.0, 0.0 );
    }
    look = normalize( look );

    vKind = 1;
    vFish = vec4( 0.0 );
    if ( whale )
    {
        vec3  p = attrA.xyz * WHALE_SIZE + WHALE_MID;
        float beat = 0.95 * t + 0.8 * sceneAdvance;
        p.x = -p.x;
        vLocal = p;
        // the flukes go up and down, the wave runs back along her; the flippers follow slowly
        float k = smoothstep( -0.7, 1.4, p.z ), a = 0.30 * k * k, s = beat - 1.5 * p.z;
        p.y += a * sin( s ) + 0.03 * sin( beat + 1.0 );
        n.z -= n.y * ( -1.5 * a * cos( s ) );
        float arm = max( abs( p.x ) - 0.26, 0.0 ) * smoothstep( 0.5, 0.1, p.z );
        p.y += 0.26 * arm * sin( 0.6 * beat + 0.5 );
        vec3 way = normalize( cow( t + 0.5 ) - cow( t - 0.5 ) ),
             side = normalize( cross( vec3( 0.0, 1.0, 0.0 ), way ) );
        side.y += formP < 0.5 ? 0.25 : 0.12 * sin( 0.08 * t ); // she leans into the turn
        side = normalize( side );
        vec3 up = cross( way, side );
        w = cow( t ) + WHALE * ( side * p.x + up * p.y - way * p.z );
        n = side * n.x + up * n.y - way * n.z;
        vKind = 2;
        hide = id > 0;
    }
    else if ( !sky )
    {
        vec3 p = attrA.xyz * SCHOOL_SIZE + SCHOOL_MID;
        p.x = -p.x;
        ivec2 cell = ivec2( clamp( floor( vec2( -p.x, p.y ) / CELL + 0.5 ), 0.0, 7.0 ) );
        cell.x = int( clamp( floor( abs( p.x ) / CELL + 0.5 ), 0.0, 7.0 ) );
        p.x -= CELL * float( cell.x ) * sign( p.x + 1e-6 );
        p.y -= CELL * float( cell.y );
        float number = float( 64 * id + 8 * cell.y + cell.x );
        vec3  h = dice( number + 0.5 ), g = dice( number + 7000.5 );
        if ( p.z > 0.5 * DRIFT ) // plankton: in a box that goes with the camera, every speck at its own place in the
                                 // water
        {
            const float BOX = 34.0;
            vec3        drift = vec3( 0.10 * t, 0.05 * t, 0.07 * t ) + 0.4 * sin( t * ( 0.2 + 0.2 * g ) + TURN * h );
            w = eye + mod( BOX * h + drift - eye, BOX ) - 0.5 * BOX;
            float far = max( dot( w - eye, look ), 0.05 );
            vec3  right = normalize( cross( roof, look ) ), top = cross( look, right );
            float size_ = max( 0.008 + 0.014 * g.x * g.x, 0.9 * far / resolution.y );
            w += ( right * n.x + top * n.y ) * size_ * ( abs( n.z ) > 0.5 ? 0.0 : 1.0 );
            vLocal = vec3( abs( n.z ) > 0.5 ? vec2( 0.0 ) : n.xy, 0.0 );
            vFish = vec4( g.yz, h.x, clamp( ( 0.008 + 0.014 * g.x * g.x ) / size_, 0.0, 1.0 ) );
            vKind = 3;
        }
        else
        {
            vLocal = p;
            float z0 = eye.z - 10.0 + mod( LENGTH * g.x + 3.4 * c - eye.z, LENGTH );
            vec2  seat, other;
            vec3  at = swim( h, g, z0, c, t, 0.0, seat ),
                  way = normalize( swim( h, g, z0, c, t, 0.12, other ) - swim( h, g, z0, c, t, -0.12, other ) );
            // it swims: the wave runs back along the body
            float s = TURN * ( 1.0 + 0.5 * h.y ) * t + 4.0 * sceneAdvance + TURN * g.y - 5.5 * p.z,
                  k = smoothstep( -0.45, 0.55, p.z );
            p.x += 0.085 * k * k * sin( s );
            n.z -= n.x * ( -0.47 * k * k * cos( s ) );
            // on every beat a wave of fish that lean over runs through the shoal: their flanks flash in the light
            float calm = smoothstep( CALM.x, CALM.y, audioAmbient ),
                  place = dot( at, vec3( 0.045, 0.030, 0.035 ) ) + 0.08 * g.z;
            float wave = mix( crest( place - 2.0 * audioBarPhase, 5.0 ), crest( place - 0.16 * t, 5.0 ), calm );
            float a = 0.9 * wave + 0.25 * sin( 0.4 * t + TURN * h.x );
            vec3  up = normalize( vec3( 0.0, 1.0, 0.0 ) - way * way.y ), side = cross( up, way );
            vec3  s1 = side * cos( a ) + up * sin( a ), u1 = up * cos( a ) - side * sin( a );
            w = at + ( ( formP < 0.5 ? 0.80 : 0.95 ) + 0.45 * g.z ) * ( s1 * p.x + u1 * p.y - way * p.z );
            n = s1 * n.x + u1 * n.y - way * n.z;
            vFish = vec4( seat, h.x, wave );
        }
    }
    if ( hide )
        w = eye - look * 80.0;
    if ( sky )
    {
        w = eye + attrA.xyz * ( id == meshInstances - 1 ? 1.0 : 0.0 ); // one backdrop for all, the last to be drawn
        n = vec3( 0.0 );
        vKind = 0;
    }
    gl_Position = project( w, eye, look, normalize( roof ) );
    if ( sky )
        gl_Position.z = gl_Position.w * 0.999999;
    vUV = vec2( attrA.w, attrB.w );
    vNormal = n;
    vPos = w - eye;
    vEye = eye;
}
