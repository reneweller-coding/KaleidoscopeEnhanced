#version 330 core
/*****************************************************************************\
 *                              LongScan.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  LONG SCAN: the great plot on a star freighter's bridge -- a whole planetary system as a sheet of light, and the
 * ships in it as guesses.
 *
 *  Light needs hours to cross the system, so nobody knows where a ship is, only where it was.  The station's pulse runs
 *  out over the sheet as a ring; where it reaches a ship there is a fresh reading and its cloud snaps together to a
 *  point.  From then on the plot can only reckon: the cloud drifts along the course and swells, contour by contour,
 *  until the next pulse.  Round the star and the planets lie the lines of the gravity well.
 *
 *  Everything is reckoned from the clock without memory; a cloud's wandering and swelling meet at each pulse, so
 * nothing jumps.
 *
 *    sceneTime     -> pulses, ships, planets, the slow turn of the sheet
 *    audioSpectrum -> the well's lines, each depth a band, and the bars of the list (light only)
 *    audioSwell    -> the clouds' and the well's light (light only)
 *    audioKick     -> the plot's glow, the pulse's ring and the fresh readings (light only)
 *    audioChromaHue-> the plot's hue, through hueP
 *
 *  Knobs: tiltP (0 seen from high above, 1 low across the sheet), crowdP (share of the twelve ships that are out),
 *  doubtP (how fast the clouds swell), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2  resolution;            ///< Size of the render target in pixels.
uniform float sceneTime;             ///< Seconds since this scene was activated.
uniform float time;                  ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float audioKick;             ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell;            ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioSpectrum[32];     ///< Spectrum bands, 0..1.
uniform float audioSpectrumSlow[32]; ///< The spectrum over half a second.
uniform float tiltP;                 ///< Tilt knob: 0 seen from high above, 1 low across the sheet.
uniform float crowdP;                ///< Crowd knob: share of the twelve ships that are out, 0..1.
uniform float doubtP;                ///< Doubt knob: how fast the clouds swell, 0..1.
uniform float hueP;                  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

const int   Ships = 12;   ///< Most ships on the plot.
const float Pulse = 10.0; ///< Seconds from one pulse of the station to the next.
const float Light = 0.32; ///< Speed of light on the sheet, units a second.
const float Limit = 2.55; ///< Radius of the jump limit, where ships come in and leave.
const float Fresh = 0.09; ///< Share of a pulse a cloud takes to snap together.

/**  Pseudo-random number 0..1 from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash21( vec2 p )
{
    vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.x + p3.y ) * p3.z );
}

/**  HSV (all 0..1) to RGB.
 *
 * @param c  Hue, saturation and value, all 0..1. (in)
 *
 * @return
 *   The RGB colour.
 **/
vec3 hsv2rgb( vec3 c )
{
    vec3 k = clamp( abs( mod( c.x * 6.0 + vec3( 0.0, 4.0, 2.0 ), 6.0 ) - 3.0 ) - 1.0, 0.0, 1.0 );
    return c.z * mix( vec3( 1.0 ), k, c.y );
}

/**  A drawn line, a pixel soft at its edges.
 *
 * @param d   Distance from its middle. (in)
 * @param w   Half its width. (in)
 * @param px  Width of a pixel in the same units. (in)
 *
 * @return
 *   How much of the pixel it covers, 0..1; a line finer than a pixel goes pale instead of breaking up.
 **/
float stroke( float d, float w, float px )
{
    float e = max( px, 1e-5 ), wide = max( w, 0.55 * e );
    return ( 1.0 - smoothstep( wide - 0.5 * e, wide + 0.8 * e, abs( d ) ) ) * min( w / wide, 1.0 );
}

/**  Distance to a stretch of straight line.
 *
 * @param p  The point. (in)
 * @param a  Its one end. (in)
 * @param b  Its other end. (in)
 *
 * @return
 *   x: the distance; y: how far along it the nearest point lies, 0..1.
 **/
vec2 segment( vec2 p, vec2 a, vec2 b )
{
    vec2  d = b - a;
    float s = clamp( dot( p - a, d ) / max( dot( d, d ), 1e-6 ), 0.0, 1.0 );
    return vec2( length( p - a - d * s ), s );
}

