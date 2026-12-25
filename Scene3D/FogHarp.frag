#version 330 core
/*****************************************************************************\
 *                                FogHarp.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  FOG HARP: a suspension bridge without an end over a sea of fog, by night; its hangers are the strings of a harp.
 *
 *  Towers of riveted steel stand half a kilometre apart, floodlit from their feet; between them the cables hang in
 *  their curves with a lamp at every hanger.  The long strings beside the towers are the bass, the short ones in the
 *  middle of a span the treble: each shines from the roadway up as far as its band is loud.
 *
 *    audioSpectrum -> the strings, and their light on the fog
 *    audioBarPhase -> on every beat a light runs down the cables from each tower to the middle (over a drone: every
 *                     seven seconds); the beacons on the towers flash with it (light only)
 *    sceneAdvance  -> the traffic's pace
 *    audioSwell    -> the floodlights, the light in the haze (light only)
 *    audioKick     -> the beacons, the towns under the fog (light only)
 *
 *  Per entry: viewP 0 beside the bridge, 1 over its roadway, 2 high above, 3 low over the fog; skyP 0 a night with a
 *  moon, 1 the last glow of the day, 2 the sun just up; hueP the strings' colours, tintP a turn of the sky's hue.
 *  Models: Tools/workshop/bridge.py; the light of the road lamps and of the floodlights is painted into them.
 *
 *  @author René Weller
 */

out vec4 fragColor; ///< The pixel's colour (output).

uniform float          sceneTime;             ///< Seconds since this activation (starts at 0).
uniform float          sceneAdvance;          ///< The music's advance since this activation (never jumps).
uniform float          audioKick;             ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float          audioSwell;            ///< Slow loudness envelope, 0..1 (seconds).
uniform float          audioAmbient;          ///< How calm the music is, 0..1 (1: a drone).
uniform float          audioBarPhase;         ///< Position in the bar, 0..1 (a clock that never jumps).
uniform float          audioSpectrum[32];     ///< Spectrum bands, 0..1.
uniform float          audioSpectrumSlow[32]; ///< The spectrum over half a second.
uniform sampler2DArray texMeshMaterial;       ///< The tower's material (colour and painted light, roughness, normals).
uniform sampler2DArray texMeshMaterial2;      ///< The deck's material.

uniform float skyP;  ///< 0 a night with a moon, 1 the last glow of the day, 2 the sun just up.
uniform float hueP;  ///< The strings' colours, radians.
uniform float tintP; ///< A turn of the sky's hue, radians.

in vec2          vUV;     ///< Material texture coordinate.
centroid in vec3 vNormal; ///< Surface normal, where the triangle covers the pixel: beyond its edge it points anywhere.
in vec3          vPos;    ///< Position relative to the camera, along the world's axes.
flat in int      vPart;   ///< 0 the sky, 1 a tower, 2 the deck, 3 the cable.
flat in vec3     vEye;    ///< The camera's place.

const float PLANE = 14.5;                            ///< The cables hang this far off the bridge's middle, metres.
const float SPAN = 480.0;                            ///< From tower to tower, metres.
const float BAY = 24.0;                              ///< Length of a bay of the deck, metres.
const vec2  CURVE = vec2( 5.0, 84.6 ); ///< The cable over the roadway: at its lowest, how much higher it ends.
const float STEP = 12.0;                             ///< From string to string, metres.
const float TOP = 92.0;                              ///< Height of the towers' heads over the roadway.
const vec4  STRUTS = vec4( 20.5, 45.6, 69.5, 87.0 ); ///< Heights of the struts between a tower's legs.
const vec2  POSTS = vec2( 9.1, 8.75 );               ///< The road lamps: off the middle, over the roadway.
const float FOG = -46.0;                             ///< Mean height of the fog's top over the roadway.
const vec2  SKIN = vec2( 7.0, 4.0 );                 ///< How deep the fog's skin is, metres: seen along it, from above.
const vec3  CREST = vec3( 17.0, 32.0, 34.0 ); ///< Height of its long waves; no crest is higher, no trough deeper.
const vec3  RED = vec3( 1.0, 0.055, 0.030 );         ///< The beacons' light.
const vec3  WARM = vec3( 1.0, 0.60, 0.26 );          ///< The road lamps' light.

/// The weather: where the light comes from and what colours the air has.
struct Air
{
    vec3  l;     ///< Direction to the light (unit).
    vec3  sun;   ///< Its light on a surface.
    vec3  zen;   ///< The sky overhead.
    vec3  hor;   ///< The haze at the horizon.
    vec3  glow;  ///< The haze towards the light.
    float disc;  ///< Radius of its disc, radians (0: below the horizon).
    float star;  ///< How much of the stars is left.
    float reach; ///< How far one sees, metres.
};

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

/**  Smooth 2D noise with its slope, on a lattice of triangles: its blobs are round and run along no axis.
 *
 * @param p  The position. (in)
 *
 * @return
 *   The noise -1..1 (x) and its derivatives (yz).
 **/
