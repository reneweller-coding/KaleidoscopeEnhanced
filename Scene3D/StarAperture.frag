#version 330 core
/*****************************************************************************\
 *                              StarAperture.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  STAR APERTURE: an observatory by night; the dome's doors slide apart, and the sky stands over the great mirror.
 *
 *  Inside it is dark but for the red lamps under the gallery.  The Milky Way, or the moon, shines through the slit on
 *  floor, struts and ribs; the moon's light stands as a shaft in the haze.  The dome creeps after the sky and the
 *  telescope with it.
 *
 *    audioSpectrum -> the mirror: sixty hexagons in a spiral, the bass in the middle, each as bright as its band
 *    audioBarPhase -> on every beat a ring of light runs outwards over the mirror (over a drone every 7 s)
 *    audioChroma   -> the red lamps under the gallery, two for every pitch class
 *    audioSwell    -> the Milky Way and the moon's light (light only)
 *    audioKick     -> the column of light over the mirror (light only)
 *
 *  Per entry: viewP 0 from the gallery, 1 from the floor, 2 before the mirror, 3 from the side; moonP 0 the Milky Way,
 *  1 the moon; hueP the mirror's colours.  Models: Tools/workshop/vault.py; the lamps' light is painted into the hall.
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
uniform sampler2DArray texMeshMaterial;       ///< The hall's material (colour and painted light, roughness, normals).
uniform sampler2DArray texMeshMaterial2;      ///< The telescope's material.

uniform float moonP; ///< 0 the Milky Way .. 1 the moon.
uniform float hueP;  ///< The mirror's colours, radians.

in vec2      vUV;     ///< Material texture coordinate.
in vec3      vNormal; ///< Surface normal.
in vec3      vPos;    ///< Position relative to the camera, along the world's axes.
in vec3      vOwn;    ///< Position in the part's own frame; the telescope's tube lies along z.
flat in int  vPart;   ///< 0 the sky, 1 the hall, 2 the dome and its doors, 3 the fork, 4 the tube.
flat in vec3 vEye;    ///< The camera's place.
flat in vec3 vPose;   ///< The dome's turn, the telescope's height (radians), how far the doors are open.

const float TURN = 6.2831853;                   ///< A full turn.
const float DOME = 20.0;                        ///< The dome's radius, metres.
const float WALL = 8.0;                         ///< The height it begins at.
const vec3  SLIT = vec3( 4.0, 0.2443, 1.9548 ); ///< Half the slit's width; where it begins and ends, radians.
const float AXLE = 9.2;                         ///< Height of the telescope's axle.
const float HEX = 0.86;                         ///< A mirror hexagon's width over its flats.
const vec3  MOON = vec3( 0.090, 0.600, 0.795 ); ///< Direction to the moon (unit).
const vec3  RED = vec3( 1.0, 0.150, 0.045 );    ///< The lamps under the gallery.

/**  Turns a vector about the upright axis.
 *
 * @param v  The vector. (in)
 * @param a  The angle, radians. (in)
 *
 * @return
 *   The turned vector.
 **/
vec3 spin( vec3 v, float a )
{
    float c = cos( a ), s = sin( a );
    return vec3( v.x * c + v.z * s, v.y, v.z * c - v.x * s );
}

/**  Lifts a vector: what points along z points up by an angle.
 *
 * @param v  The vector. (in)
 * @param a  The angle, radians. (in)
 *
 * @return
 *   The turned vector.
 **/
