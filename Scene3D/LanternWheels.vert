#version 330 core
/*****************************************************************************\
 *                             LanternWheels.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of LanternWheels.frag: the camera's path, the wheels put together from sixteen pairs of spokes, their
 *  cabins hung in upright, the frame, and the lamps opened towards the eye (see there).
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Position of the vertex (xyz) and its texture u (w).
in vec4 attrB; ///< Normal (xyz) and texture v (w).

uniform mat4  projM;                 ///< Projection matrix.
uniform float eyeOff;                ///< Stereo eye offset (0 in mono).
uniform float sceneTime;             ///< Seconds since this activation (starts at 0).
uniform float audioAmbient;          ///< How calm the music is, 0..1 (1: a drone).
uniform float audioBarPhase;         ///< Position in the bar, 0..1 (a clock that never jumps).
uniform float audioSwell;            ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioSpectrum[32];     ///< Spectrum bands, 0..1.
uniform float audioSpectrumSlow[32]; ///< The spectrum over half a second.
uniform int   meshVertexCount;       ///< Vertices of the first model.
uniform int   mesh2VertexCount;      ///< First vertex of the sky shell (the second model's run ends here).
uniform int   meshInstances;         ///< Number of instances: sixteen for each wheel.

uniform float viewP; ///< Which of the scene's camera places (see the file description of the .frag).
uniform float figP;  ///< The figure the lamps begin with, 0..4.
uniform float hueP;  ///< The lamps' colours, radians.

out vec2          vUV;     ///< Material texture coordinate.
centroid out vec3 vNormal; ///< Surface normal, where the triangle covers the pixel.
out vec3          vPos;    ///< Position relative to the camera, along the world's axes.
out vec3          vLocal;  ///< Position in the wheel's frame (a cabin: in its own), metres.
out vec3          vTone;   ///< A lamp's light.
flat out int      vPart;   ///< 0 the sky and the water, 1 the wheel's steel, 2 a cabin, 3 the frame, 4 a lamp.
flat out int      vId;     ///< The spoke's number, counted on from wheel to wheel.
flat out vec3     vEye;    ///< The camera's place.
flat out vec3     vTurn;   ///< How far each of the three wheels has turned, in turns.
flat out vec3     vRow;    ///< Where they stand on the avenue, metres.
flat out vec3     vShow;   ///< How much of each one the haze lets through, 0..1, before the distance counts.

/// The builder's sizes (Tools/workshop/fair.py): the longest side of each model and the middle of its box.
const float PAIR_SIZE = 210.8653;
const vec3  PAIR_MID = vec3( 0.0, -3.9343, 102.0127 ); ///< Middle of the box of the pair of spokes.
const float CAB_SIZE = 9.6781;                         ///< Longest side of the pair of cabins.
const vec3  CAB_MID = vec3( 0.0, -2.17, 0.0 );         ///< Middle of its box.
const float FRAME = 120.0;                             ///< The frame lies this far before the wheel in the file.
const vec2  LAMPS = vec2( 200.0, 210.0 );              ///< The lamps likewise: the front's, the back's.
const float PIVOT = 61.6;                              ///< The cabins hang from here.
const float NEAR = 0.3;                                ///< Twice the distance of the near plane.
const float SLOW = 0.0065;                             ///< A wheel's pace, turns a second.
const float PASS = 5.0;                                ///< The camera's pace along the avenue, metres a second.
const vec4  WAY = vec4( -0.62, 1.10, 0.029, 42.0 );    ///< Its way round the axis: middle, swing, pace, radius.
const float PIXEL = 0.00096;                           ///< A pixel's width at a height of 1080, radians.
const float TURN = 6.2831853;                          ///< A full turn.
const float APART = 116.0;                             ///< From one wheel to the next, metres.
const float RIM = 60.0;                                ///< The rim's radius.
const float HUB = 9.6;                                 ///< The spokes begin here.
const float DEEP = 68.0;                               ///< The water lies this far under the wheels' axis.
const vec2  CALM = vec2( 0.35, 0.75 );                 ///< Where the slow clock takes over, from, to.
const float STAY = 16.0;                               ///< A figure stays this long, seconds.
const float LAG = 0.5;                                 ///< Every wheel is so many beats behind the one before it.
const vec3  WARM = vec3( 1.0, 0.62, 0.30 );            ///< The bulbs' own light.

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

/**  One of the figures the lamps can show.
 *
 * @param n  Which: 0 rings that run outwards, 1 petals, 2 two crossing spirals, 3 the spectrum as a flower. (in)
 * @param a  Angle on the wheel, 0..1 for a turn; the spokes stand at (j + 0.5) / 32. (in)
 * @param r  Place on the spoke, 0 at the hub .. 1 at the rim. (in)
 * @param b  The clock, beats; the figures come back after four. (in)
 *
 * @return
 *   The light 0..1 (x) and its hue in turns (y).
 **/
