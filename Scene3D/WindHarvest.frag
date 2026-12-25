#version 330 core
/*****************************************************************************\
 *                              WindHarvest.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  WIND HARVEST: a wind farm that stands in a sea of fog, or in the sea, by the light of the moon or the last of the
 *  day.
 *
 *  Seventy-two turbines, a hundred and forty metres to the hub, stand in rows as far as the haze lets one see.  The low
 *  light draws every tower and every turning blade as a shadow across the fog; red beacons on the nacelles flash row
 *  after row, and lamps at the tips of the blades go round in the haze; under the fog lie towns, above the water the
 *  foundations' yellow lanterns.
 *
 *    audioBarPhase -> the beacons: a row on every beat (over a drone: a row in 1.75 seconds; light only)
 *    sceneAdvance  -> the rotors turn faster where the music has more in it (a few turns a minute)
 *    audioSpectrum -> the lamps at the blades' tips, half way up and at sea, lane by lane, and the towns under the fog
 *                     (light only)
 *    audioSwell    -> the light in the haze (light only)
 *    audioKick     -> the beacons and the towns (light only)
 *
 *  Per entry: skyP 0 a night with a moon, 1 the last glow of the day, 2 the sun just up; seaP 0 fog, 1 open water;
 *  viewP 0 along a lane between the rows, 1 over the farm, 2 low, up at the blades, 3 on a nacelle's back; windP the
 *  wind's direction, tintP a turn of the hue.  Models: Tools/workshop/machines.py, tower() and rotor(), as often as
 *  the entry has instances.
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
uniform sampler2DArray texMeshMaterial;       ///< The tower's material (colour, roughness and own light, normals).
uniform sampler2DArray texMeshMaterial2;      ///< The rotor's material.

uniform float windP; ///< Where the wind comes from, radians: 0 the rotors look away from the camera, pi at it.
uniform float skyP;  ///< 0 a night with a moon, 1 the last glow of the day, 2 the sun just up.
uniform float seaP;  ///< 0 a sea of fog, 1 open water.
uniform float tintP; ///< A turn of the hue, radians.

in vec2          vUV;     ///< Material texture coordinate.
centroid in vec3 vNormal; ///< Surface normal, where the triangle covers the pixel: beyond its edge it points anywhere.
in vec3          vPos;    ///< Position relative to the camera, along the world's axes.
in vec3          vLocal;  ///< Position in the model's own frame, metres.
flat in int      vPart;   ///< 0 the sky, 1 a tower with its nacelle, 2 a rotor.
flat in int      vId;     ///< The turbine's number.
flat in vec3     vEye;    ///< The camera's place.

const float HUB = 140.0;                          ///< Height of the hub over the tower's foot.
const float REACH = 6.2;                          ///< The hub's distance before the tower's axis.
const float TILT = 0.070;                         ///< The shaft's tilt, radians.
const vec2  TIP = vec2( 74.8, 4.5 );              ///< Where a blade ends: from the hub, before its plane, metres.
const vec3  LAMP = vec3( 1.75, 5.28, -6.35 );     ///< The two beacons on the nacelle, from its axis (x both ways).
const int   COLS = 8;                             ///< Turbines in a row.
const int   ROWS = 9;                             ///< Rows.
const vec2  WIDE = vec2( 95.0, 112.0 );           ///< How far from a line it matters, metres: its shadow, its lamps.
const vec2  GRID = vec2( 260.0, 330.0 );          ///< Distance of the turbines across and along, metres.
const vec2  FIRST = vec2( -3.5, -0.6 );           ///< Place of the first one, in steps of the grid.
const vec3  SCATTER = vec3( 44.0, 22.0, 120.0 );  ///< How far they stand from it, how the ground rises and falls.
const vec4  SPIN = vec4( 0.25, 2.6, 0.92, 0.16 ); ///< A rotor's pace (rad/s), the music's share, and their spread.
const vec2  DICE = vec2( 3.7, 61.3 );             ///< Where chance starts: for the places, for the rotors.
const float FOG = 62.0;                           ///< Mean height of the fog's top over the feet of the towers.
const vec2  SKIN = vec2( 7.0, 4.0 );              ///< How deep the fog's skin is, metres: seen along it, from above.
const vec3  CREST = vec3( 17.0, 32.0, 34.0 );     ///< Height of its long waves; no crest is higher, no trough deeper.
const float WATER = -17.0;                        ///< Height of the water over the feet of the towers.
const float GLIM = 0.07;                          ///< What the beacons glow with between two flashes.
const vec3  RED = vec3( 1.0, 0.055, 0.030 );      ///< The beacons' light.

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

/**  Where a turbine stands: the foot of its tower (the same function in the .vert).
 *
 * @param i  Its number. (in)
 *
 * @return
 *   The place, metres.
 **/