vec3 roundNoise( vec2 p )
{
    ivec2 i = ivec2( floor( p + ( p.x + p.y ) * 0.36602540 ) ); // whole numbers, as in slopeNoise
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
    const vec3 k = vec3( 0.57735 );
    return max( c * cos( a ) + cross( k, c ) * sin( a ) + k * dot( k, c ) * ( 1.0 - cos( a ) ), 0.0 );
}

/**  The weather of this entry.
 *
 * @return
 *   Light and air.
 **/
Air weather()
{
    Air a;
    a.l = normalize( vec3( 0.46, 0.225, 0.90 ) );
    a.sun = vec3( 0.55, 0.75, 1.0 ) * 0.54;
    a.zen = vec3( 0.0018, 0.0042, 0.0150 );
    a.hor = vec3( 0.0105, 0.0250, 0.0480 );
    a.glow = vec3( 0.150, 0.230, 0.320 );
    a.disc = 0.0260;
    a.star = 1.0;
    a.reach = 1500.0;
    if ( skyP > 0.5 )
    {
        a.l = normalize( vec3( 0.62, 0.105, 0.80 ) );
        a.sun = vec3( 1.0, 0.40, 0.17 ) * 0.62;
        a.zen = vec3( 0.0100, 0.0135, 0.0440 );
        a.hor = vec3( 0.0950, 0.0600, 0.0950 );
        a.glow = vec3( 0.950, 0.330, 0.105 );
        a.disc = 0.0;
        a.star = 0.45;
        a.reach = 1700.0;
    }
    if ( skyP > 1.5 )
    {
        a.l = normalize( vec3( -0.50, 0.120, 0.90 ) );
        a.sun = vec3( 1.0, 0.60, 0.32 ) * 1.35;
        a.zen = vec3( 0.0100, 0.0220, 0.0560 );
        a.hor = vec3( 0.0600, 0.0480, 0.0600 );
        a.glow = vec3( 1.250, 0.570, 0.215 );
        a.disc = 0.0170;
        a.star = 0.0;
        a.reach = 1900.0;
    }
    a.zen = hueTurn( a.zen, tintP );
    a.hor = hueTurn( a.hor, tintP );
    a.glow = hueTurn( a.glow, 0.4 * tintP );
    float swell = 0.78 + 0.34 * audioSwell;
    a.hor *= swell;
    a.glow *= swell;
    return a;
}

/**  The light of endless haze in a direction: what the farm fades into, and the sky above the horizon.
 *
 * @param d  View direction (unit). (in)
 * @param a  The weather. (in)
 *
 * @return
 *   Its light.
 **/
vec3 haze( vec3 d, Air a )
{
    float c = max( dot( d, a.l ), 0.0 );
    float wide = max( dot( normalize( vec3( d.x, 0.0, d.z ) ), normalize( vec3( a.l.x, 0.0, a.l.z ) ) ), 0.0 );
    float low = exp( -abs( d.y - 0.3 * a.l.y ) * ( skyP > 0.5 ? 9.0 : 5.0 ) );
    return a.hor
           + a.glow
                 * ( 0.16 * pow( wide, 6.0 ) * low + 0.34 * pow( c, 24.0 ) + 0.50 * pow( c, 160.0 )
                     + 0.70 * pow( c, 1100.0 ) );
}

/**  One layer of stars: round points in a lattice of directions, never smaller than a pixel.
 *
 * @param d      View direction (unit). (in)
 * @param k      Cells per radian. (in)
 * @param share  Share of the cells that hold a star. (in)
 * @param px     Width of a pixel in radians. (in)
 *
 * @return
 *   Their light.
 **/
vec3 starLayer( vec3 d, float k, float share, float px )
{
    vec3  cell = floor( d * k );
    vec3  h = vec3( hash13( cell + 3.1 ), hash13( cell + 11.7 ), hash13( cell + 23.3 ) );
    vec3  c = normalize( cell + 0.5 + ( h - 0.5 ) * 0.5 ) * k;
    vec3  q = abs( c - cell - 0.5 );
    float r = clamp( 0.85 * px * k, 0.035, 0.20 );
    float whole = 1.0 - smoothstep( 0.5 - 1.6 * r, 0.5 - r, max( q.x, max( q.y, q.z ) ) ); // not across a cell's wall
    vec3  e = d * k - c;
    float s = exp( -3.0 * dot( e, e ) / ( r * r ) ) * whole * step( hash13( cell + 41.9 ), share );
    float m = hash13( cell + 57.3 );
    return s * ( 0.10 + 1.3 * m * m * m * m ) * mix( vec3( 1.0, 0.80, 0.62 ), vec3( 0.72, 0.84, 1.0 ), h.x );
}

/**  What lies behind everything: the sky with the moon or the sun, stars, thin high cloud.
 *
 * @param d   View direction (unit). (in)
 * @param a   The weather. (in)
 * @param px  Width of a pixel in radians. (in)
 *
 * @return
 *   Its light.
 **/