/**  Where a planet stands.
 *
 * @param i  Its number, 0 (innermost) .. 4. (in)
 *
 * @return
 *   xy: its place on the sheet; z: the radius of its orbit.
 **/
vec3 planet( int i )
{
    float r = 0.34 * pow( 1.52, float( i ) );
    float a = 2.4 * float( i ) + 0.8 + 0.012 * time / pow( r, 1.5 );
    return vec3( r * cos( a ), r * sin( a ), r );
}

/**  Where a ship really is.
 *
 * @param j     Its number. (in)
 * @param t     The time in seconds. (in)
 * @param home  The station's place. (in)
 *
 * @return
 *   xy: its place on the sheet; z: 0 .. 1 as it comes in at the limit and fades out at its journey's end; w: the
 *   number of the journey.
 **/
vec4 ship( int j, float t, vec2 home )
{
    float f = float( j ), life = 95.0 + 45.0 * hash21( vec2( f, 1.0 ) );
    float gone = t / life + hash21( vec2( f, 2.0 ) ), s = fract( gone );
    float seen = smoothstep( 0.0, 0.05, s ) * ( 1.0 - smoothstep( 0.94, 1.0, s ) );
    if ( ( j & 1 ) == 1 )
        s = 1.0 - s; // every other one is outward bound
    float a = 6.2831853 * ( f * 0.381966 + 0.1 * hash21( vec2( f, 3.0 ) ) );
    vec2  far = Limit * vec2( cos( a ), sin( a ) ), way = home - far;
    float u = s * ( 1.7 - 0.7 * s ) * 0.93; // fast at the limit, slow at the station
    vec2  p = far + way * u + vec2( -way.y, way.x ) * ( hash21( vec2( f, 4.0 ) ) - 0.5 ) * 0.9 * s * ( 1.0 - s );
    return vec4( p, seen, floor( gone ) );
}

/**  How bright a line that listens to one band of the spectrum stands.
 *
 * @param i  The line; the bands go up and down again with it. (in)
 *
 * @return
 *   The factor for its light: 0.5 in silence, up to 2.1 where its band is loud, and a third more on the kick.
 **/
