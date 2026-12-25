#version 330 core
/*****************************************************************************\
 *                             LanternWheels.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  LANTERN WHEELS: an avenue of great wheels over dark water, their spokes hung with lamps, lanterns in their rims.
 *
 *  Each wheel is a hundred and twenty metres across: thirty-two lattice spokes in two planes, some two thousand six
 *  hundred lamps, a hollow hub that one can fly through, thirty-two cabins whose windows show the photo like painted
 *  glass.  The lamps draw figures from the middle to the rim: rings, petals, crossing spirals, the spectrum as a
 * flower. The haze takes their light, the water draws it out.
 *
 *    audioBarPhase -> the figures: a ring for every beat, spirals and petals that turn in the bar (light only); in calm
 *                     music a slow clock of the scene's own
 *    audioSpectrum -> the fourth figure: each spoke a band, the same on both sides, the bass below; the cabins' light
 *    audioSwell    -> the lamps' strength and the haze (light only)
 *    audioKick     -> the haze round the lamps, a little (light only)
 *
 *  Per entry: viewP 0 over the water towards the wheels, 1 beside a rim where the cabins come up, 2 along the axis
 * through the hubs, 3 between the spokes of one wheel after the other, 4 from the pier up along the spokes; figP the
 * figure it begins with; hueP the lamps' colours; tintP a turn of the night's hue.
 *
 *  Models: Tools/workshop/fair.py; two spokes and two cabins an instance, sixteen instances a wheel, three wheels.  The
 *  frame's sheet holds the floodlights' painted light in its colour's alpha.
 *
 *  @author René Weller
 */

out vec4 fragColor; ///< The pixel's colour (output).

uniform float          sceneTime;             ///< Seconds since this activation (starts at 0).
uniform float          audioKick;             ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float          audioSwell;            ///< Slow loudness envelope, 0..1 (seconds).
uniform float          audioAmbient;          ///< How calm the music is, 0..1 (1: a drone).
uniform float          audioBarPhase;         ///< Position in the bar, 0..1 (a clock that never jumps).
uniform float          audioSpectrum[32];     ///< Spectrum bands, 0..1.
uniform float          audioSpectrumSlow[32]; ///< The spectrum over half a second.
uniform sampler2D      tex0;                  ///< The current photo.
uniform sampler2D      tex1;                  ///< The next photo (cross-faded in by interpolation).
uniform float          interpolation;         ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.
uniform sampler2DArray texMeshMaterial;       ///< The wheel's material (colour, roughness and own light, normals).
uniform sampler2DArray texMeshMaterial2;      ///< The cabins' material.

uniform float figP;  ///< The figure the lamps begin with, 0..4.
uniform float hueP;  ///< The lamps' colours, radians.
uniform float tintP; ///< A turn of the night's hue, radians.

in vec2          vUV;     ///< Material texture coordinate.
centroid in vec3 vNormal; ///< Surface normal, where the triangle covers the pixel.
in vec3          vPos;    ///< Position relative to the camera, along the world's axes.
in vec3          vLocal;  ///< Position in the wheel's frame (a cabin: in its own), metres.
in vec3          vTone;   ///< A lamp's light.
flat in int      vPart;   ///< 0 the sky and the water, 1 the wheel's steel, 2 a cabin, 3 the frame, 4 a lamp.
flat in int      vId;     ///< The spoke's number, counted on from wheel to wheel.
flat in vec3     vEye;    ///< The camera's place.
flat in vec3     vTurn;   ///< How far each of the three wheels has turned, in turns.
flat in vec3     vRow;    ///< Where they stand on the avenue, metres.
flat in vec3     vShow;   ///< How much of each one the haze lets through, 0..1, before the distance counts.

const float TURN = 6.2831853;                  ///< A full turn.
const float APART = 116.0;                     ///< From one wheel to the next, metres.
const float RIM = 60.0;                        ///< The rim's radius.
const float HUB = 9.6;                         ///< The spokes begin here.
const float DEEP = 68.0;                       ///< The water lies this far under the wheels' axis.
const vec2  CALM = vec2( 0.35, 0.75 );         ///< Where the slow clock takes over, from, to.
const float STAY = 16.0;                       ///< A figure stays this long, seconds.
const float LAG = 0.5;                         ///< Every wheel is so many beats behind the one before it.
const vec3  WARM = vec3( 1.0, 0.62, 0.30 );    ///< The bulbs' own light.
const float REACH = 330.0;                     ///< How far one sees, metres.
const vec3  MOON = vec3( -0.52, 0.46, -0.72 ); ///< Where the moon stands, behind the camera (not a unit vector).
const vec2  PANE = vec2( -3.10, -1.55 );       ///< A cabin's windows, from, to.
const float ROUND = 5.36;                      ///< Half the way round a cabin, metres: the photo's width on it.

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

