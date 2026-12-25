#version 330 core
/*****************************************************************************\
 *                              EmberFlotilla.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  EMBER FLOTILLA: forty-eight hot-air balloons float over a sea of fog, between towers of rock; nobody is aboard.
 *
 *  Their envelopes are cloth that lets light through: the low sun shines through them from outside, their burners from
 *  within, so that they glow like lanterns.  Every envelope has its own pattern of coloured panels.
 *
 *    audioChroma   -> the burners: every balloon belongs to a pitch class and glows as loud as it sounds
 *    audioBarPhase -> on every beat another quarter of the flotilla fires (over a drone: one in two seconds)
 *    audioSwell    -> the light in the haze (light only)
 *    audioKick     -> the burners and the towns under the fog, a little (light only)
 *    audioSpectrum -> the towns under the fog (light only)
 *
 *  Per entry: viewP 0 through the flotilla, 1 over it, 2 under one balloon and round it, 3 low between the rocks;
 *  skyP 0 a night with a moon, 1 the last glow of the day, 2 the sun just up; hueP turns the cloths' colours, tintP the
 *  sky's.  Models: Tools/workshop/aloft.py.
 *
 *  @author René Weller
 */

out vec4 fragColor; ///< The pixel's colour (output).

uniform float          sceneTime;             ///< Seconds since this activation (starts at 0).
uniform float          audioKick;             ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float          audioSwell;            ///< Slow loudness envelope, 0..1 (seconds).
uniform float          audioAmbient;          ///< How calm the music is, 0..1 (1: a drone).
uniform float          audioBarPhase;         ///< Position in the bar, 0..1 (a clock that never jumps).
uniform float          audioChroma[12];       ///< Loudness of the twelve pitch classes, 0..1.
uniform float          audioSpectrum[32];     ///< Spectrum bands, 0..1.
uniform float          audioSpectrumSlow[32]; ///< The spectrum over half a second.
uniform int            meshInstances;         ///< Number of balloons.
uniform sampler2DArray texMeshMaterial;       ///< The balloon's material (colour, roughness and own light, normals).
uniform sampler2DArray texMeshMaterial2;      ///< The rock's material.

uniform float skyP;  ///< 0 a night with a moon, 1 the last glow of the day, 2 the sun just up.
uniform float hueP;  ///< A turn of the cloths' hues, radians.
uniform float tintP; ///< A turn of the sky's hue, radians.

in vec2          vUV;     ///< Material texture coordinate.
centroid in vec3 vNormal; ///< Surface normal, where the triangle covers the pixel: beyond its edge it points anywhere.
in vec3          vPos;    ///< Position relative to the camera, along the world's axes.
in vec3          vLocal;  ///< Position in the model's own frame, metres.
flat in int      vPart;   ///< 0 the sky, 1 a balloon, 2 a rock.
flat in int      vId;     ///< The balloon's or the rock's number.
flat in vec3     vEye;    ///< The camera's place.

const int   COLS = 6;                           ///< Balloons in a row.
const vec2  GRID = vec2( 125.0, 165.0 );        ///< Distance of the balloons across and along, metres.
const vec3  SCATTER = vec3( 60.0, 0.0, 110.0 ); ///< How far they float from it, metres.
const vec3  SWAY = vec3( 3.0, 5.0, 3.0 );       ///< How far each drifts to and fro, metres.
const float DICE = 17.3;                        ///< Where chance starts.
const float SINK = -14.0;                       ///< How deep the rocks' feet lie, metres.
const int   ROCKS = 11;                         ///< So many towers of rock stand in the fog.
/// The rocks: place across and along, metres; size; a turn, radians.
const vec4  STONE[ROCKS] = vec4[ROCKS]( vec4( -265.0, 300.0, 1.18, 0.4 ), vec4( 255.0, 175.0, 0.92, 2.1 ),
                                        vec4( 430.0, 560.0, 1.45, 4.0 ), vec4( -470.0, 700.0, 1.55, 1.3 ),
                                        vec4( 130.0, 860.0, 1.00, 5.2 ), vec4( -140.0, 1120.0, 1.30, 2.9 ),
                                        vec4( 330.0, 1250.0, 1.60, 0.9 ), vec4( -560.0, 1400.0, 1.90, 3.6 ),
                                        vec4( 40.0, 1650.0, 1.50, 1.8 ), vec4( -480.0, 60.0, 1.05, 5.6 ),
                                        vec4( 620.0, 1000.0, 1.75, 2.5 ) );