vec2 figure( int n, float a, float r, float b )
{
    if ( n == 0 )
    {
        float x = b - 1.25 * r;
        return vec2( crest( x, 3.2 ), 0.25 * floor( x + 0.5 ) + 0.10 * r );
    }
    if ( n == 1 )
    {
        float leaf = 0.5 + 0.5 * cos( TURN * ( 4.0 * a + 0.25 * b ) ),
              edge = 0.16 + 0.84 * leaf * ( 0.80 + 0.20 * cos( TURN * b ) );
        float in_ = smoothstep( edge + 0.05, edge - 0.05, r );
        return vec2( in_ * ( 0.30 + 0.70 * smoothstep( edge - 0.32, edge, r ) ), 0.55 * r + 0.15 * leaf );
    }
    if ( n == 2 )
    {
        float p = crest( 4.0 * a + 1.1 * r - 0.5 * b, 3.0 ), q = crest( 4.0 * a - 1.1 * r + 0.5 * b, 3.0 );
        return vec2( min( p + q, 1.0 ), 0.42 * q / ( p + q + 0.02 ) );
    }
    int   s = int( floor( abs( fract( a ) - 0.5 ) * 32.0 ) ); // the same on both sides, the bass below
    float loud = 0.75 * audioSpectrumSlow[clamp( 2 * s, 0, 31 )] + 0.25 * audioSpectrum[clamp( 2 * s, 0, 31 )];
    float top = 0.10 + 0.95 * clamp( loud * ( 0.9 + 0.05 * float( s ) ), 0.0, 1.0 );
    return vec2( smoothstep( top + 0.05, top - 0.05, r ) * ( 0.45 + 0.55 * smoothstep( top - 0.35, top, r ) ),
                 0.62 * r );
}

/**  The lamps' colour at a place on the wheel: the figure of the moment, turning into the next every sixteen seconds.
 *
 * @param a     Angle on the wheel, 0..1 for a turn. (in)
 * @param r     Place on the spoke, 0 at the hub .. 1 at the rim. (in)
 * @param late  How far this wheel lags behind the first one, beats. (in)
 *
 * @return
 *   The light.
 *
 * Two clocks: the bar, and in calm music, where the bar stands still, a slow one of the scene's own.
 **/
vec3 glim( float a, float r, float late )
{
    float calm = smoothstep( CALM.x, CALM.y, audioAmbient ), at = figP + sceneTime / STAY,
          f = smoothstep( 0.72, 1.0, fract( at ) );
    vec3  sum = vec3( 0.0 );
    for ( int i = 0; i < 4; ++i )
    {
        float w = ( i % 2 == 0 ? 1.0 - f : f ) * ( i < 2 ? 1.0 - calm : calm );
        if ( w <= 0.0 )
            continue;
        vec2 v = figure( ( int( floor( at ) ) + i % 2 ) % 4, a, r,
                         ( i < 2 ? 4.0 * audioBarPhase : 0.30 * sceneTime ) - late );
        vec3 c = 0.5 + 0.5 * cos( hueP + TURN * v.y + vec3( 0.0, 2.1, 4.2 ) );
        sum += w * v.x * mix( c * c * 1.3, vec3( 1.0, 0.72, 0.42 ), 0.16 );
    }
    return WARM * 0.030 + sum * ( 1.00 + 0.55 * audioSwell );
}