vec3 heaven( vec3 d, Air a, float px )
{
    float e = max( d.y, 0.0 );
    vec3  col = mix( haze( d, a ), a.zen, 1.0 - exp( -4.2 * e ) );
    float c = dot( d, a.l );
    // thin cloud drawn out by the wind, bright round the light
    vec2 q = d.xz / ( e + 0.13 );
    q = vec2( q.x * 0.8 + q.y * 0.6, q.y * 0.8 - q.x * 0.6 ) * vec2( 0.55, 1.5 ) + vec2( 0.0045, 0.0 ) * sceneTime;
    vec3  big = roundNoise( 0.36 * q ), mid = roundNoise( 0.83 * q + 7.0 + 0.10 * big.yz ); // each frays the next
    float veil = 0.50 + 0.22 * big.x + 0.12 * mid.x + 0.08 * roundNoise( 2.0 * q + 3.0 + 0.12 * mid.yz ).x;
    veil = smoothstep( 0.51, 0.80, veil ) * smoothstep( 0.0, 0.12, e ) * exp( -1.2 * e - 5.0 * e * e ); // clear above
    col += ( a.hor * 0.35 + a.glow * ( 0.10 + 0.70 * pow( max( c, 0.0 ), 30.0 ) ) ) * veil;
    col += starLayer( d, 60.0, 0.18, px ) * a.star * 0.55 * smoothstep( 0.03, 0.30, e ) * ( 1.0 - 0.8 * veil );
    if ( a.disc > 0.0 && c > 0.998 )
    {
        float r = acos( min( c, 1.0 ) ), on = 1.0 - smoothstep( a.disc - px, a.disc + px, r );
        vec3  s = normalize( cross( vec3( 0.0, 1.0, 0.0 ), a.l ) ), t = cross( a.l, s );
        vec2  m = vec2( dot( d, s ), dot( d, t ) ) / a.disc;
        vec3  sea = roundNoise( 0.85 * m + 37.9 );
        float seas = 0.70 * sea.x + 0.30 * roundNoise( 1.7 * m + 17.3 + 0.15 * sea.yz ).x;
        float face = mix( 0.80, 0.40, smoothstep( -0.10, 0.45, seas ) ) * ( 1.0 - 0.28 * dot( m, m ) );
        vec3  disc = skyP > 1.5 ? vec3( 3.6, 0.92, 0.28 ) : normalize( a.sun + 0.1 ) * 4.2 * face;
        col = mix( col, disc, on * ( 1.0 - 0.30 * veil ) );
    }
    return col;
}

/**  How loud a band is, for a lamp that must not flicker.
 *
 * @param b  The band. (in)
 *
 * @return
 *   0..1.
 **/
float band( int b )
{
    return clamp( ( 0.8 * audioSpectrumSlow[b] + 0.2 * audioSpectrum[b] ) * 1.5, 0.0, 1.0 );
}

/**  How high the cable hangs over the roadway.
 *
 * @param z  The place along the bridge, metres. (in)
 *
 * @return
 *   The height (x), metres, its slope (y), and how near the next tower is, 0 in the middle of a span .. 1 (z).
 **/
vec3 cable( float z )
{
    float s = fract( z / SPAN ) - 0.5, u = 2.0 * abs( s );
    return vec3( CURVE.x + CURVE.y * u * u, CURVE.y * 8.0 * s / SPAN, u );
}

/**  How loud a string's band is: the long strings by the towers are the bass, the short ones the treble, which is
 * weaker in most music and raised.
 *
 * @param u  How near the next tower is, 0..1. (in)
 *
 * @return
 *   0..1.
 **/
float loudness( float u )
{
    float k = 1.0 - u;
    return min( band( 1 + int( 27.0 * k ) ) * ( 0.85 + 0.9 * k ), 1.0 );
}

/**  A string's colour.
 *
 * @param u  How near the next tower is, 0..1. (in)
 *
 * @return
 *   The colour.
 **/
vec3 tone( float u )
{
    vec3 c = 0.5 + 0.5 * cos( hueP + 2.6 * ( 1.0 - u ) + vec3( 0.0, 2.0, 4.0 ) );
    return 0.04 + c * c;
}

/**  The light that runs down the cables on every beat: how bright it is at a place.
 *
 * @param u  How near the next tower is, 0..1. (in)
 *
 * @return
 *   0..1.
 *
 * Two clocks side by side: the beat, and over a drone, whose bar stands still, seven seconds.  Each light is dark when
 * it sets out and when it arrives.
 **/
float runner( float u )
{
    vec2 p = fract( vec2( 4.0 * audioBarPhase, sceneTime / 7.0 ) );
    vec2 e = ( 1.0 - u - 1.1 * p ) / vec2( 0.10, 0.06 );
    vec2 on = smoothstep( 0.0, 0.10, p ) * ( 1.0 - smoothstep( 0.70, 1.0, p ) ) * exp( -e * e );
    return mix( on.x, on.y, clamp( audioAmbient, 0.0, 1.0 ) );
}

/**  The beacons on the towers.
 *
 * @return
 *   0 between the flashes .. 1.
 **/
float flash()
{
    vec2 turn = 6.2831853 * vec2( 4.0 * audioBarPhase, sceneTime / 7.0 );
    vec2 on = exp( 3.0 * ( cos( turn - 0.6 * ( 1.0 - cos( turn ) ) ) - 1.0 ) );
    return mix( on.x, on.y, clamp( audioAmbient, 0.0, 1.0 ) );
}