vec3 lift( vec3 v, float a )
{
    float c = cos( a ), s = sin( a );
    return vec3( v.x, v.y * c + v.z * s, v.z * c - v.y * s );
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

/**  Smooth noise.
 *
 * @param p  The place. (in)
 *
 * @return
 *   0..1.
 **/
float smoothNoise( vec3 p )
{
    vec3 i = floor( p ), f = p - i;
    f *= f * ( 3.0 - 2.0 * f );
    vec2 e = vec2( 0.0, 1.0 );
    vec4 a = vec4( hash13( i ), hash13( i + e.yxx ), hash13( i + e.xyx ), hash13( i + e.yyx ) );
    vec4 b = vec4( hash13( i + e.xxy ), hash13( i + e.yxy ), hash13( i + e.xyy ), hash13( i + e.yyy ) );
    a = mix( a, b, f.z );
    a.xy = mix( a.xy, a.zw, f.y );
    return mix( a.x, a.y, f.x );
}

/**  Noise in five sizes.
 *
 * @param p  The place. (in)
 *
 * @return
 *   0..1.
 **/
float clouds( vec3 p )
{
    float s = 0.0, a = 0.5;
    for ( int i = 0; i < 5; ++i )
    {
        s += a * smoothNoise( p );
        p = p.yzx * 2.03 + 7.3;
        a *= 0.5;
    }
    return s / 0.97;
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

/**  A band's colour on the mirror.
 *
 * @param x  0 the bass .. 1 the treble. (in)
 *
 * @return
 *   The colour.
 **/
vec3 tone( float x )
{
    vec3 c = 0.5 + 0.5 * cos( hueP + 3.2 * x + vec3( 0.0, 2.0, 4.0 ) );
    return 0.04 + c * c;
}

/**  The sky: stars, the Milky Way with its dark lanes, or a brighter blue with the moon.
 *
 * @param d     The direction (unit). (in)
 * @param px    Width of a pixel in radians. (in)
 * @param fine  Are its stars and the clouds of the Milky Way worth working out? (in)
 *
 * @return
 *   Its light.
 **/
vec3 sky( vec3 d, float px, bool fine )
{
    float a = 0.0045 * sceneTime, up = max( d.y, 0.0 ), swell = 0.75 + 0.45 * audioSwell;
    vec3  q = vec3( d.x, 0.77 * d.y + 0.64 * d.z, 0.77 * d.z - 0.64 * d.y );
    q.xz = vec2( q.x * cos( a ) - q.z * sin( a ), q.z * cos( a ) + q.x * sin( a ) );
    vec3  col = mix( vec3( 0.022, 0.030, 0.052 ), vec3( 0.005, 0.009, 0.024 ), sqrt( up ) );
    vec3  n = normalize( vec3( 0.96, 0.15, 0.22 ) ), core = normalize( vec3( -0.20, 0.95, 0.25 ) );
    float b = dot( q, n ), along = max( dot( q, core ), 0.0 ), wide = 0.16 + 0.10 * along;
    float light = exp( -b * b / ( wide * wide ) ), dust = 0.0, heap = 0.5;
    if ( fine && light > 0.01 )
    {
        heap = clouds( q * 5.0 );
        dust = smoothstep( 0.42, 0.66, clouds( q * 8.5 + 3.0 ) + 0.26 * exp( -b * b / 0.0045 ) - 0.06 );
    }
    float day = 1.0 - 0.80 * moonP;
    vec3  river = mix( vec3( 0.36, 0.46, 0.80 ), vec3( 1.00, 0.72, 0.46 ), 0.25 + 0.75 * along * along );
    col += river * light * ( 0.10 + 0.95 * smoothstep( 0.25, 0.85, heap ) ) * ( 1.0 - 0.86 * dust ) * 0.95 * day
           * swell;
    col += vec3( 0.75, 0.12, 0.22 ) * light * day * 0.45 * smoothstep( 0.62, 0.84, heap ) * ( 1.0 - dust );
    if ( fine )
    {
        vec3 stars = starLayer( q, 22.0, 0.30, px ) * 3.2 + starLayer( q, 52.0, 0.42, px ) * 1.6;
        stars += starLayer( q, 110.0, 0.25 + 0.6 * light, px ) * 0.9;
        col += stars * ( 1.0 - 0.7 * dust * light ) * ( 1.0 - 0.55 * moonP );
    }
    float m = max( dot( d, MOON ), 0.0 ), off = sqrt( max( 2.0 - 2.0 * m, 0.0 ) );
    float disc = smoothstep( 0.0400 + px, 0.0400 - px, off );
    col += moonP * swell * vec3( 0.55, 0.72, 1.0 ) * ( 0.045 + 0.16 * pow( m, 40.0 ) + 0.55 * pow( m, 900.0 ) );
    vec3 face = vec3( 1.0, 0.97, 0.90 )
                * ( 1.25 + 0.55 * ( smoothNoise( d * 55.0 ) - 0.5 ) + 0.35 * ( smoothNoise( d * 130.0 ) - 0.5 ) );
    return mix( col, face * 1.8 * swell, disc * moonP );
}

/**  How open the way to the sky is.
 *
 * @param p     The place. (in)
 * @param d     The direction (unit). (in)
 * @param soft  How blurred the edge is, metres. (in)
 *
 * @return
 *   1 through the slit, 0 at the dome.
 **/
float gap( vec3 p, vec3 d, float soft )
{
    vec3  c = p - vec3( 0.0, WALL, 0.0 );
    float b = dot( c, d ), e = b * b - dot( c, c ) + DOME * DOME;
    vec3  q = spin( c + d * ( -b + sqrt( max( e, 0.0 ) ) ), -vPose.x );
    float up = atan( q.y, q.z ), s = soft / DOME, x = SLIT.x * vPose.z;
    return smoothstep( x + soft, x - soft, abs( q.x ) ) * smoothstep( SLIT.y - s, SLIT.y + s, up )
           * smoothstep( SLIT.z + s, SLIT.z - s, up ) * smoothstep( 0.0, 0.03, vPose.z );
}

/**  The shadow of the telescope's mirror.
 *
 * @param p     The place. (in)
 * @param d     The direction to the light (unit). (in)
 * @param soft  How blurred the shadow is, for each metre of the way. (in)
 *
 * @return
 *   0 in the shadow .. 1.
 **/
float past( vec3 p, vec3 d, float soft )
{
    vec3  along = spin( lift( vec3( 0.0, 0.0, 1.0 ), vPose.y ), vPose.x ), c = vec3( 0.0, AXLE, 0.0 ) - 3.6 * along - p;
    float f = dot( d, along ), s = dot( c, along ) / ( abs( f ) < 0.05 ? 0.05 : f );
    if ( s < 0.3 )
        return 1.0;
    float w = 0.05 + soft * s;
    return smoothstep( 4.0 - w, 4.0 + w, length( d * s - c ) );
}

/**  How bright the lamps under the gallery are.
 *
 * @param a  Where along the wall, radians. (in)
 *
 * @return
 *   0..1, soft from lamp to lamp.
 **/
float lampAt( float a )
{
    float x = fract( a / TURN ) * 24.0 - 0.5, i = floor( x ), f = x - i;
    float u = smoothstep( 0.1, 0.85, audioChroma[int( mod( i, 12.0 ) )] );
    float v = smoothstep( 0.1, 0.85, audioChroma[int( mod( i + 1.0, 12.0 ) )] );
    return 0.34 + 0.80 * mix( u, v, f * f * ( 3.0 - 2.0 * f ) );
}

/**  What stands in a direction: the sky in the slit, the dark dome, the row of lamps under the gallery.
 *
 * @param p     The place. (in)
 * @param d     The direction (unit). (in)
 * @param soft  How blurred the picture is, 0..1. (in)
 *
 * @return
 *   The light.
 **/
vec3 around( vec3 p, vec3 d, float soft )
{
    float open = gap( p, d, 0.1 + 9.0 * soft );
    vec3  col = vec3( 0.010, 0.011, 0.014 ) + 0.015 * RED * smoothstep( 0.4, -0.3, d.y );
    if ( open > 0.003 )
        col = mix( col, sky( d, 0.004, soft < 0.03 ), open );
    float a = max( dot( d.xz, d.xz ), 1e-3 ), b = dot( p.xz, d.xz );
    float s = ( -b + sqrt( max( b * b - a * ( dot( p.xz, p.xz ) - 324.0 ), 0.0 ) ) ) / a;
    vec3  q = p + d * s;
    float w = 0.10 + 0.6 * soft * s, x = atan( q.x, q.z ) / TURN * 24.0, h = ( q.y - 5.75 ) / w;
    float side = abs( fract( x ) - 0.5 ) * TURN / 24.0 * 18.0 / ( 0.3 + w );
    return col + RED * lampAt( atan( q.x, q.z ) ) * exp( -h * h - side * side ) * 0.3 / w;
}

/**  The sixty hexagons of the mirror.
 *
 * @param q     The place in the tube's frame, metres from its axis. (in)
 * @param edge  How far the hexagon's rim is, metres. (out)
 *
 * @return
 *   The light one gives.
 **/
vec3 mosaic( vec2 q, out float edge )
{
    vec3 h = vec3( q.x / HEX - 0.57735027 * q.y / HEX, 1.15470054 * q.y / HEX, 0.0 );
    h.z = -h.x - h.y;
    vec3 r = floor( h + 0.5 ), e = abs( r - h );
    if ( e.x > e.y && e.x > e.z )
        r.x = -r.y - r.z;
    else if ( e.y > e.z )
        r.y = -r.x - r.z;
    else
        r.z = -r.x - r.y;
    vec2 c = HEX * vec2( r.x + 0.5 * r.y, 0.8660254 * r.y ), o = abs( q - c );
    edge = 0.5 * HEX - max( o.x, 0.5 * o.x + 0.8660254 * o.y );
    float ring = max( abs( r.x ), max( abs( r.y ), abs( r.z ) ) );
    float at = fract( atan( c.y, c.x ) / TURN + 0.001 ),
          n = 3.0 * ring * ( ring - 1.0 ) + floor( 6.0 * ring * at + 0.01 );
    float x = clamp( n / 59.0, 0.0, 1.0 ), loud = band( clamp( int( 1.0 + 28.0 * x ), 0, 31 ) );
    // the ring of the beat: two clocks side by side, the bar and, over a drone, seven seconds
    vec2  p = fract( vec2( 4.0 * audioBarPhase, sceneTime / 7.0 ) ), w = ( vec2( ring ) - 7.0 * p + 0.8 ) / 0.8;
    vec2  on = exp( -w * w );
    float beat = mix( on.x, on.y, clamp( audioAmbient, 0.0, 1.0 ) );
    return tone( x ) * ( 1.9 * loud * loud + 0.10 * beat * ( 0.4 + loud ) );
}

/**  The mirror's light as a whole.
 *
 * @param x  From its middle 0 to its rim 1. (in)
 *
 * @return
 *   The light.
 **/
vec3 blend( float x )
{
    vec3 sum = vec3( 0.0 );
    for ( int i = 0; i < 4; ++i )
    {
        float k = ( float( i ) + 0.5 ) / 4.0, loud = band( 2 + 7 * i );
        sum += tone( k * k ) * loud * loud * exp( -4.0 * ( x - k ) * ( x - k ) );
    }
    return sum * 0.55;
}

/**  The column of light over the mirror, along a ray.
 *
 * @param d    The ray's direction (unit). (in)
 * @param far  Where it ends, metres. (in)
 *
 * @return
 *   Its light.
 **/
vec3 column( vec3 d, float far )
{
    vec3  e = lift( spin( vEye - vec3( 0.0, AXLE, 0.0 ), -vPose.x ), -vPose.y ),
          v = lift( spin( d, -vPose.x ), -vPose.y );
    float a = max( dot( v.xy, v.xy ), 1e-5 ), b = dot( e.xy, v.xy ), k = b * b - a * ( dot( e.xy, e.xy ) - 14.4 );
    if ( k <= 0.0 )
        return vec3( 0.0 );
    vec2  s = ( -b + vec2( -1.0, 1.0 ) * sqrt( k ) ) / a;
    float low = ( -3.2 - e.z ) / ( abs( v.z ) < 1e-4 ? 1e-4 : v.z ); // where the ray passes the mirror's plane
    s = v.z > 0.0 ? max( s, low ) : min( s, low );
    s = clamp( s, 0.0, min( far, 45.0 ) );
    float mid = 0.5 * ( s.x + s.y ), h = max( e.z + v.z * mid + 3.2, 0.0 );
    return blend( length( e.xy + v.xy * mid ) / 3.8 ) * ( 0.9 + 0.35 * audioKick ) * 0.010 * ( s.y - s.x )
           * exp( -h / 13.0 );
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float dist = length( vPos ), swell = 0.75 + 0.45 * audioSwell;
    vec3  d = vPos / max( dist, 1e-4 ), p = vEye + vPos, col;
    float px = clamp( length( fwidth( d ) ), 1e-4, 0.01 );
    vec3  moon = vec3( 0.62, 0.78, 1.10 ) * moonP * swell;
    vec3  night = mix( vec3( 0.42, 0.48, 0.78 ), vec3( 0.30, 0.42, 0.72 ), moonP ) * swell;
    if ( vPart == 0 )
    {
        col = sky( d, px, true );
        dist = 60.0;
    }
    else
    {
        bool hall = vPart < 3;
        vec4 t0 = hall ? texture( texMeshMaterial, vec3( vUV, 0.0 ) ) : texture( texMeshMaterial2, vec3( vUV, 0.0 ) );
        vec3 mr = hall ? texture( texMeshMaterial, vec3( vUV, 1.0 ) ).rgb
                       : texture( texMeshMaterial2, vec3( vUV, 1.0 ) ).rgb;
        vec3 m = hall ? texture( texMeshMaterial, vec3( vUV, 2.0 ) ).rgb
                      : texture( texMeshMaterial2, vec3( vUV, 2.0 ) ).rgb;
        vec3 base = pow( t0.rgb, vec3( 2.2 ) );
        if ( !hall ) // its paint is old
            base = mix( vec3( dot( base, vec3( 0.3, 0.5, 0.2 ) ) ), base, 0.72 );
        vec3 n0 = normalize( vNormal );
        n0 = normalize( n0 - 0.999 * d * max( dot( n0, d ), 0.0 ) ); // at its outline a surface is seen edge-on
        vec3  n = normalize( cotangentFrame( n0, vPos, vUV ) * normalize( m * 2.0 - 1.0 + vec3( 0.0, 0.0, 1e-3 ) ) );
        float rough = clamp( mr.g, 0.05, 1.0 ), metal = mr.b, nv = max( dot( n, -d ), 0.0 ), edge;
        vec3  f0 = mix( vec3( 0.045 ), base, metal ), diff = base * ( 1.0 - metal ), r = reflect( d, n );
        vec3  fres = f0 + ( 1.0 - f0 ) * 0.7 * pow( 1.0 - nv, 5.0 ), full = diff + 0.30 * f0;
        // the red lamps: painted into the hall, six for all on the telescope
        float red = 0.0;
        if ( hall )
            red = t0.a * t0.a * lampAt( atan( p.x, p.z ) );
        else
            for ( int i = 0; i < 6; ++i )
            {
                float a = TURN * ( float( i ) + 0.5 ) / 6.0;
                vec3  to = vec3( 18.0 * sin( a ), 5.6, 18.0 * cos( a ) ) - p;
                float d2 = dot( to, to );
                red += lampAt( a ) * ( 0.15 + 0.85 * max( dot( n, to ) / sqrt( d2 ), 0.0 ) ) * 9.0 / ( d2 + 20.0 );
            }
        col = full * RED * red * 1.5;
        // the sky's light through the slit: five patches of it
        for ( int i = 0; i < 5; ++i )
        {
            float b = 0.42 + 0.36 * float( i );
            vec3  way = spin( vec3( 0.0, sin( b ), cos( b ) ), vPose.x ), to = vec3( 0.0, WALL, 0.0 ) + DOME * way - p;
            float d2 = dot( to, to ), l = max( dot( n, to ), 0.0 ) * max( dot( way, to ), 0.0 ) / ( d2 * ( d2 + 6.0 ) );
            col += full * night * l * 24.0 * vPose.z * ( hall ? past( p, to / sqrt( d2 ), 0.12 ) : 1.0 );
        }
        // the moon
        float ml = dot( n, MOON ), lit = 0.0, gloss = 2.0 / ( pow( rough, 4.0 ) + 0.004 );
        if ( ml > 0.0 && moonP > 0.01 )
            lit = gap( p + n * 0.05, MOON, 0.10 ) * ( hall ? past( p, MOON, 0.010 ) : 1.0 );
        if ( vPart == 2 )
            lit *= step( length( vOwn - vec3( 0.0, WALL, 0.0 ) ), DOME + 0.05 );
        float gleam = pow( max( dot( n, normalize( MOON - d ) ), 0.0 ), gloss ) * ( gloss + 2.0 ) * 0.125;
        col += moon * lit * ( 2.6 * diff * ml + f0 * min( gleam, 5.0 ) );
        col += full * ( vec3( 0.0045, 0.0055, 0.0090 ) + 0.006 * RED ) * ( 1.2 - 0.4 * n.y );
        if ( vPart == 4 && mr.r > 0.5 && vOwn.z < -2.0 ) // the great mirror
        {
            vec3 shine = mosaic( vOwn.xy, edge );
            col = 0.80 * around( p, r, 0.02 )
                  + shine * smoothstep( 0.0, 0.05, edge ) * ( 0.65 + 0.35 * smoothstep( 0.0, 0.25, edge ) );
        }
        else
        {
            col += fres * around( p + n * 0.05, r, rough * rough );
            if ( mr.r > 0.5 && hall ) // the lamps themselves
                col = t0.g > 0.7 ? vec3( 0.35, 0.30, 0.24 ) : RED * 2.4 * lampAt( atan( p.x, p.z ) );
        }
        if ( vPart == 4 ) // the mirror's light on struts and rings
        {
            vec3  o = lift( spin( n, -vPose.x ), -vPose.y );
            float h = vOwn.z + 3.3;
            col += full * blend( length( vOwn.xy ) / 4.0 ) * ( 0.75 + 2.25 * max( -o.z, 0.0 ) )
                   * smoothstep( -0.5, 0.5, h ) / ( 1.0 + 0.020 * h * h );
        }
    }
    col += column( d, dist );
    if ( moonP > 0.01 ) // the moon's shaft in the haze
    {
        float sum = 0.0, far = min( dist, 36.0 ), c = max( dot( d, MOON ), 0.0 );
        for ( int i = 0; i < 16; ++i )
        {
            vec3 q = vEye + d * far * ( float( i ) + 0.5 ) / 16.0;
            if ( length( q - vec3( 0.0, WALL, 0.0 ) ) < DOME || q.y < WALL )
                sum += gap( q, MOON, 0.35 ) * past( q, MOON, 0.02 );
        }
        col += moon * sum * far / 16.0 * ( 0.0014 + 0.010 * pow( c, 6.0 ) );
    }
    fragColor = vec4( pow( 1.0 - exp( -1.70 * col ), vec3( 0.4545 ) ) + 0.10 * min( max( col - 1.4, 0.0 ), 6.0 ), 1.0 );
}