/**  Pseudo-random number 0..1 from a 3D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The number.
 **/
float hash13( vec3 p )
{
    p = fract( p * 0.3183099 + vec3( 0.71, 0.113, 0.419 ) );
    p *= 17.0;
    return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) );
}

/**  Smooth 2D value noise with its slope.
 *
 * @param x  The position. (in)
 *
 * @return
 *   The noise 0..1 (x) and its derivatives (yz).
 **/
vec3 slopeNoise( vec2 x )
{
    ivec2 i = ivec2( floor( x ) ); // whole numbers: a corner is the same number seen from every cell round it
    vec2  f = fract( x ), u = f * f * ( 3.0 - 2.0 * f ), du = 6.0 * f * ( 1.0 - f );
    float a = hash13( vec3( i, 5 ) ), b = hash13( vec3( i + ivec2( 1, 0 ), 5 ) );
    float c = hash13( vec3( i + ivec2( 0, 1 ), 5 ) ), d = hash13( vec3( i + ivec2( 1, 1 ), 5 ) );
    float k = a - b - c + d;
    return vec3( a + ( b - a ) * u.x + ( c - a ) * u.y + k * u.x * u.y,
                 du * ( vec2( b - a, c - a ) + k * u.yx ) );
}

/**  Smooth 2D noise with its slope, on a lattice of triangles: its blobs are round and run along no axis.
 *
 * @param p  The position. (in)
 *
 * @return
 *   The noise -1..1 (x) and its derivatives (yz).
 **/
vec3 roundNoise( vec2 p )
{
    ivec2 i = ivec2( floor( p + ( p.x + p.y ) * 0.36602540 ) ); // whole numbers: a corner is the same from every side
    vec2  a = p - vec2( i ) + float( i.x + i.y ) * 0.21132487;
    ivec2 second = a.x > a.y ? ivec2( 1, 0 ) : ivec2( 0, 1 );
    vec3  sum = vec3( 0.0 );
    for ( int k = 0; k < 3; ++k ) // the three corners of the triangle
    {
        ivec2 c = k == 1 ? second : ivec2( k / 2 );
        vec2  x = a - vec2( c ) + float( c.x + c.y ) * 0.21132487;
        float m = max( 0.5 - dot( x, x ), 0.0 );
        vec2  h = 1.0 - 2.0 * fract( hash13( vec3( i + c, 5 ) ) + vec2( 0.25, 0.0 ) );
        vec2  g = 4.0 * h * ( 1.0 - abs( h ) ); // a slope of any direction: two parabolas for cosine and sine
        float s = dot( g, x );
        sum += m * m * m * vec3( m * s, m * g - 8.0 * s * x );
    }
    return 97.0 * sum;
}

/**  Turns the hue of a colour about the grey axis.
 *
 * @param c  The colour. (in)
 * @param a  The angle, radians. (in)
 *
 * @return
 *   The turned colour.
 **/
vec3 hueTurn( vec3 c, float a )
{
    const vec3 AXIS = vec3( 0.57735 );
    return max( c * cos( a ) + cross( AXIS, c ) * sin( a ) + AXIS * dot( AXIS, c ) * ( 1.0 - cos( a ) ), 0.0 );
}

/**  The photo at a coordinate: the cross-fade of both photo places.
 *
 * @param uv   Coordinate in the photo, 0..1. (in)
 * @param lod  The mip level. (in)
 *
 * @return
 *   The photo's colour, linear light.
 **/
vec3 img( vec2 uv, float lod )
{
    vec3 c = ( interpolation * textureLod( tex0, uv, lod ) + ( 1.0 - interpolation ) * textureLod( tex1, uv, lod ) )
                 .rgb;
    return pow( c, vec3( 2.2 ) );
}