/**  What the bridge does to a spot below it: its shadow, and the light of its lamps and strings.
 *
 * @param p      The spot. (in)
 * @param a      The weather. (in)
 * @param soft   How wide a shadow's edge is, metres. (in)
 * @param light  The light that falls on it. (out)
 *
 * @return
 *   0 in the shadow .. 1 in the light.
 **/
float under( vec3 p, Air a, float soft, out vec3 light )
{
    float run = max( length( a.l.xz ), 1e-3 ), climb = a.l.y / run, open = 1.0;
    vec2  lh = a.l.xz / run;
    // the deck
    float s = -p.y / climb, w = soft + 0.010 * max( s, 0.0 );
    if ( s > 0.0 )
        open *= 1.0 - 0.80 * ( 1.0 - smoothstep( 12.5 - w, 13.5 + w, abs( p.x + lh.x * s ) ) );
    for ( int i = -1; i < 2; i += 2 ) // the legs of the towers and the cables, each in its upright plane
    {
        s = ( float( i ) * PLANE - p.x ) / lh.x;
        float y = p.y + s * climb, z = p.z + s * lh.y;
        if ( s < 6.0 || y > TOP + 4.0 )
            continue;
        w = soft + 0.008 * s;
        float off = abs( z - SPAN * floor( z / SPAN + 0.5 ) ) * abs( lh.x );
        open *= 1.0
                - 0.88 * ( 1.0 - smoothstep( 1.8, 3.4 + w, off ) ) * ( 1.0 - smoothstep( TOP - 2.0, TOP + 4.0, y ) );
        vec3 c = cable( z );
        open *= 1.0
                - 0.9 / ( 0.9 + 0.8 * w )
                      * ( 1.0 - smoothstep( 0.3, 0.6 + w, abs( y - c.x ) / sqrt( 1.0 + c.y * c.y ) ) );
    }
    float z0 = SPAN * floor( ( p.z + lh.y * 200.0 ) / SPAN + 0.5 ); // the struts between the legs
    s = ( z0 - p.z ) / ( abs( lh.y ) < 0.05 ? 0.05 : lh.y );
    if ( s > 6.0 && abs( p.x + s * lh.x ) < PLANE )
    {
        vec4 h = smoothstep( vec4( 1.6 ), vec4( 2.6 + soft + 0.008 * s ), abs( STRUTS - p.y - s * climb ) );
        open *= 0.2 + 0.8 * min( min( h.x, h.y ), min( h.z, h.w ) );
    }
    // the road lamps shine past the deck's edge; the strings glow on either side
    float deep = max( -p.y, 1.0 ), off = abs( p.x ), u = cable( p.z ).z;
    light = WARM * 95.0 / ( off * off + deep * deep + 300.0 ) * smoothstep( 13.0, 13.0 + 0.9 * deep, off );
    float loud = 0.0;
    for ( int i = -1; i < 2; ++i )
        loud += loudness( clamp( u + 0.16 * float( i ), 0.0, 1.0 ) ) / 3.0;
    light += tone( u ) * loud * ( 0.25 + 0.75 * u ) * 170.0 / ( off * off + deep * deep + 1200.0 );
    return open;
}

/**  The fog's top over its mean height, with its slope.
 *
 * @param p       The place, metres. (in)
 * @param stride  Distance to the next sample: nothing finer is drawn. (in)
 *
 * @return
 *   The height (x), metres, and its slope (yz).
 **/
vec3 crest( vec2 p, float stride )
{
    vec2  across = vec2( 0.0052, 0.0026 );
    vec3  sum = vec3( 0.0 );
    float amp = CREST.x;
    mat2  m = mat2( 0.96, 0.28, -0.28, 0.96 );
    vec2  drift = vec2( 1.9, -2.6 ) * sceneTime;
    for ( int i = 0; i < 4; ++i )
    {
        float keep = 1.0 - smoothstep( 0.30, 0.75, stride * across.x );
        if ( keep <= 0.0 )
            break;
        vec2 fine = 0.36 * across.yx;
        vec3 v = 0.8 * roundNoise( ( m * ( p + drift ) ) * fine + 17.0 * float( i ) );
        // long waves, on them puffs; the crease between two puffs is as wide as a step, or the light on it would turn
        // over between two slices and draw rings
        float w = stride * across.x, x = v.x, root = sqrt( x * x + 0.03 + 4.0 * w * w );
        float y = i == 0 ? x : 1.0 - 1.9 * root;
        vec2  g = v.yz * fine * ( i == 0 ? 1.0 : -1.9 * x / root );
        sum += amp * keep * vec3( y, transpose( m ) * g );
        amp *= 0.42;
        across = i == 0 ? vec2( 0.0122 ) : across * 2.35; // the waves are long, the puffs round
        drift *= 1.35;
        m = m * mat2( 0.80, 0.60, -0.60, 0.80 );
    }
    return sum;
}

/**  The towns under the fog: warm light that comes up through it.
 *
 * @param p  The place, metres. (in)
 *
 * @return
 *   Their light.
 **/