float heard( int i )
{
    int   band = abs( ( i % 44 ) - 22 );
    float e = clamp( ( 0.8 * audioSpectrumSlow[band] + 0.2 * audioSpectrum[band] ) * 1.6, 0.0, 1.0 );
    return ( 0.50 + 1.60 * e ) * ( 1.0 + 0.35 * audioKick );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 p = ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( resolution.x / resolution.y, 1.0 );

    // The sheet lies flat; the watcher stands over its near edge.
    float el = mix( 1.22, 0.62, clamp( tiltP, 0.0, 1.0 ) ) + 0.03 * sin( 0.05 * time );
    vec3  fwd = vec3( 0.0, -sin( el ), cos( el ) ), up = vec3( 0.0, cos( el ), sin( el ) );
    vec3  ro = -fwd * 3.7 + vec3( 0.0, 0.0, 0.10 );
    vec3  rd = normalize( fwd * 1.30 + vec3( 1.0, 0.0, 0.0 ) * p.x + up * p.y );
    vec3  hit = ro + rd * ( ro.y / max( -rd.y, 0.02 ) );
    float turn = 0.4 + 0.009 * time, c = cos( turn ), s = sin( turn );
    vec2  q = vec2( c * hit.x - s * hit.z, s * hit.x + c * hit.z );
    float px = 0.5 * ( length( dFdx( q ) ) + length( dFdy( q ) ) );
    float r = length( q );

    float hue = 0.53 + 0.09 * sin( hueP );
    vec3  cool = hsv2rgb( vec3( hue, 0.72, 1.0 ) ), warm = hsv2rgb( vec3( hue - 0.44, 0.72, 1.0 ) ),
          pale = mix( cool, vec3( 1.0 ), 0.6 );
    float glow = 0.62 + 0.76 * audioSwell + 0.28 * audioKick;

    vec2 home = planet( 2 ).xy;
    vec3 col = cool * 0.018 * exp( -r * 0.35 );

    // The gravity well: lines of equal depth round the star and the planets.
    float well = 0.55 / ( r + 0.05 );
    for ( int i = 0; i < 5; ++i )
        well += ( 0.012 + 0.010 * float( i ) ) / ( length( q - planet( i ).xy ) + 0.03 );
    float depth = log2( well ) * 5.0, dpx = fwidth( depth );
    float mesh = stroke( fract( depth ) - 0.5, 0.012, dpx ) * ( 1.0 - smoothstep( 0.25, 0.8, dpx ) );
    col += cool * mesh * 0.24 * heard( int( abs( floor( depth ) ) ) ) * exp( -max( r - 2.2, 0.0 ) * 1.2 );

    // The star, the orbits, the planets, the limit with its marks.
    col += mix( warm, vec3( 1.0 ), 0.55 ) * ( 1.3 * exp( -r * r / 0.0016 ) + 0.10 / ( 1.0 + r * r * 60.0 ) ) * glow;
    for ( int i = 0; i < 5; ++i )
    {
        vec3  w = planet( i );
        float d = length( q - w.xy ), size = 0.013 + 0.006 * float( ( i * 3 ) % 5 );
        col += cool * stroke( r - w.z, 0.0022, px ) * 0.42;
        col += mix( pale, warm, 0.25 * float( i & 1 ) )
               * ( ( 1.0 - smoothstep( size - px, size + px, d ) ) * 0.85 + 0.05 * exp( -d * 16.0 ) );
    }
    float angle = atan( q.y, q.x ), ticks = angle * 90.0 / 3.14159265;
    float mark = stroke( fract( ticks ) - 0.5, 0.05, 90.0 / 3.14159265 * px / max( r, 0.1 ) );
    col += cool * ( stroke( r - Limit, 0.004, px ) * 0.55 + mark * stroke( r - Limit - 0.045, 0.028, px ) * 0.35 );

    // The station: a small square on its point, with its arms.
    vec2  h = q - home, hr = vec2( h.x + h.y, h.x - h.y ) * 0.7071068;
    float square = max( abs( hr.x ), abs( hr.y ) );
    col += pale
           * ( stroke( square - 0.050, 0.004, px ) * 0.95
               + stroke( min( abs( h.x ), abs( h.y ) ), 0.0025, px )
                     * smoothstep( 0.065, 0.075, max( abs( h.x ), abs( h.y ) ) )
                     * ( 1.0 - smoothstep( 0.13, 0.14, max( abs( h.x ), abs( h.y ) ) ) ) * 0.7 );

    // Its pulse: a ring that runs out at the speed of light, bright in front and trailing behind.
    float beat = sceneTime / Pulse + 0.55, front = Light * Pulse * fract( beat ), away = length( h ) - front;
    float life = smoothstep( 0.0, 0.12, front ) * ( 1.0 - smoothstep( 0.70, 1.0, fract( beat ) ) );
    col += pale * life
           * ( stroke( away, 0.005, px ) * 0.60
               + 0.16 * exp( min( away, 0.0 ) * 9.0 ) * ( 1.0 - smoothstep( 0.0, 2.0 * px + 0.004, away ) ) )
           * ( 0.75 + 0.55 * audioKick );

    // The ships.
    for ( int j = 0; j < Ships; ++j )
    {
        float out_ = clamp( crowdP * float( Ships ) - float( j ), 0.0, 1.0 );
        if ( out_ <= 0.0 )
            continue;
        vec4  now = ship( j, sceneTime, home );
        vec4  soon = ship( j, sceneTime + 0.5, home );
        vec2  dir = normalize( soon.xy - now.xy + 1e-5 ), side = vec2( -dir.y, dir.x );
        float lag = beat - length( now.xy - home ) / ( Light * Pulse ); // pulses that have passed it
        float n = floor( lag ), age = lag - n;
        float snap = 1.0 - smoothstep( 0.0, Fresh, age ), swell = smoothstep( Fresh * 0.6, 1.0, age );
        float a0 = 6.2831853 * hash21( vec2( float( j ), n - 1.0 ) ), a1 = 6.2831853 * hash21( vec2( float( j ), n ) );
        vec2  miss = 0.10 * ( vec2( cos( a0 ), sin( a0 ) ) * snap + vec2( cos( a1 ), sin( a1 ) ) * swell );
        float size = 0.030 + ( 0.12 + 0.20 * clamp( doubtP, 0.0, 1.0 ) ) * max( snap, swell );
        vec2  l = q - now.xy - miss - dir * 0.5 * size;
        vec2  m = vec2( dot( l, dir ) / ( 1.75 * size ), dot( l, side ) / ( 0.72 * size ) );
        float e = length( m ), epx = px / ( 0.72 * size );
        vec3  tone = mix( ( j & 1 ) == 1 ? warm : cool, vec3( 1.0 ), 0.12 );
        float ripe = 1.0 / ( 1.0 + 9.0 * size ), on = now.z * out_;
        float cloud = exp( -e * e * 2.2 ) * ripe * 1.15;
        float lines = stroke( e - 0.45, 0.012, epx ) * 0.75 + stroke( e - 0.85, 0.012, epx ) * 0.45
                      + stroke( e - 1.25, 0.012, epx ) * 0.22;
        col += tone * on * ( cloud * glow + lines * 0.55 * smoothstep( 0.02, 0.10, size ) );

        // Where it was seen last (and before that, while the new reading comes up), and the reckoned way from there.
        vec4  seen0 = ship( j, sceneTime - ( age + 1.0 ) * Pulse, home ),
              seen1 = ship( j, sceneTime - age * Pulse, home );
        float is0 = seen0.w == now.w ? 1.0 : 0.0, is1 = seen1.w == now.w ? 1.0 : 0.0; // 0: no pulse has met it on this
                                                                                      // journey
        float d1 = length( q - seen1.xy ), d0 = length( q - seen0.xy ), come = ( 1.0 - snap ) * is1;
        float spot = exp( -d1 * d1 / 0.00016 ) * come + exp( -d0 * d0 / 0.00016 ) * snap * is0;
        float flash = 4.0 * snap * come;
        col += mix( tone, vec3( 1.0 ), 0.6 ) * on
               * ( spot * 1.1 + flash * exp( -d1 * d1 / 0.0022 ) * ( 0.7 + 0.6 * audioKick ) );
        vec2 g = segment( q, seen1.xy, now.xy );
        col += tone * on * come * stroke( g.x, 0.0022, px ) * 0.55;
    }

    // Down the left edge the lag of every reading, one bar a ship: it grows with the cloud and falls back with it.
    vec2  e0 = vec2( p.x + 0.5 * resolution.x / resolution.y - 0.045, p.y );
    float spx = 1.0 / resolution.y;
    for ( int j = 0; j < Ships; ++j )
    {
        float out_ = clamp( crowdP * float( Ships ) - float( j ), 0.0, 1.0 );
        vec4  now = ship( j, sceneTime, home );
        float lag = beat - length( now.xy - home ) / ( Light * Pulse ), age = fract( lag );
        float full = max( 1.0 - smoothstep( 0.0, Fresh, age ), age );
        vec2  b = e0 - vec2( 0.0, 0.33 - 0.060 * float( j ) );
        float row = 1.0 - smoothstep( 0.0045, 0.0045 + spx, abs( b.y ) );
        float bar = row * smoothstep( -spx, 0.0, b.x ) * ( 1.0 - smoothstep( 0.150 * full, 0.150 * full + spx, b.x ) );
        float rail = ( 1.0 - smoothstep( 0.0008, 0.0008 + spx, abs( b.y + 0.011 ) ) ) * smoothstep( -spx, 0.0, b.x )
                     * ( 1.0 - smoothstep( 0.150, 0.150 + spx, b.x ) );
        col += ( ( j & 1 ) == 1 ? warm : cool ) * out_
               * ( bar * 0.50 * ( 0.25 + 0.75 * now.z ) * heard( 2 * j ) + rail * 0.22 );
    }

    // The glass: darker to its edges, the highlights rolled off.
    col *= 1.0 - 0.45 * dot( p, p );
    col *= 1.7;
    col /= 1.0 + 0.30 * max( col.r, max( col.g, col.b ) );
    fragColor = vec4( clamp( col, 0.0, 1.0 ), 1.0 );
}