/**  The frame a normal map lies in, from the derivatives of position and texture coordinate.
 *
 * @param n   Surface normal (unit). (in)
 * @param p   Position. (in)
 * @param uv  Texture coordinate. (in)
 *
 * @return
 *   Tangent, bitangent and normal as columns.
 **/
mat3 cotangentFrame( vec3 n, vec3 p, vec2 uv )
{
    vec3  dp1 = dFdx( p ), dp2 = dFdy( p );
    vec2  du1 = dFdx( uv ), du2 = dFdy( uv );
    vec3  a = cross( dp2, n ), b = cross( n, dp1 );
    vec3  t = a * du1.x + b * du2.x, q = a * du1.y + b * du2.y;
    float inv = inversesqrt( max( max( dot( t, t ), dot( q, q ) ), 1e-12 ) );
    return mat3( -t * inv, q * inv, n ); // the world is left-handed: z runs away from the camera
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

/**  The light the haze before and behind each wheel takes from its lamps, seen along a ray.
 *
 * @param o     Where the ray begins. (in)
 * @param d     Its direction (unit). (in)
 * @param far   How far it goes. (in)
 * @param soft  How blurred the picture is, metres. (in)
 * @param core  The share of the lamps' chains themselves: 0 only their haze, 1 what a mirror shows. (in)
 *
 * @return
 *   The light.
 **/
vec3 shine( vec3 o, vec3 d, float far, float soft, float core )
{
    vec3 sum = vec3( 0.0 );
    for ( int i = 0; i < 3; ++i )
    {
        float t = ( vRow[i] - o.z ) / ( abs( d.z ) < 1e-3 ? 1e-3 : d.z );
        if ( t <= 0.0 || vShow[i] <= 0.0 )
            continue;
        vec2  p = o.xy + d.xy * t;
        float r = length( p ), wide = 1.6 + soft;
        if ( r > RIM + 14.0 + 3.0 * soft )
            continue;
        float a = atan( p.x, p.y ) / TURN - vTurn[i], s = a * 32.0, beside = ( fract( s ) - 0.5 ) / 32.0 * TURN * r;
        float at = ( floor( s ) + 0.5 ) / 32.0, k = clamp( ( r - HUB ) / ( RIM - HUB ), 0.0, 1.0 );
        float in_ = smoothstep( HUB - 1.0 - soft, HUB + 2.0 + soft, r )
                    * smoothstep( RIM + 1.0 + soft, RIM - 1.0 - soft, r );
        // a chain of lamps and the haze along it; near the hub the chains grow together
        float q = beside * beside, mid = 0.5 + 0.5 * cos( TURN * ( fract( s ) - 0.5 ) );
        float line = 0.5 * exp( -q / ( wide * wide ) ) + 0.17 * mid * mid; // dark where the next spoke's light begins
        line += core * 1.5 * exp( -q / ( 0.10 + soft * soft ) ) * 0.4 / ( 0.4 + soft );
        float late = LAG * vRow[i] / APART, e = ( r - RIM ) / ( 0.8 + soft );
        vec3  c = glim( fract( at ), k, late ) * in_ * line;
        c += ( glim( fract( a ), 1.0, late ) * 0.6 + WARM * 0.14 )
             * ( 0.45 * exp( -e * e ) + 0.06 * exp( -abs( r - RIM ) / 6.0 ) ) * ( 1.0 + 1.5 * core );
        sum += c * vShow[i] * exp( -t / REACH ) * smoothstep( -3.0, 4.0, far - t ) * smoothstep( 2.0, 45.0, t )
               / ( 0.35 + 0.65 * abs( d.z ) );
    }
    return sum;
}

/**  The lamps along the far shore.
 *
 * @param d     View direction (unit). (in)
 * @param draw  How far a mirror draws them out downwards, radians. (in)
 *
 * @return
 *   Their light.
 **/
vec3 shore( vec3 d, float draw )
{
    float az = atan( d.x, d.z ), up = d.y - 0.004;
    vec3  sum = vec3( 0.0 );
    for ( int i = 0; i < 2; ++i )
    {
        float n = i == 0 ? 97.0 : 41.0, x = az * n, c = floor( x );
        vec3  h = dice( c + 1000.0 + 377.0 * float( i ) );
        float side = ( x - c - 0.25 - 0.5 * h.x ) / n, rise = up - 0.013 * h.y * h.y - 0.002;
        float size = ( i == 0 ? 0.00085 : 0.0014 ) * ( 0.7 + 0.6 * h.z ), high = rise / ( size + draw ),
              broad = size + 0.10 * draw;
        float town = smoothstep( 0.30, 0.95,
                                 0.5 + 0.5 * sin( 3.0 * az + 1.0 ) * cos( 7.0 * az ) + 0.4 * h.y - 0.3 * h.z );
        sum += mix( WARM, h.z > 0.8 ? vec3( 0.45, 0.75, 1.0 ) : vec3( 1.0, 0.82, 0.60 ), h.x ) * town
               * exp( -side * side / ( broad * broad ) - high * high ) * size / ( size + 0.35 * draw ) * size / broad
               * ( i == 0 ? 0.9 : 1.5 );
    }
    float glow = exp( -abs( up ) * 26.0 );
    return sum + WARM * ( 0.030 + 0.018 * sin( 3.0 * az + 1.0 ) ) * glow;
}

/**  The night sky: haze that the town lights from below, cloud, a few stars.
 *
 * @param d  View direction (unit, upwards). (in)
 *
 * @return
 *   Its light.
 **/
vec3 heaven( vec3 d )
{
    float e = max( d.y, 0.0 );
    vec3  col = mix( hueTurn( vec3( 0.0165, 0.0145, 0.0290 ), tintP ), hueTurn( vec3( 0.0012, 0.0026, 0.0090 ), tintP ),
                     1.0 - exp( -4.5 * e ) );
    vec2  q = d.xz / ( e + 0.16 ) + vec2( 0.010, 0.004 ) * sceneTime; // cloud that the town lights from below
    vec3  big = roundNoise( 0.42 * q ), mid = roundNoise( 1.05 * q + 7.0 + 0.16 * big.yz );
    float veil = 0.50 + 0.26 * big.x + 0.15 * mid.x + 0.09 * roundNoise( 2.6 * q + 3.0 + 0.16 * mid.yz ).x;
    veil = smoothstep( 0.42, 0.85, veil ) * smoothstep( 0.0, 0.10, e );
    col += hueTurn( vec3( 0.015, 0.012, 0.020 ), tintP ) * veil * ( 0.35 + 0.9 * exp( -5.0 * e ) )
           * ( 0.8 + 0.4 * audioSwell );
    return col;
}

/**  The dark water in a direction: the wheels in it, the shore's lamps, the sky.
 *
 * @param d  View direction (unit, downwards). (in)
 * @param t  Distance to it, metres. (in)
 *
 * @return
 *   Its light.
 **/
vec3 water( vec3 d, float t )
{
    vec3  p = vEye + d * t;
    float grain = 2.0 * 0.00096 * t / max( -d.y, 0.03 ); // what a pixel covers of the water, metres
    vec2  g = vec2( 0.0 ), run = vec2( 0.55, -0.80 );
    float rest = 0.0, k = 0.085, amp = 0.155;
    mat2  m = mat2( 0.8, 0.6, -0.6, 0.8 );
    for ( int i = 0; i < 5; ++i ) // what is finer than a pixel roughens the water
    {
        float keep = 1.0 - smoothstep( 0.15, 0.6, grain * k );
        vec3  v = slopeNoise( m * ( p.xz + run * sceneTime ) * k + 31.0 * float( i ) );
        g += keep * amp * ( transpose( m ) * ( v.yz * k ) );
        rest += ( 1.0 - keep ) * amp * amp * k * k * 0.30;
        k *= 1.95;
        amp *= 0.58;
        m = m * mat2( 0.36, 0.93, -0.93, 0.36 );
        run = run * 0.86;
    }
    vec3  n = normalize( vec3( -g.x, 1.0, -g.y ) );
    float look = max( dot( n, -d ), 0.02 ), fres = 0.02 + 0.98 * pow( 1.0 - look, 5.0 ) * 0.80,
          rough = 0.018 + sqrt( rest );
    vec3  c = vec3( 0.0 ), flat_ = normalize( vec3( d.x, 0.0, d.z ) );
    for ( int i = 0; i < 3; ++i ) // slopes a little to and fro along the view: a lamp is drawn out towards us
    {
        vec3 r = reflect( d, normalize( n + flat_ * ( float( i ) - 1.0 ) * 1.3 * rough ) );
        r.y = abs( r.y );
        c += ( shine( p, r, 1.0e5, 1.2 + rough * 14.0, 1.0 ) * 1.25 + shore( r, 1.5 * rough ) )
             * ( i == 1 ? 0.44 : 0.28 );
        if ( i == 1 )
            c += heaven( r ) * 0.9;
    }
    return c * ( fres + 0.05 ) + vec3( 0.0015, 0.0035, 0.0055 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float dist = length( vPos );
    vec3  d = vPos / max( dist, 1e-4 ), col = vec3( 0.0 );
    int   slot = clamp( vId / 32, 0, 2 );
    if ( vPart == 0 )
    {
        dist = d.y < -1e-4 ? ( -DEEP - vEye.y ) / d.y : 1.0e5;
        col = dist < 2.0e4 ? water( d, dist ) : heaven( d ) + shore( d, 0.0 );
    }
    else if ( vPart == 4 )
    {
        float q = dot( vLocal.xy, vLocal.xy ), core = exp( -3.5 * q ); // a frosted bulb: hot in its middle
        col = vTone * ( 0.9 + 4.2 * core ) + dot( vTone, vec3( 0.33 ) ) * 2.2 * core * core;
    }
    else
    {
        bool cabin = vPart == 2;
        vec4 t0 = cabin ? texture( texMeshMaterial2, vec3( vUV, 0.0 ) ) : texture( texMeshMaterial, vec3( vUV, 0.0 ) );
        vec3 mr = cabin ? texture( texMeshMaterial2, vec3( vUV, 1.0 ) ).rgb
                        : texture( texMeshMaterial, vec3( vUV, 1.0 ) ).rgb;
        vec3 m = cabin ? texture( texMeshMaterial2, vec3( vUV, 2.0 ) ).rgb
                       : texture( texMeshMaterial, vec3( vUV, 2.0 ) ).rgb;
        vec3 base = pow( t0.rgb, vec3( 2.2 ) ), n0 = normalize( vNormal );
        n0 = normalize( n0 - 0.999 * d * max( dot( n0, d ), 0.0 ) ); // at its outline a surface is seen edge-on
        vec3  n = normalize( cotangentFrame( n0, vPos, vUV ) * normalize( m * 2.0 - 1.0 + vec3( 0.0, 0.0, 1e-3 ) ) );
        float rough = clamp( mr.g, 0.12, 1.0 ), metal = mr.b, nv = max( dot( n, -d ), 0.0 );
        vec3  f0 = mix( vec3( 0.04 ), base, metal ), diff = base * ( 1.0 - 0.85 * metal );

        // the night: a little sky from above, the shore's glow from the side, the moon behind us
        vec3  l = normalize( MOON ), h = normalize( l - d );
        float gloss = 2.0 / ( rough * rough * rough * rough + 0.006 );
        float spec = pow( max( dot( n, h ), 0.0 ), gloss ) * ( gloss + 2.0 ) * 0.125;
        vec3  moon = vec3( 0.42, 0.58, 0.95 ) * 0.17, night = hueTurn( vec3( 0.012, 0.015, 0.030 ), tintP );
        col = diff * ( night * ( 0.7 + 0.5 * n.y ) + moon * max( dot( n, l ), 0.0 ) )
              + f0
                    * ( moon * min( spec, 5.0 ) * step( 0.0, dot( n, l ) )
                        + night * ( 0.5 + 1.5 * pow( 1.0 - nv, 4.0 ) ) );

        vec2  from = ( vEye + vPos ).xy;
        float r = length( from ), a = atan( from.x, from.y ) / TURN - vTurn[slot],
              k = clamp( ( r - HUB ) / ( RIM - HUB ), 0.0, 1.0 );
        float late = LAG * vRow[slot] / APART;
        if ( vPart == 1 ) // the lamps run half a metre before the steel
        {
            float out_ = vLocal.z > 0.0 ? -1.0 : 1.0, own = ( floor( a * 32.0 ) + 0.5 ) / 32.0;
            vec3  e = glim( fract( r < RIM - 7.0 ? own : a ), k, late )
                      + ( r > RIM - 7.0 || r < HUB ? WARM * 0.30 : vec3( 0.0 ) );
            float face = n.z * out_, near = r < RIM - 7.0 ? 1.0 : 0.75;
            vec3  v = normalize( vec3( 0.0, 0.0, out_ ) - 0.8 * d );
            col += e * near
                   * ( diff * ( 0.26 + 0.95 * max( face, 0.0 ) + 0.16 * abs( n.y ) )
                       + f0 * pow( max( dot( n, v ), 0.0 ), 14.0 ) * 1.4 );
            if ( mr.r > 0.3 ) // the panes of light in the hub
                col = base * mr.r * ( 2.6 * glim( fract( a ), 0.5 + 0.12 * vLocal.z, late ) + WARM * 0.10 )
                      * ( 0.4 + 0.6 * nv );
        }
        else
        {
            vec3 e = glim( fract( a ), clamp( k, 0.15, 0.95 ), late ) * 0.55 + WARM * 0.30;
            col += e * ( cabin ? 0.34 : 0.12 ) * diff * ( 0.55 + 0.45 * abs( n.z ) );
            if ( vPart == 3 ) // the pier's floodlights and lanterns
            {
                col += vec3( 1.0, 0.74, 0.44 ) * t0.a * t0.a * 0.75 * ( diff + 0.25 * f0 );
                col += base * mr.r * 2.4;
            }
            else
            {
                int   id = vId % 32;
                vec3  rnd = dice( float( vId ) + 5.0 );
                float loud = clamp( 1.2 * audioSpectrumSlow[clamp( abs( id - 16 ) * 2 - 1, 0, 31 )], 0.0, 1.0 );
                if ( mr.r > 0.8 ) // a window: the photo as painted glass, a strip of it once round and back
                {
                    float x = abs( atan( vLocal.x, vLocal.z ) ) / 3.14159265,
                          y = ( vLocal.y - PANE.x ) / ( PANE.y - PANE.x );
                    vec2  size = vec2( textureSize( tex0, 0 ) );
                    float high = min( ( PANE.y - PANE.x ) / ROUND * size.x / size.y, 1.0 );
                    vec2  uv = vec2( mix( 0.04, 0.96, x ), mix( 0.04, 0.96, ( 1.0 - high ) * rnd.x + high * y ) );
                    float lod = log2( max( length( dFdx( vLocal ) ), length( dFdy( vLocal ) ) ) / ROUND * size.x
                                      + 1e-4 );
                    vec3  pic = img( uv, clamp( lod, 0.0, 7.0 ) );
                    float bulb_ = 0.55 + 0.75 * exp( -3.0 * ( y - 0.62 ) * ( y - 0.62 ) ) * ( 0.5 + 0.5 * nv );
                    col = pic * ( 1.25 + 1.6 * loud ) * bulb_ + WARM * 0.035 * bulb_;
                    col += f0 * 0.6 * glim( fract( a ), k, late ) * pow( 1.0 - nv, 3.0 );
                }
                else
                {
                    col += base * WARM * ( vLocal.y > -1.6 || vLocal.y < -3.1 ? 0.10 : 0.22 ); // what its windows throw
                                                                                               // on posts and sills
                    col += base * mr.r * 5.0;
                }
            }
        }
    }
    // the haze
    vec3  air = hueTurn( vec3( 0.0085, 0.0090, 0.0200 ), tintP ) * ( 0.85 + 0.3 * audioSwell );
    float len = min( dist, 900.0 ), clear = exp( -len / REACH ) * ( vPart == 0 ? 1.0 : vShow[slot] );
    if ( vPart == 0 && d.y < 0.0 )
        col = mix( air * 1.6, col, exp( -len / ( 1.9 * REACH ) ) );
    else if ( vPart > 0 )
        col = mix( air, col, clear );
    col += shine( vEye, d, dist, 0.0, 0.0 ) * 0.21 * ( 0.75 + 0.35 * audioSwell + 0.18 * audioKick );

    vec3 show = pow( 1.0 - exp( -1.55 * col ), vec3( 0.4545 ) );
    fragColor = vec4( show + 0.10 * min( max( col - 1.4, 0.0 ), 6.0 ), 1.0 ); // the lamps' surplus feeds the bloom
}