vec3 towns( vec2 p )
{
    vec3 sum = vec3( 0.0 );
    for ( int i = 0; i < 9; ++i )
    {
        vec3  h = dice( float( i ) * 7.3 + 20.1 );
        vec2  at = vec2( 1700.0 * ( h.x - 0.5 ), 130.0 + 270.0 * float( i ) + 160.0 * ( h.y - 0.5 ) ) - p;
        float r = 85.0 + 130.0 * h.z;
        float g = exp( -dot( at, at ) / ( r * r ) );
        sum += g * ( 0.15 + 1.2 * band( 2 + 3 * i ) ) * mix( vec3( 1.0, 0.46, 0.14 ), vec3( 0.95, 0.74, 0.50 ), h.y );
    }
    return sum * ( 1.0 + 0.4 * audioKick );
}

/**  The sea of fog along a ray: to its skin in long steps, from there through the vapour in thin slices.
 *
 * @param d    View direction (unit). (in)
 * @param far  Distance to the surface behind it, metres. (in)
 * @param a    The weather. (in)
 * @param px   Width of a pixel in radians. (in)
 * @param at   Distance to the fog, metres; far away where there is none. (out)
 *
 * @return
 *   Its light (rgb) and how much of what is behind still shows (a).
 **/
vec4 fogSea( vec3 d, float far, Air a, float px, out float at )
{
    const vec4 none = vec4( 0.0, 0.0, 0.0, 1.0 );
    at = 1.0e5;
    float over = smoothstep( 0.08, 0.40, -d.y ), skin = mix( SKIN.x, SKIN.y, over ); // from above its puffs are crisper
    float top = FOG + CREST.y - vEye.y, low = FOG - CREST.z - vEye.y;
    if ( top < 0.0 && d.y > -1e-3 )
        return none;
    float t0 = top < 0.0 ? top / d.y : 0.0;
    float t1 = d.y < -1e-3 ? low / d.y : d.y > 1e-3 ? max( top, 0.0 ) / d.y
                                                    : 5000.0;
    float end = min( min( t1, far ), 5000.0 );
    if ( t0 >= end )
        return none;
    // the skin: where the ray first dips into the vapour
    float last = min( t1, 5000.0 ), dt = max( ( last - t0 ) / 16.0, 10.0 ), before = t0, was = -99.0, t = -1.0;
    for ( int i = 0; i < 17 && before < last; ++i )
    {
        float z = min( t0 + float( i ) * dt, last );
        float deep = FOG + skin + crest( vEye.xz + d.xz * z, max( 0.3 * dt, 12.0 ) ).x - vEye.y - d.y * z;
        if ( deep > 0.0 )
        {
            t = i == 0 ? z : mix( before, z, was / min( was - deep, -1e-3 ) );
            break;
        }
        before = z;
        was = deep;
    }
    if ( t < 0.0 )
        return none;
    float thick = mix( 1.7, 1.1, over ) / max( abs( d.y ) + 0.012, 0.05 ), lo = max( t - 1.5 * dt, t0 ), hi = t + dt;
    for ( int i = 0; i < 2; ++i ) // to the skin itself, now with all that a pixel can show
    {
        vec3  h = crest( vEye.xz + d.xz * t, max( 1.25 * thick, 1.5 * px * t ) );
        float deep = FOG + skin + h.x - vEye.y - d.y * t, steep = d.y - dot( h.yz, d.xz );
        if ( deep > 0.0 )
            hi = t;
        else
            lo = t;
        float next = t + deep / min( steep, -0.004 );
        t = next > lo && next < hi ? next : 0.5 * ( lo + hi );
    }
    if ( t >= far )
        return none;
    float left = 1.0, mean = 0.0, c = max( dot( d, a.l ), 0.0 );
    float road = pow( max( dot( normalize( d.xz ), normalize( a.l.xz ) ), 0.0 ), 14.0 ); // under the light: its road
    float ahead = 0.40 + 1.05 * pow( c, 6.0 ) + 0.55 * road; // it comes through the crests towards us
    vec3  sum = vec3( 0.0 ), lift = vec3( 0.0 ), cool = a.zen * 1.6 + a.hor * 0.22;
    t += 0.5 * thick;
    vec3 here = crest( vEye.xz + d.xz * t, max( 1.25 * thick, 1.5 * px * t ) ), next2 = here;
    for ( int i = 0; i < 16; ++i )
    {
        float part = clamp( ( far - t ) / thick + 0.5, 0.0, 1.0 ); // the slice a tower or a blade stands in
        if ( part <= 0.0 )
            break;
        vec3 p = vEye + d * t, h;
        if ( i % 2 == 0 ) // its height at every second slice, between them the mean of both
        {
            here = next2;
            next2 = crest( p.xz + d.xz * 2.0 * thick, max( 1.25 * thick, 1.5 * px * t ) );
            h = here;
        }
        else
            h = 0.5 * ( here + next2 );
        float deep = FOG + h.x - p.y, dens = smoothstep( -skin, 1.6 * skin, deep );
        float cut = left * ( 1.0 - exp( -mix( 0.11, 0.26, over ) * dens * thick * part ) );
        vec3  n = normalize( vec3( -2.2 * h.y, 1.0, -2.2 * h.z ) );
        float face = smoothstep( -0.05, 0.80, dot( n, a.l ) ), high = clamp( 0.5 + 0.022 * h.x, 0.0, 1.0 );
        sum += cut
               * ( cool * ( 0.35 + 0.65 * high )
                   + a.sun * ahead
                         * ( ( 0.03 + 1.05 * face ) * ( 0.10 + 0.90 * high * high )
                             + 0.20 * ( 1.0 - dens ) * high * high ) );
        lift += cut * n;
        mean += cut * t;
        left -= cut;
        t += thick;
        if ( left < 0.01 )
            break;
    }
    float leak = d.y < 0.0 && far > t ? left : 0.0; // what a crest lets through is more fog
    sum += leak * cool * 0.5;
    mean += leak * t;
    left -= leak;
    lift.y += leak;
    float all = 1.0 - left;
    if ( all <= 0.002 )
        return none;
    mean /= all;
    vec3  p = vEye + d * mean, n = normalize( lift );
    vec3  light;
    float open = under( p, a, 2.0 + 0.004 * mean, light );
    sum *= mix( 0.30, 1.0, open );
    sum += all
           * ( light * ( 0.35 + 0.65 * max( n.y, 0.0 ) )
               + towns( p.xz ) * 0.20 * clamp( 1.0 - 0.025 * ( p.y - FOG ), 0.2, 1.6 ) );
    sum = mix( haze( d, a ) * all, sum, exp( -mean / a.reach ) );
    at = mean + 400.0 * left * left;
    return vec4( sum, left );
}