vec3 foot( int i )
{
    vec3 h = dice( float( i ) + DICE.x ) - 0.5;
    vec2 g = ( vec2( float( i % COLS ), float( i / COLS ) ) + FIRST ) * GRID;
    return vec3( g.x, 0.0, g.y ) + SCATTER * h * vec3( 1.0, seaP > 0.5 ? 0.0 : 1.0, 1.0 ); // the sea is level
}

/**  A turbine beside a line over the ground: the two next to it in every row it crosses, or in every column if it
 * runs rather that way.
 *
 * @param p  A place on the line. (in)
 * @param d  Its direction. (in)
 * @param k  Which one: two for every row (or column), see stretch(). (in)
 *
 * @return
 *   The turbine's number; -1 where the farm has none.
 *
 * None that stands less than 120 m off is missed, wherever chance has put it.
 **/
int beside( vec2 p, vec2 d, int k )
{
    bool along = abs( d.y ) >= abs( d.x ); // it crosses the rows
    vec2 g = along ? GRID : GRID.yx, first = along ? FIRST : FIRST.yx;
    p = along ? p : p.yx;
    d = along ? d : d.yx;
    float at = p.x + d.x / d.y * ( ( float( k / 2 ) + first.y ) * g.y - p.y );
    ivec2 c = ivec2( int( floor( at / g.x - first.x ) ) + k % 2, k / 2 );
    c = along ? c : c.yx;
    return c.x < 0 || c.x >= COLS || c.y < 0 || c.y >= ROWS ? -1 : c.y * COLS + c.x;
}

/**  Which of the turbines beside a line stand beside a stretch of it: the numbers beside() takes.
 *
 * @param p     A place on the line. (in)
 * @param d     Its direction (unit). (in)
 * @param from  Where the stretch begins, metres from the place. (in)
 * @param to    Where it ends. (in)
 *
 * @return
 *   The first number and the one after the last.
 **/
ivec2 stretch( vec2 p, vec2 d, float from, float to )
{
    bool along = abs( d.y ) >= abs( d.x );
    vec2 a = along ? vec2( p.y, d.y ) : vec2( p.x, d.x ), z = a.x + a.y * vec2( from, to );
    vec2 g = along ? vec2( GRID.y, FIRST.y ) : vec2( GRID.x, FIRST.x );
    // a turbine stands up to 60 m from its row, and matters up to WIDE from the stretch
    float lo = ( min( z.x, z.y ) - WIDE.y - 62.0 ) / g.x - g.y, hi = ( max( z.x, z.y ) + WIDE.y + 62.0 ) / g.x - g.y;
    return 2
           * ivec2( int( ceil( max( lo, 0.0 ) ) ), int( floor( min( hi, float( along ? ROWS : COLS ) - 1.0 ) ) ) + 1 );
}

/**  How far a rotor has turned (the same function in the .vert).
 *
 * @param i  The turbine's number. (in)
 *
 * @return
 *   The angle, radians.
 **/