const float TALL = 21.5;                      ///< Height of an envelope over its mouth, metres.
const float GORES = 24.0;                     ///< Its panels.
const float FOG = 34.0;                       ///< Mean height of the fog's top.
const vec2  SKIN = vec2( 7.0, 4.0 );          ///< How deep the fog's skin is, metres: seen along it, from above.
const vec3  CREST = vec3( 17.0, 32.0, 34.0 ); ///< Height of its long waves; no crest is higher, no trough deeper.
const vec3  FIRE = vec3( 1.0, 0.56, 0.20 );   ///< The burners' light.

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

/**  Where a balloon floats: the middle of its mouth (the same function in the .vert).
 *
 * @param i  Its number. (in)
 *
 * @return
 *   The place, metres.
 *
 * Six columns and eight rows, scattered; the lane in the middle stays free for the camera.
 **/
vec3 berth( int i )
{
    vec3 h = dice( float( i ) + DICE ), s = sin( sceneTime * ( 0.05 + 0.05 * h ) + 6.2831853 * h.zxy );
    vec2 g = ( vec2( float( i % COLS ), float( i / COLS ) ) - vec2( 2.5, 0.0 ) ) * GRID;
    return vec3( g.x, 78.0 + 135.0 * h.y * h.y, g.y ) + SCATTER * ( h - 0.5 ) * vec3( 1.0, 0.0, 1.0 )
           + SWAY * s;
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

/**  How brightly a balloon's burner burns.
 *
 * @param i  Its number. (in)
 *
 * @return
 *   0..1.3.
 *
 * Its pitch class keeps it glowing; on every beat another quarter of the flotilla fires, over a drone, whose bar stands
 * still, on a slow clock.
 **/
float flame( int i )
{
    vec3  h = dice( float( i ) + 71.9 );
    float at = floor( 4.0 * h.x ) / 4.0 + 0.03 * h.y;
    vec2  turn = 6.2831853 * ( vec2( audioBarPhase, sceneTime / 8.0 ) - at );
    vec2  on = exp( 5.0 * ( cos( turn - 0.6 * ( 1.0 - cos( turn ) ) ) - 1.0 ) );
    float beat = mix( on.x, on.y, clamp( audioAmbient, 0.0, 1.0 ) );
    float note = smoothstep( 0.10, 0.80, audioChroma[i % 12] );
    return ( 0.10 + 0.52 * note + 0.62 * beat ) * ( 1.0 + 0.2 * audioKick );
}

/**  A stripe with a soft edge.
 *
 * @param x  Place across the stripes: each is one unit wide, every second one counts. (in)
 * @param w  How soft its edges are. (in)
 *
 * @return
 *   0..1.
 **/
float stripe( float x, float w )
{
    float e = abs( fract( 0.5 * x ) - 0.5 ) * 2.0; // 0 .. 1 .. 0 over two stripes
    return smoothstep( 0.5 - w, 0.5 + w, e );
}

/**  The cloth of an envelope: its panels' colours.
 *
 * @param i  The balloon's number. (in)
 * @param q  The place on it, in its own frame, metres. (in)
 * @param w  Width of a pixel there, metres. (in)
 *
 * @return
 *   The colour.
 **/
vec3 cloth( int i, vec3 q, float w )
{
    const vec3 SET[15] = vec3[15]( vec3( 0.52, 0.020, 0.016 ), vec3( 0.80, 0.68, 0.44 ), vec3( 0.75, 0.30, 0.020 ),
                                   vec3( 0.022, 0.050, 0.30 ), vec3( 0.040, 0.36, 0.52 ), vec3( 0.78, 0.76, 0.68 ),
                                   vec3( 0.010, 0.20, 0.20 ), vec3( 0.80, 0.24, 0.035 ), vec3( 0.80, 0.70, 0.50 ),
                                   vec3( 0.16, 0.020, 0.26 ), vec3( 0.66, 0.060, 0.22 ), vec3( 0.80, 0.42, 0.050 ),
                                   vec3( 0.035, 0.16, 0.050 ), vec3( 0.70, 0.62, 0.36 ), vec3( 0.42, 0.030, 0.050 ) );
    vec3       h = dice( float( i ) + 203.7 );
    int        s = 3 * int( 5.0 * h.x ), kind = int( 6.0 * h.y );
    vec3       a = SET[s], b = SET[s + 1], c = SET[s + 2];
    float      g = atan( q.x, q.z ) / 6.2831853 * GORES, y = q.y / TALL, r = max( length( q.xz ), 0.3 );
    float      wg = clamp( 0.6 * w * GORES / ( 6.2831853 * r ), 0.02, 0.5 ), wy = clamp( 0.6 * w / TALL, 0.001, 0.05 );
    float      zig = abs( fract( g / 4.0 ) - 0.5 ) * 2.0, one = stripe( g + 0.5, wg );
    vec3       col = a;
    if ( kind == 0 ) // panels by turns, a belt round the widest place
        col = mix( mix( a, b, one ), c, smoothstep( 0.50 - wy, 0.50 + wy, y ) * smoothstep( 0.68 + wy, 0.68 - wy, y ) );
    else if ( kind == 1 ) // wound round it
        col = mix( mix( a, b, stripe( g / 3.0 + 7.0 * y, wg / 3.0 + 7.0 * wy ) ), c,
                   stripe( g / 6.0 + 3.5 * y + 0.4, wg / 6.0 + 3.5 * wy ) * 0.85 );
    else if ( kind == 2 ) // zigzag
        col = mix( mix( a, c, smoothstep( 0.45, 0.75, y ) ), b, stripe( 9.0 * y + 1.2 * zig, 9.0 * wy + 0.6 * wg ) );
    else if ( kind == 3 ) // dark below, points of light cloth from the crown
    {
        float edge = 0.62 - 0.26 * zig;
        col = mix( a, mix( b, c, one ), smoothstep( edge - wy - 0.12 * wg, edge + wy + 0.12 * wg, y ) );
    }
    else if ( kind == 4 ) // a chequered belt
    {
        float x = abs( stripe( g + 0.5, wg ) - stripe( 11.0 * y, 11.0 * wy ) );
        col = mix( a, mix( b, c, x ), smoothstep( 0.30 - wy, 0.30 + wy, y ) * smoothstep( 0.86 + wy, 0.86 - wy, y ) );
    }
    else // rings, narrower towards the crown
        col = mix( mix( a, b, stripe( 12.0 * y * y, 24.0 * y * wy ) ), c, smoothstep( 0.90 - wy, 0.90 + wy, y ) );
    return hueTurn( col, hueP );
}

/**  What the balloons and the rocks do to a spot on the fog: their shadows, and the burners' light.
 *
 * @param p      The spot. (in)
 * @param a      The weather. (in)
 * @param soft   How wide a shadow's edge is, metres. (in)
 * @param glow   The burners' light that falls on it. (out)
 *
 * @return
 *   0 in the shadow .. 1 in the light.
 **/
float under( vec3 p, Air a, float soft, out float glow )
{
    float open = 1.0, run = max( length( a.l.xz ), 1e-3 ), climb = a.l.y / run;
    vec2  lh = a.l.xz / run;
    glow = 0.0;
    for ( int i = 0; i < meshInstances; ++i )
    {
        vec3  c = berth( i ) - p;
        float r2 = dot( c, c );
        if ( r2 < 4.0e4 )
            glow += flame( i ) * 1.0 / ( r2 + 500.0 ) * smoothstep( 4.0e4, 1.0e4, r2 );
        c.y += 13.0;
        float s = dot( c, a.l ), off = sqrt( max( dot( c, c ) - s * s, 0.0 ) ), w = soft + 0.012 * s;
        if ( s > 0.0 && off < 9.0 + w )
            open *= 1.0 - 0.80 * smoothstep( 9.0 + w, 9.0 - w, off ) * min( 1.0, 9.0 / w );
    }
    for ( int i = 0; i < ROCKS; ++i )
    {
        vec4  k = STONE[i];
        vec2  c = k.xy - p.xz;
        float s = dot( c, lh ), off = abs( c.x * lh.y - c.y * lh.x ), y = ( p.y + s * climb - SINK ) / ( 146.0 * k.z );
        float r = k.z * mix( 29.0, 9.0, clamp( y, 0.0, 1.0 ) ), w = soft + 0.01 * s;
        if ( s > 0.0 && y < 1.1 )
            open *= 1.0
                    - 0.85 * smoothstep( r + w, r - w, off ) * smoothstep( 1.03, 0.95, y ) * smoothstep( 0.0, r, s );
    }
    glow *= 420.0;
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
    float glow, open = under( p, a, 2.0 + 0.004 * mean, glow );
    sum *= mix( 0.36, 1.0, open );
    sum += all
           * ( FIRE * glow * ( 0.35 + 0.65 * max( n.y, 0.0 ) ) * 0.5
               + towns( p.xz ) * 0.20 * clamp( 1.0 - 0.025 * ( p.y - FOG ), 0.2, 1.6 ) );
    sum = mix( haze( d, a ) * all, sum, exp( -mean / a.reach ) );
    at = mean + 400.0 * left * left;
    return vec4( sum, left );
}

/**  The burners along a ray: the flames themselves, and the haze that shines round them.
 *
 * @param d    View direction (unit). (in)
 * @param far  Distance to the surface behind them. (in)
 * @param a    The weather. (in)
 * @param px   Width of a pixel in radians. (in)
 *
 * @return
 *   Their light.
 **/
vec3 flames( vec3 d, float far, Air a, float px )
{
    vec3  sum = vec3( 0.0 );
    float flat2 = max( dot( d.xz, d.xz ), 1e-6 );
    for ( int i = 0; i < meshInstances; ++i )
    {
        vec3  c = berth( i ) - vEye;
        float t = dot( c, d ), o2 = dot( c, c ) - t * t;
        if ( t < 1.0 || o2 > 2.0e3 )
            continue;
        float on = flame( i ), e = sqrt( max( o2, 0.0 ) ), clear = exp( -0.7 * t / a.reach );
        // the flame: an upright line of fire from the burners into the mouth
        float s = dot( c.xz, d.xz ) / flat2, y = d.y * s - c.y, lo = -2.1, hi = 0.4 + 2.6 * on;
        y = clamp( y, lo, hi );
        vec3  q = c + vec3( 0.0, y, 0.0 );
        float tq = dot( q, d ), v = ( y - lo ) / ( hi - lo ), r = max( 0.34 * ( 1.0 - 0.75 * v ), 0.8 * px * tq );
        float f = exp( -( dot( q, q ) - tq * tq ) / ( r * r ) ) * min( 1.0, 0.36 / r );
        sum += mix( vec3( 0.35, 0.55, 1.0 ), vec3( 1.0, 0.62, 0.22 ), smoothstep( 0.05, 0.45, v ) ) * f * on * 3.2
               * clear * smoothstep( -0.8, 0.3, far - tq );
        sum += FIRE * on * clear * ( 0.045 * exp( -e / 7.0 ) + 0.010 * exp( -e / 18.0 ) ) * smoothstep( 1.0, 40.0, t )
               * smoothstep( -14.0, 6.0, far - t );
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

/**  A balloon or a rock in the light of its place.
 *
 * @param d   View direction (unit). (in)
 * @param a   The weather. (in)
 * @param px  Width of a pixel in radians. (in)
 *
 * @return
 *   The light it sends to the camera.
 **/
vec3 body( vec3 d, Air a, float px )
{
    bool rock = vPart == 2;
    vec3 base = rock ? texture( texMeshMaterial2, vec3( vUV, 0.0 ) ).rgb
                     : texture( texMeshMaterial, vec3( vUV, 0.0 ) ).rgb;
    vec3 mr = rock ? texture( texMeshMaterial2, vec3( vUV, 1.0 ) ).rgb
                   : texture( texMeshMaterial, vec3( vUV, 1.0 ) ).rgb;
    vec3 m = rock ? texture( texMeshMaterial2, vec3( vUV, 2.0 ) ).rgb
                  : texture( texMeshMaterial, vec3( vUV, 2.0 ) ).rgb;
    base = pow( base, vec3( 2.2 ) );
    m = m * 2.0 - 1.0;
    vec3  n = normalize( cotangentFrame( normalize( vNormal ), vPos, vUV ) * normalize( m + vec3( 0.0, 0.0, 1e-3 ) ) );
    vec3  p = vEye + vPos;
    float nl = dot( n, a.l ), nv = max( dot( n, -d ), 0.0 ), rough = clamp( mr.g, 0.15, 1.0 );
    vec3  above = a.zen * 1.1 + a.hor * 0.20, below = a.hor * 0.34 + a.sun * 0.045;
    vec3  sky = mix( below, above, 0.5 + 0.5 * n.y );
    if ( rock )
    {
        float glow, open = under( p + a.l * 26.0, a, 2.0, glow );
        vec3  col = base * ( sky * 1.3 + a.sun * 2.4 * max( nl, 0.0 ) * open + FIRE * glow * 0.8 );
        return col + haze( reflect( d, n ), a ) * 0.10 * pow( 1.0 - nv, 4.0 );
    }
    float on = flame( vId );
    vec3  h = normalize( a.l - d );
    float gloss = 2.0 / ( pow( rough, 4.0 ) + 0.004 );
    float spec = min( pow( max( dot( n, h ), 0.0 ), gloss ) * ( gloss + 2.0 ) * 0.125, 4.0 ) * step( 0.0, nl );
    if ( vLocal.y > 0.14 && length( vLocal.xz ) > 0.5 ) // the envelope
    {
        bool  inside = dot( n.xz, p.xz - berth( vId ).xz ) < 0.0;
        vec3  dye = cloth( vId, vLocal, px * length( vPos ) ) * base * 1.25;
        float y = clamp( vLocal.y / TALL, 0.0, 1.0 );
        // the fire inside: brightest above the mouth, and the crown catches the hot light
        float lit = 1.9 * exp( -3.4 * y ) + 0.42 * exp( -14.0 * ( y - 0.62 ) * ( y - 0.62 ) ) + 0.16;
        vec3  col = dye * ( sky * 1.15 + a.sun * ( 1.9 * max( nl, 0.0 ) + 1.0 * max( -nl, 0.0 ) ) );
        col += dye * FIRE * on * lit * ( inside ? 3.0 : 1.5 * ( 0.45 + 0.55 * nv ) );
        col += haze( reflect( d, n ), a ) * 0.16 * pow( 1.0 - nv, 3.0 ) + a.sun * spec * 0.05;
        return col;
    }
    float r = length( vLocal - vec3( 0.0, -1.6, 0.0 ) );
    vec3  fire = normalize( vec3( 0.0, -1.0, 0.0 ) + berth( vId ) - p );
    vec3  f0 = mix( vec3( 0.04 ), base, mr.b );
    vec3  col = base
                * ( sky + a.sun * 2.0 * max( nl, 0.0 )
                    + FIRE * on * 2.6 * max( dot( n, fire ) + 0.25, 0.0 ) / ( 0.6 + 0.35 * r * r ) );
    return col + haze( reflect( d, n ), a ) * ( f0 + 0.3 * pow( 1.0 - nv, 4.0 ) ) * ( 1.0 - 0.7 * rough )
           + a.sun * spec * f0;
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
        col = mix( haze( d, a ), body( d, a, px ), exp( -dist / a.reach ) );
    }
    vec4 fog = fogSea( d, far, a, px, at );
    if ( vPart == 0 && fog.a > 0.002 )
        col = heaven( d, a, px );
    col = col * fog.a + fog.rgb;
    far = min( far, at );
    col += flames( d, far, a, px );
    vec3 show = pow( 1.0 - exp( -1.55 * col ), vec3( 0.4545 ) );
    fragColor = vec4( show + 0.10 * min( max( col - 1.4, 0.0 ), 6.0 ), 1.0 ); // the flames' surplus feeds the bloom
}