/**  The strings of the harp along a ray, with a lamp at the head of each.
 *
 * @param d    View direction (unit). (in)
 * @param far  Distance to the surface behind them. (in)
 * @param a    The weather. (in)
 * @param px   Width of a pixel in radians. (in)
 *
 * @return
 *   Their light.
 **/
vec3 strings( vec3 d, float far, Air a, float px )
{
    vec3  sum = vec3( 0.0 );
    float flat_ = max( length( d.xz ), 1e-4 ), side = max( abs( d.x ) / flat_, 1e-4 );
    for ( int i = -1; i < 2; i += 2 )
    {
        float t = ( float( i ) * PLANE - vEye.x ) / ( abs( d.x ) < 1e-5 ? 1e-5 : d.x );
        if ( t < 0.5 || t > 5000.0 )
            continue;
        vec3  q = vEye + d * t;
        float z = STEP * ( floor( q.z / STEP ) + 0.5 ), clear = exp( -0.7 * t / a.reach );
        vec3  c = cable( z );
        float e = abs( q.z - z ) * side, r = max( 0.085, 0.75 * px * t ), show = smoothstep( -1.2, 0.4, far - t );
        // a string shines from the roadway up as far as its band is loud
        float loud = loudness( c.z ), level = 1.0 + ( c.x - 1.0 ) * loud, up = smoothstep( 0.2, 1.4, q.y );
        float lit = up * ( 1.0 - smoothstep( level - 1.5, level + 0.5, q.y ) ) * smoothstep( 0.02, 0.12, loud );
        float head = up * exp( -0.35 * abs( q.y - level ) ) * smoothstep( 0.02, 0.12, loud );
        float rope = up * ( 1.0 - smoothstep( c.x - 0.8, c.x + 0.2, q.y ) ), thin = min( 1.0, 0.11 / r + 0.04 );
        float core = exp( -e * e / ( r * r ) ) * thin;
        sum += show * clear
               * ( rope * core * ( a.sun * 0.16 + a.hor * 0.5 )
                   + tone( c.z )
                         * ( lit * ( core * 2.2 + 0.075 * exp( -e / 0.9 ) + 0.020 * exp( -e / 3.0 ) )
                             + head * core * 2.5 ) );
        // the lamp at its head: the nearest one along the cable, not along the roadway
        float hang = c.y * ( c.x - q.y ) / ( STEP * ( c.y * c.y + side * side ) );
        z -= STEP * clamp( floor( hang + 0.5 ), -12.0, 12.0 );
        c = cable( z );
        vec3  o = vec3( float( i ) * PLANE, c.x + 1.0, z ) - vEye;
        float tl = dot( o, d );
        o -= d * tl;
        r = max( 0.20, 0.95 * px * tl );
        float o2 = dot( o, o ), run = runner( c.z );
        sum += step( 1.0, tl ) * smoothstep( -2.0, 0.5, far - tl ) * exp( -0.7 * tl / a.reach )
               * ( exp( -o2 / ( r * r ) ) * min( 1.0, 0.35 / r + 0.05 ) + 0.05 * exp( -sqrt( o2 ) / 2.2 ) )
               * ( vec3( 1.0, 0.84, 0.62 ) * 0.75 + mix( vec3( 1.0 ), tone( c.z ), 0.4 ) * 7.0 * run );
    }
    return sum;
}