float spun( int i )
{
    vec3 h = dice( float( i ) + DICE.y );
    return 6.2831853 * h.x + ( SPIN.z + SPIN.w * h.y ) * ( SPIN.x * sceneTime + SPIN.y * sceneAdvance );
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

/**  The beacons' wave: how bright a turbine's red lamps are now.
 *
 * @param i  The turbine's number. (in)
 *
 * @return
 *   0 between the flashes .. 1.
 *
 * Two clocks side by side, each soft all round its circle: the bar, a row on every beat, and over a drone, whose bar
 * stands still, seven seconds.  A flash comes up fast and dies away slowly.
 **/
float pulse( int i )
{
    float at = 0.25 * float( i / COLS ) + 0.006 * float( i % COLS );
    vec2  turn = 6.2831853 * ( vec2( audioBarPhase, sceneTime / 7.0 ) - at );
    vec2  flash = exp( 7.0 * ( cos( turn - 0.6 * ( 1.0 - cos( turn ) ) ) - 1.0 ) );
    return mix( flash.x, flash.y, clamp( audioAmbient, 0.0, 1.0 ) );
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

/**  How loud a turbine's part of the music is: every lane of the farm is a band, the bass on one side, the treble,
 * which is weaker in most music, raised on the other.
 *
 * @param i  The turbine's number. (in)
 *
 * @return
 *   0..1.
 **/
float lane( int i )
{
    int c = i % COLS;
    return min( band( 2 + 3 * c ) * ( 0.9 + 0.13 * float( c ) ), 1.0 );
}

/**  What the turbines do to a spot: the shadows they throw, and their red light.
 *
 * @param p     The spot. (in)
 * @param nrm   Its normal. (in)
 * @param a     The weather. (in)
 * @param own   The turbine it belongs to, -1 none. (in)
 * @param soft  How much wider than the blade a shadow's edge is, metres. (in)
 * @param red   The beacons' light on it, 0..1. (out)
 *
 * @return
 *   0 in the shadow .. 1 in the light.
 **/
float under( vec3 p, vec3 nrm, Air a, int own, float soft, out float red )
{
    vec3  ax = vec3( sin( windP ), 0.0, cos( windP ) ), side = vec3( ax.z, 0.0, -ax.x );
    float run = max( length( a.l.xz ), 1e-3 ), climb = a.l.y / run, k = dot( a.l, ax );
    vec2  lh = a.l.xz / run;
    k = abs( k ) < 0.05 ? 0.05 : k;
    float open = 1.0;
    ivec2 near = stretch( p.xz, lh, 0.0, ( HUB + 95.0 - p.y ) / climb ); // farther off no shadow comes down to here
    for ( int n = near.x; n < near.y; ++n )
    {
        int i = beside( p.xz, lh, n );
        if ( i < 0 )
            continue;
        vec3  f = foot( i );
        vec2  d = f.xz - p.xz;
        float s = dot( d, lh ), off = abs( d.x * lh.y - d.y * lh.x );
        if ( off > WIDE.x || s < -WIDE.x )
            continue; // the light passes it by
        vec3  hub = f + vec3( 0.0, HUB, 0.0 ) + ax * REACH;
        float w = soft + 0.006 * max( s, 0.0 ), dark = 0.0;
        if ( i != own )
            dark = ( 1.0 - smoothstep( 1.4, 2.6 + w, off ) ) * smoothstep( 2.0, 9.0, s )
                   * ( 1.0 - smoothstep( HUB - 4.0, HUB + 5.0, p.y + s * climb - f.y ) );
        float u = dot( hub - p, ax ) / k; // how far along the light the rotor's plane is
        vec3  q = p + a.l * u - hub;
        float r = length( q );
        if ( u > 5.0 && r < 82.0 )
        {
            float ang = atan( -dot( q, side ), q.y ) - spun( i );
            float e = abs( fract( ang / 2.0943951 ) - 0.5 ) * 2.0943951; // 0 between two blades .. on one
            float gap = r * sin( min( 1.0471976 - e, 1.5 ) );            // metres beside the nearest blade
            float pair = mix( 2.1, 0.55, smoothstep( 14.0, 72.0, r ) );
            dark = max( dark, ( 1.0 - smoothstep( 0.5 * pair, pair + 0.6 * w, gap ) )
                                  * ( 1.0 - smoothstep( 72.0, 78.0, r ) ) * 2.0 * pair / ( 2.0 * pair + 0.5 * w ) );
        }
        open *= 1.0 - 0.88 * dark;
    }
    red = 0.0;
    ivec2 mid = ivec2( floor( p.xz / GRID - FIRST + 0.5 ) );
    for ( int n = 0; n < 9; ++n ) // the beacons round about
    {
        ivec2 c = mid + ivec2( n % 3, n / 3 ) - 1;
        if ( c.x < 0 || c.x >= COLS || c.y < 0 || c.y >= ROWS )
            continue;
        int   i = c.y * COLS + c.x;
        vec3  b = foot( i ) + vec3( 0.0, HUB + LAMP.y, 0.0 ) + ax * LAMP.z - p;
        float b2 = dot( b, b ), far = length( b.xz );
        if ( far < 360.0 )
            red += pulse( i ) * max( dot( nrm, b ) / sqrt( b2 ) + 0.15, 0.0 ) / ( b2 + 80.0 )
                   * smoothstep( 360.0, 200.0, far );
    }
    red *= 900.0 * ( 1.0 + 0.4 * audioKick );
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
    float red, open = under( p, n, a, -1, 2.0 + 0.004 * mean, red );
    sum *= mix( 0.36, 1.0, open );
    sum += all * ( RED * red * 0.62 + towns( p.xz ) * 0.20 * clamp( 1.0 - 0.025 * ( p.y - FOG ), 0.2, 1.6 ) );
    sum = mix( haze( d, a ) * all, sum, exp( -mean / a.reach ) );
    at = mean + 400.0 * left * left;
    return vec4( sum, left );
}

/**  The open water in a direction: the sky in it, the moon's road, the lamps' long reflections.
 *
 * @param d   View direction (unit, down). (in)
 * @param t   Distance to it. (in)
 * @param a   The weather. (in)
 * @param px  Width of a pixel in radians. (in)
 *
 * @return
 *   Its light.
 **/
vec3 water( vec3 d, float t, Air a, float px )
{
    vec3  p = vEye + d * t;
    float grain = px * t / max( -d.y, 0.03 ); // what a pixel covers of the water, metres
    vec2  g = vec2( 0.0 );
    float rest = 0.0, k = 0.021, amp = 1.15;
    mat2  m = mat2( 0.8, 0.6, -0.6, 0.8 );
    vec2  run = vec2( 1.3, -3.1 );
    for ( int i = 0; i < 6; ++i ) // waves from fifty metres down to one; what is finer than a pixel roughens the water
    {
        float keep = 1.0 - smoothstep( 0.15, 0.6, grain * k );
        vec3  v = slopeNoise( m * ( p.xz + run * sceneTime ) * k * vec2( 1.0, 0.55 ) + 31.0 * float( i ) );
        g += keep * amp * ( transpose( m ) * ( v.yz * k * vec2( 1.0, 0.55 ) ) );
        rest += ( 1.0 - keep ) * amp * amp * k * k * 0.30;
        k *= 1.95;
        amp *= 0.60;
        m = m * mat2( 0.36, 0.93, -0.93, 0.36 );
        run *= 0.82;
    }
    vec3  n = normalize( vec3( -g.x, 1.0, -g.y ) );
    float rough = 0.0012 + rest, look = max( dot( n, -d ), 0.02 );
    float fres = 0.02 + 0.98 * pow( 1.0 - look, 5.0 ) * 0.75;
    vec3  r = reflect( d, n );
    r.y = abs( r.y );
    vec3 col = mix( haze( r, a ), a.zen, 1.0 - exp( -3.6 * r.y ) ) * fres + a.zen * 0.10 + a.hor * 0.012;
    vec3 h = normalize( a.l - d );
    vec2 s = h.xz / max( h.y, 0.05 ) - n.xz / n.y;
    col += a.sun * 0.030 / rough * exp( -dot( s, s ) / ( 4.0 * rough + 0.0040 ) ) * min( 1.0, 0.06 / look ) * 0.35;
    // the lamps: each seen in the water that lies in the right slope between it and us
    vec3  ax = vec3( sin( windP ), 0.0, cos( windP ) );
    float red = 0.0;
    vec3  warm = vec3( 0.0 );
    ivec2 near = stretch( vEye.xz, normalize( d.xz ), 0.0, 6000.0 );
    for ( int n0 = near.x; n0 < near.y; ++n0 )
    {
        int i = beside( vEye.xz, d.xz, n0 );
        if ( i < 0 )
            continue;
        vec3  f = foot( i );
        vec3  b = f + vec3( 0.0, HUB + LAMP.y, 0.0 ) + ax * LAMP.z - p, q = f + vec3( 0.0, 2.0, 0.0 ) - p;
        float lb = length( b ), lq = length( q );
        vec3  hb = b / lb - d, hq = q / lq - d;
        vec2  sb = hb.xz / max( hb.y, 0.02 ) - n.xz / n.y, sq = hq.xz / max( hq.y, 0.02 ) - n.xz / n.y;
        red += ( GLIM + pulse( i ) ) * exp( -dot( sb, sb ) / ( 2.0 * rough + 0.0016 ) ) / ( 1.0 + lb * 0.012 );
        warm += exp( -dot( sq, sq ) / ( 2.0 * rough + 0.0016 ) ) / ( 1.0 + lq * 0.030 )
                * ( 0.25 + 1.2 * lane( i ) );
    }
    col += ( RED * red * 0.55 * ( 1.0 + 0.4 * audioKick ) + vec3( 1.0, 0.66, 0.30 ) * warm * 0.40 )
           * min( 1.0, 0.10 / look );
    return mix( haze( d, a ), col, exp( -t / a.reach ) );
}

/**  The lamps along a ray and the haze that shines round them.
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
    vec3  ax = vec3( sin( windP ), 0.0, cos( windP ) ), side = vec3( ax.z, 0.0, -ax.x ), sum = vec3( 0.0 );
    vec3  level = normalize( vec3( -d.z, 1e-6, d.x ) ); // across the ray: a ring of lamps seen from its side is a line
    vec3  up = vec3( 0.0, 1.0, 0.0 ), shaft = ax * cos( TILT ) + up * sin( TILT ),
          rise = up * cos( TILT ) - ax * sin( TILT );
    float kick = 1.0 + 0.4 * audioKick, apart = LAMP.x * LAMP.x * ( 1.0 - pow( dot( side, d ), 2.0 ) );
    vec2  way = normalize( d.xz );
    ivec2 near = stretch( vEye.xz, way, 0.0, min( far + 12.0, 6000.0 ) * length( d.xz ) );
    for ( int n = near.x; n < near.y; ++n )
    {
        int i = beside( vEye.xz, way, n );
        if ( i < 0 )
            continue;
        vec3  f = foot( i ) - vEye, b = f + vec3( 0.0, HUB + LAMP.y, 0.0 ) + ax * LAMP.z;
        float t = dot( b, d );
        if ( abs( f.x * way.y - f.z * way.x ) > WIDE.y )
            continue;
        vec3  o = b - d * t;
        float e2 = dot( o, o ), glow = GLIM + pulse( i ), clear = exp( -0.7 * t / a.reach );
        if ( t > 1.0 && e2 < 9.0e3 )
        {
            // how far the ray passes the nearer of the two lamps
            float near2 = max( e2 + apart - 2.0 * LAMP.x * abs( dot( o, side ) ), 0.0 ), r = max( 0.34, 1.1 * px * t );
            float core = exp( -near2 / ( r * r ) ) * min( 1.0, 0.75 / r + 0.10 );
            float dist = sqrt( e2 );
            float halo = ( 0.050 * exp( -dist / 16.0 ) / ( 1.0 + 0.10 * dist ) + 0.005 * exp( -dist / 45.0 ) )
                         * smoothstep( 5.0, 150.0, t ) * smoothstep( 94.0, 40.0, dist );
            sum += ( RED
                         * ( core * 5.0 * smoothstep( -5.0, 0.0, far - t )
                             + halo * 6.0 * smoothstep( -12.0, 8.0, far - t ) )
                     + vec3( 0.9, 0.5, 0.35 ) * core * core * 1.5 * smoothstep( -5.0, 0.0, far - t ) )
                   * glow * clear * kick;
        }
        // a lamp at the tip of every blade: each lane plays its band in circles
        float turn = spun( i ), loud = lane( i );
        vec3  hub = f + vec3( 0.0, HUB, 0.0 ) + ax * REACH + shaft * TIP.y;
        vec2  arm = TIP.x * vec2( -sin( turn ), cos( turn ) );
        for ( int k = 0; k < 3; ++k )
        {
            vec3  w = hub + side * arm.x + rise * arm.y;
            float tw = dot( w, d ), rw = max( 0.30, 0.9 * px * tw );
            vec3  v = w - d * tw;
            float v2 = dot( v, v );
            sum += RED
                   * ( exp( -v2 / ( rw * rw ) ) * min( 1.0, 0.6 / rw + 0.06 ) * 2.6 + 0.10 * exp( -sqrt( v2 ) / 5.0 ) )
                   * smoothstep( -2.0, 1.0, far - tw ) * step( 1.0, tw ) * exp( -0.7 * tw / a.reach )
                   * ( 0.05 + 1.35 * loud * ( 0.25 + 0.75 * loud ) );
            arm = vec2( -0.5 * arm.x - 0.8660254 * arm.y, 0.8660254 * arm.x - 0.5 * arm.y ); // a third of a turn on
        }
        // four small lamps round the tower, half way up
        vec3  c = f + vec3( 0.0, 98.0, 0.0 );
        float tc = dot( c, d );
        o = c - d * tc;
        float r = max( 0.26, 0.9 * px * tc ), x = dot( o, level ),
              y = length( vec2( max( abs( x ) - 2.0, 0.0 ), sqrt( max( dot( o, o ) - x * x, 0.0 ) ) ) );
        sum += RED * exp( -y * y / ( r * r ) ) * min( 1.0, 0.5 / r + 0.05 ) * 1.3 * smoothstep( -4.5, 0.0, far - tc )
               * step( 1.0, tc ) * exp( -0.7 * tc / a.reach ) * ( 0.14 + 0.40 * glow + 1.1 * loud );
        if ( seaP > 0.5 ) // the lanterns on the foundations
        {
            c = f + vec3( 0.0, 2.0, 0.0 );
            tc = dot( c, d );
            o = c - d * tc;
            r = max( 0.40, 1.1 * px * tc );
            x = dot( o, level );
            float g = length( vec2( max( abs( x ) - 5.8, 0.0 ), sqrt( max( dot( o, o ) - x * x, 0.0 ) ) ) );
            sum += vec3( 1.0, 0.62, 0.26 )
                   * ( exp( -g * g / ( r * r ) ) * min( 1.0, 0.8 / r + 0.08 ) * 2.4 * step( 1.0, tc )
                       + 0.030 * exp( -g / 7.0 ) * smoothstep( 1.0, 40.0, tc ) )
                   * smoothstep( -9.0, 0.0, far - tc ) * exp( -0.7 * tc / a.reach )
                   * ( 0.25 + 1.2 * loud );
        }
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

/**  A turbine's surface in the light of its place.
 *
 * @param tex  The material. (in)
 * @param d    View direction (unit). (in)
 * @param a    The weather. (in)
 *
 * @return
 *   The light it sends to the camera.
 **/
vec3 machine( sampler2DArray tex, vec3 d, Air a )
{
    vec3  base = pow( texture( tex, vec3( vUV, 0.0 ) ).rgb, vec3( 2.2 ) ), mr = texture( tex, vec3( vUV, 1.0 ) ).rgb;
    vec3  m = texture( tex, vec3( vUV, 2.0 ) ).rgb * 2.0 - 1.0;
    vec3  n = normalize( cotangentFrame( normalize( vNormal ), vPos, vUV ) * normalize( m + vec3( 0.0, 0.0, 1e-3 ) ) );
    vec3  p = vEye + vPos;
    float red, open = under( p, n, a, vPart == 1 ? vId : -2, 0.5, red );
    if ( vPart == 2 )
        open = max( open, 0.55 ); // a blade's own shadow is not worked out
    float diff = max( dot( n, a.l ), 0.0 ), rough = clamp( mr.g, 0.10, 1.0 );
    // what is seen edge-on is less than a pixel wide: lit by the moon it would break up into a row of dots
    open *= smoothstep( 0.0, 0.30, dot( n, -d ) );
    vec3  h = normalize( a.l - d );
    float gloss = 2.0 / ( rough * rough * rough * rough + 0.004 ), nv = max( dot( n, -d ), 0.0 );
    float fres = 0.04 + 0.96 * pow( 1.0 - max( dot( h, -d ), 0.0 ), 5.0 );
    float spec = pow( max( dot( n, h ), 0.0 ), gloss ) * ( gloss + 2.0 ) * 0.125 * fres * step( 0.0, dot( n, a.l ) );
    vec3  above = a.zen * 1.1 + a.hor * 0.20,
          below = seaP > 0.5 ? a.zen * 0.5 + a.hor * 0.10 : a.hor * 0.34 + a.sun * 0.040;
    vec3  col = base * ( mix( below, above, 0.5 + 0.5 * n.y ) + a.sun * 2.2 * diff * open );
    // the bright quarter of the sky behind it wraps round its edges
    float rim = pow( 1.0 - nv, 3.0 );
    col += haze( reflect( d, n ), a ) * ( 0.04 + 0.60 * rim ) * ( 1.0 - 0.7 * rough );
    col += a.sun * min( spec, 6.0 ) * open;
    if ( seaP < 0.5 )
        col += base * towns( p.xz ) * 0.075 * ( 0.75 - 0.5 * n.y ) * smoothstep( 150.0, 60.0, p.y );
    col += base * RED * red * 0.075;
    if ( mr.r > 0.05 )
        col += RED * mr.r * ( 0.8 + 6.0 * pulse( vId ) );
    if ( vPart == 1 ) // the door's lamp, one on the nacelle's roof, both always on
    {
        float door = length( vLocal - vec3( 0.0, 3.0, 3.3 ) ), roof = length( vLocal - vec3( 0.0, HUB + 3.3, -5.1 ) );
        col += base * vec3( 1.0, 0.80, 0.55 ) * ( 1.6 / ( 1.0 + door * door ) + 0.9 / ( 0.6 + roof * roof ) );
    }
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
    float far = 1.0e5;
    if ( vPart > 0 )
    {
        far = dist;
        col = vPart == 2 ? machine( texMeshMaterial2, d, a ) : machine( texMeshMaterial, d, a );
        col = mix( haze( d, a ), col, exp( -dist / a.reach ) );
    }
    if ( seaP > 0.5 )
    {
        float t = d.y < -1e-4 ? ( WATER - vEye.y ) / d.y : 1.0e6;
        if ( t < far )
        {
            col = t < 3.0e4 ? water( d, t, a, px ) : haze( d, a );
            far = t;
        }
        else if ( vPart == 0 )
            col = heaven( d, a, px );
    }
    else
    {
        float at;
        vec4  fog = fogSea( d, far, a, px, at );
        if ( vPart == 0 && fog.a > 0.002 )
            col = heaven( d, a, px );
        col = col * fog.a + fog.rgb;
        far = min( far, at );
    }
    col += lamps( d, far, a, px );
    vec3 show = pow( 1.0 - exp( -1.55 * col ), vec3( 0.4545 ) );
    fragColor = vec4( show + 0.10 * min( max( col - 1.4, 0.0 ), 6.0 ), 1.0 ); // the lamps' surplus feeds the bloom
}