/**  Where the camera flies on its way through the spokes: the angle round the wheels' axis.
 *
 * @param t  The time, seconds. (in)
 *
 * @return
 *   The angle off the top, clockwise, radians: never where the frame's legs stand.
 **/
float swing( float t )
{
    return WAY.x + WAY.y * sin( WAY.z * t );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount, cabin = !sky && gl_VertexID >= meshVertexCount;
    int   slot = gl_InstanceID / 16, twin = gl_InstanceID % 16;
    float t = sceneTime;
    vec3  up = vec3( 0.0, 1.0, 0.0 );

    // the camera: the wheels stand along +z, the first one's middle is the origin
    vec3 eye, look;
    if ( viewP < 0.5 ) // over the water towards them
    {
        eye = vec3( -58.0 - 0.30 * t, -61.0 + 1.5 * sin( 0.05 * t ), -152.0 + 62.0 * ( 1.0 - exp( -t / 42.0 ) ) );
        look = vec3( 5.0, -22.0, 0.0 ) - eye;
    }
    else if ( viewP < 1.5 ) // beside the rim, where the cabins come up
    {
        eye = vec3( -51.0 + 2.5 * sin( 0.045 * t ), -31.0 + 0.36 * t, -13.0 + 1.5 * sin( 0.037 * t + 1.0 ) );
        look = vec3( -0.10 + 0.0030 * t, 0.42, 0.78 );
    }
    else if ( viewP < 2.5 ) // along the axis through the hubs
    {
        eye = vec3( 1.6 * sin( 0.060 * t ), 1.3 * sin( 0.047 * t + 0.5 ), -74.0 + PASS * t );
        look = vec3( 0.05 * sin( 0.050 * t + 1.0 ), 0.04 * sin( 0.041 * t ), 1.0 );
    }
    else if ( viewP < 3.5 ) // round the axis, between the spokes
    {
        float a = swing( t );
        eye = vec3( WAY.w * sin( a ), WAY.w * cos( a ), -62.0 + PASS * t );
        look = vec3( -0.26 * sin( a ), -0.26 * cos( a ) - 0.06, 1.0 );
    }
    else // from the pier up along the spokes
    {
        eye = vec3( 17.0 - 0.16 * t, -59.5 + 0.10 * t, -29.0 );
        look = vec3( -0.17 + 0.002 * t, 0.80, 0.50 );
    }
    look = normalize( look );

    // which wheels: the next one before the camera and two behind it; a wheel comes out of the haze
    float first = max( floor( ( eye.z - 9.0 ) / APART ) + 1.0, 0.0 );
    vRow = ( first + vec3( 0.0, 1.0, 2.0 ) ) * APART;
    vShow = viewP > 1.5 && viewP < 3.5 ? 1.0 - smoothstep( 2.35 * APART, 2.95 * APART, vRow - eye.z ) : vec3( 1.0 );
    for ( int i = 0; i < 3; ++i )
    {
        float n = first + float( i );
        if ( viewP > 2.5 && viewP < 3.5 ) // the camera flies through between two spokes, wherever it is by then
        {
            float when = ( 62.0 + n * APART ) / PASS;
            vTurn[i] = SLOW * ( t - when ) + swing( when ) / TURN + floor( mod( 5.0 * n, 32.0 ) ) / 32.0;
        }
        else
            vTurn[i] = SLOW * t * ( viewP > 1.5 && viewP < 2.5 && mod( n, 2.0 ) > 0.5 ? -1.0 : 1.0 ) + 0.137 * n;
    }
    vec3  hub = vec3( 0.0, 0.0, vRow[slot] );
    float turned = vTurn[slot] + float( twin ) / 16.0;

    vec3 w, n = vec3( -attrB.x, attrB.y, -attrB.z ), local;
    int  part = 1, spoke = 2 * twin;
    vTone = vec3( 0.0 );
    if ( cabin )
    {
        part = 2;
        local = attrA.xyz * CAB_SIZE + CAB_MID;
        local.x = -local.x;
        float side = local.x > 0.0 ? 1.0 : -1.0;
        spoke += local.x > 0.0 ? 1 : 0;
        local.x -= 3.0 * side;
        float a = TURN * ( turned + side / 64.0 ),
              sway = 0.045 * sin( 0.55 * t + 2.4 * float( spoke ) + float( slot ) );
        float c = cos( sway ), s = sin( sway );
        w = vec3( local.x * c - local.y * s, local.x * s + local.y * c, -local.z );
        n = vec3( n.x * c - n.y * s, n.x * s + n.y * c, n.z );
        w += hub + PIVOT * vec3( sin( a ), cos( a ), 0.0 );
    }
    else
    {
        local = attrA.xyz * PAIR_SIZE + PAIR_MID;
        local.x = -local.x;
        float c = cos( TURN * turned ), s = sin( TURN * turned );
        spoke += local.x > 0.0 ? 1 : 0;
        if ( local.z > LAMPS.x - 10.0 ) // a lamp: a disc that looks at the eye, never smaller than a pixel
        {
            part = 4;
            local.z -= local.z > 0.5 * ( LAMPS.x + LAMPS.y ) + 0.0 ? LAMPS.y : LAMPS.x;
            w = hub + vec3( local.x * c + local.y * s, local.y * c - local.x * s, -local.z );
            vec3  v = w - eye, right = normalize( cross( up, v ) ), top = normalize( cross( v, right ) );
            float r = length( local.xy ), far = length( v ), wide = max( 0.14, 1.05 * PIXEL * far );
            w += ( right * attrB.x * -1.0 + top * attrB.y ) * wide * step( 0.0, 0.5 - abs( attrB.z ) );
            float a = ( float( twin ) + atan( local.x, local.y ) / TURN * 16.0 ) / 16.0;
            vec3  tone = glim( fract( a ), ( r - HUB ) / ( RIM - HUB ), LAG * vRow[slot] / APART );
            if ( r > RIM - 1.0 || r < HUB ) // the rim's own chain
                tone = tone * 0.65 + WARM * ( 0.30 + 0.35 * crest( 8.0 * a - 0.25 * sceneTime, 2.0 ) );
            vTone = tone * clamp( 0.14 * 0.14 / ( wide * wide ), 0.35, 1.0 );
            n = normalize( -v );
            local = vec3( attrB.xy * step( abs( attrB.z ), 0.5 ), 0.0 );
        }
        else if ( local.z > 0.5 * FRAME ) // the frame stands still and is drawn once for each wheel
        {
            part = 3;
            local.z -= FRAME;
            w = twin == 0 ? hub + vec3( local.x, local.y, -local.z ) : eye - look * 9.0;
        }
        else
        {
            w = hub + vec3( local.x * c + local.y * s, local.y * c - local.x * s, -local.z );
            n = vec3( n.x * c + n.y * s, n.y * c - n.x * s, n.z );
            // far away a rod is thinner than a pixel: it grows until it is not
            w += n * max( 0.42 * PIXEL * length( w - eye ) - 0.03, 0.0 );
        }
    }
    if ( vShow[slot] <= 0.0 )
        w = eye - look * 9.0;
    if ( sky )
    {
        part = 0;
        w = eye + attrA.xyz * ( gl_InstanceID == meshInstances - 1 ? 1.0 : 0.0 ); // one sky for all, the last to be
                                                                                  // drawn
        n = vec3( 0.0 );
        local = vec3( 0.0 );
    }
    gl_Position = project( w, eye, look, up );
    if ( sky )
        gl_Position.z = gl_Position.w * 0.999999;

    vUV = vec2( attrA.w, attrB.w );
    vNormal = n;
    vPos = w - eye;
    vLocal = local;
    vPart = part;
    vId = 32 * slot + spoke;
    vEye = eye;
}