/**  A row of lights along the bridge: the one nearest to a ray.
 *
 * @param d     View direction (unit). (in)
 * @param at    Where the row runs: x and y. (in)
 * @param gap   From light to light, metres. (in)
 * @param from  Where the row starts, metres. (in)
 * @param tail  Half the length of a light drawn out along the row, metres. (in)
 * @param k     Its number. (out)
 *
 * @return
 *   How far the ray passes it (x) and its distance (y), metres.
 **/
vec2 row( vec3 d, vec2 at, float gap, float from, float tail, out float k )
{
    float t = clamp( dot( at - vEye.xy, d.xy ) / max( dot( d.xy, d.xy ), 1e-7 ), 0.0, 6000.0 ), z = vEye.z + d.z * t;
    k = floor( ( z - from ) / gap + 0.5 );
    float mid = from + gap * k;
    vec3  o = vec3( at, mid + clamp( z - mid, -tail, tail ) ) - vEye;
    float to = dot( o, d );
    return vec2( length( o - d * to ), to );
}

/**  The lamps along the roadway, the traffic's lights, and the beacons on the towers.
 *
 * @param d    View direction (unit). (in)
 * @param far  Distance to the surface behind them. (in)
 * @param a    The weather. (in)
 * @param px   Width of a pixel in radians. (in)
 *
 * @return
 *   Their light.
 **/
vec3 lamps( vec3 d, float far, Air a, float px )
{
    vec3  sum = vec3( 0.0 );
    float k;
    for ( int i = 0; i < 2; ++i )
    {
        vec2  s = row( d, vec2( i == 0 ? POSTS.x : -POSTS.x, POSTS.y ), BAY, 0.5 * BAY, 0.4, k );
        float r = max( 0.26, 1.0 * px * s.y );
        sum += WARM * step( 1.0, s.y ) * smoothstep( -1.5, 0.5, far - s.y ) * exp( -0.7 * s.y / a.reach )
               * ( exp( -s.x * s.x / ( r * r ) ) * min( 1.0, 0.5 / r + 0.05 ) * 2.6
                   + 0.10 * exp( -s.x / 2.0 ) + 0.020 * exp( -s.x / 9.0 ) );
        for ( int j = 0; j < 2; ++j ) // the traffic: away from us on the right, towards us on the left
        {
            float way = i == 0 ? 1.0 : -1.0, lane = i == 0 ? 0.0 : 1.0;
            float pace = ( j == 0 ? 17.0 : 13.0 ) * sceneTime + 90.0 * sceneAdvance;
            s = row( d, vec2( way * ( j == 0 ? 2.8 : 6.4 ), 0.8 ), 46.0, way * pace, 3.5, k );
            vec3 h = dice( mod( k, 512.0 ) + 71.0 * float( j ) + 531.0 * lane );
            vec3 col = i == 0 ? vec3( 1.0, 0.07, 0.03 ) : vec3( 1.0, 0.88, 0.70 );
            r = max( 0.16, 0.9 * px * s.y );
            sum += col * step( 0.35, h.x ) * ( 0.5 + 0.8 * h.y ) * step( 1.0, s.y ) * smoothstep( -1.5, 0.5, far - s.y )
                   * exp( -0.7 * s.y / a.reach )
                   * ( exp( -s.x * s.x / ( r * r ) ) * min( 1.0, 0.25 / r + 0.03 ) * 1.6 + 0.030 * exp( -s.x / 1.6 ) );
        }
        // the beacons
        s = row( d, vec2( i == 0 ? PLANE : -PLANE, TOP + 8.1 ), SPAN, 0.0, 0.0, k );
        r = max( 0.42, 1.2 * px * s.y );
        float glow = ( 0.12 + flash() ) * ( 1.0 + 0.4 * audioKick );
        sum += RED * glow * step( 1.0, s.y ) * smoothstep( -3.0, 0.5, far - s.y ) * exp( -0.7 * s.y / a.reach )
               * ( exp( -s.x * s.x / ( r * r ) ) * min( 1.0, 0.8 / r + 0.10 ) * 5.0
                   + 0.26 * exp( -s.x / 11.0 ) / ( 1.0 + 0.1 * s.x ) );
    }
    return sum;
}

/**  The tangent frame of a textured surface, from the derivatives of position and texture coordinate.
 *
 * @param n   The surface normal. (in)
 * @param p   The position (world). (in)
 * @param uv  The texture coordinate. (in)
 *
 * @return
 *   Tangent, bitangent and normal as the columns of a matrix.
 **/
mat3 cotangentFrame( vec3 n, vec3 p, vec2 uv )
{
    vec3  dp1 = dFdx( p ), dp2 = dFdy( p );
    vec2  du1 = dFdx( uv ), du2 = dFdy( uv );
    vec3  dp2perp = cross( dp2, n );
    vec3  dp1perp = cross( n, dp1 );
    vec3  t = dp2perp * du1.x + dp1perp * du2.x;
    vec3  b = dp2perp * du1.y + dp1perp * du2.y;
    float inv = inversesqrt( max( max( dot( t, t ), dot( b, b ) ), 1e-12 ) );
    // The world is left-handed (z runs away from the camera), which turns both axes round; the loader has turned the
    // map's green already (MeshImport.cpp), so only t is left to turn back.
    return mat3( -t * inv, b * inv, n );
}

/**  The bridge's surface in the light of its place.
 *
 * @param d  View direction (unit). (in)
 * @param a  The weather. (in)
 *
 * @return
 *   The light it sends to the camera.
 **/
vec3 machine( vec3 d, Air a )
{
    bool tower = vPart == 1;
    vec4 t0 = tower ? texture( texMeshMaterial, vec3( vUV, 0.0 ) ) : texture( texMeshMaterial2, vec3( vUV, 0.0 ) );
    vec3 mr = tower ? texture( texMeshMaterial, vec3( vUV, 1.0 ) ).rgb
                    : texture( texMeshMaterial2, vec3( vUV, 1.0 ) ).rgb;
    vec3 m = tower ? texture( texMeshMaterial, vec3( vUV, 2.0 ) ).rgb
                   : texture( texMeshMaterial2, vec3( vUV, 2.0 ) ).rgb;
    m = m * 2.0 - 1.0;
    vec3  base = pow( t0.rgb, vec3( 2.2 ) ), p = vEye + vPos;
    vec3  n = normalize( cotangentFrame( normalize( vNormal ), vPos, vUV ) * normalize( m + vec3( 0.0, 0.0, 1e-3 ) ) );
    float lit = t0.a * t0.a, rough = clamp( mr.g, 0.12, 1.0 ), nv = max( dot( n, -d ), 0.0 );
    vec3  f0 = mix( vec3( 0.04 ), base, mr.b ), diff = base * ( 1.0 - 0.8 * mr.b ), light = vec3( 0.0 );
    float open = 1.0;
    if ( vPart == 2 )
        open = p.y > -0.6 && n.y > 0.3 ? under( p, a, 0.3, light ) : 0.35;
    open *= smoothstep( 0.0, 0.30, nv ); // what is seen edge-on is less than a pixel wide
    vec3  h = normalize( a.l - d );
    float gloss = 2.0 / ( pow( rough, 4.0 ) + 0.004 ), nl = max( dot( n, a.l ), 0.0 );
    float spec = min( pow( max( dot( n, h ), 0.0 ), gloss ) * ( gloss + 2.0 ) * 0.125, 6.0 )
                 * step( 0.0, dot( n, a.l ) );
    vec3  above = a.zen * 1.1 + a.hor * 0.20, below = a.hor * 0.34 + a.sun * 0.040;
    vec3  col = diff * ( mix( below, above, 0.5 + 0.5 * n.y ) + a.sun * 2.0 * nl * open );
    col += haze( reflect( d, n ), a ) * ( f0 + 0.55 * pow( 1.0 - nv, 4.0 ) ) * ( 1.0 - 0.7 * rough );
    col += a.sun * spec * open * ( f0 + 0.10 );
    // the painted light: road lamps on the deck, floodlights up the towers
    vec3 flood = tower ? vec3( 1.0, 0.76, 0.50 ) * ( 1.15 + 0.55 * audioSwell ) : WARM * 0.95;
    col += flood * lit * ( diff + 0.25 * f0 );
    // the strings beside it
    vec3  c = cable( p.z );
    float off = abs( abs( p.x ) - PLANE );
    if ( p.y > -2.0 && p.y < c.x + 1.0 )
        col += tone( c.z ) * loudness( c.z ) * smoothstep( 1.0, 0.0, p.y / c.x - loudness( c.z ) ) * diff * 0.9
               / ( 1.0 + 0.25 * off );
    if ( vPart == 3 )
        col += diff * ( vec3( 1.0, 0.84, 0.62 ) * 0.25 + tone( c.z ) * 3.0 * runner( c.z ) );
    if ( mr.r > 0.05 )
        col += mr.r * ( tower && p.y > TOP + 5.0 ? RED * ( 0.6 + 5.0 * flash() ) : base * 2.4 );
    return col;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    if ( vPart > 0 && gl_FrontFacing )
        discard; // the inside of a surface (the world is left-handed: what faces us runs clockwise)
    float dist = length( vPos );
    vec3  d = vPos / max( dist, 1e-4 );
    float px = clamp( length( fwidth( d ) ), 1e-4, 0.01 );
    Air   a = weather();
    vec3  col = vec3( 0.0 );
    float far = 1.0e5, at;
    if ( vPart > 0 )
    {
        far = dist;
        col = mix( haze( d, a ), machine( d, a ), exp( -dist / a.reach ) );
    }
    vec4 fog = fogSea( d, far, a, px, at );
    if ( vPart == 0 && fog.a > 0.002 )
        col = heaven( d, a, px );
    col = col * fog.a + fog.rgb;
    far = min( far, at );
    col += strings( d, far, a, px ) + lamps( d, far, a, px );
    vec3 show = pow( 1.0 - exp( -1.55 * col ), vec3( 0.4545 ) );
    fragColor = vec4( show + 0.10 * min( max( col - 1.4, 0.0 ), 6.0 ), 1.0 ); // the lamps' surplus feeds the bloom
}
