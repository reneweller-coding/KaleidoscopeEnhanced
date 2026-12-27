#version 330 core
/*****************************************************************************\
 *                              GlassHouses.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  GLASS HOUSES: seven farms under domes on a moon without air, and round them nothing but craters.
 *
 *  Under each dome it is always the hour its plants like best.  At night, that lasts two weeks here, one sees them from
 * a hundred kilometres off: seven warm drops of light on the grey ground.
 *
 *    sceneTime     -> the camera's circle round the town
 *    audioSpectrum -> the light under the domes, one part of the spectrum each (light only)
 *    audioSwell    -> the world in the sky, as it lights the ground (light only)
 *    audioKick     -> the lamps outside (light only)
 *
 *  Per entry: viewP 0 round the town, 1 low past the landing field, 2 from high above; tintP the hue of the plants'
 * light; kindP the world in the sky.  Model: Tools/shipyard/claims.py, dome_town.  Ground and glass are drawn here.
 *
 *  @author René Weller
 */

out vec4 fragColor; ///< The pixel's colour (output).

uniform float          time;                  ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float          audioKick;             ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float          audioSwell;            ///< Slow loudness envelope, 0..1 (seconds).
uniform float          audioSpectrumSlow[32]; ///< The spectrum over half a second.
uniform sampler2DArray texMeshMaterial;       ///< The model's material (base colour, roughness and own light, normals).
uniform int            texMeshMaterialLayers; ///< Number of layers in texMeshMaterial.

uniform float tintP; ///< Hue of the nebula or the light, radians.
uniform float kindP; ///< The planet: 0 seas, 1 a banded giant, 2 a dry one; below 0 there is none.

in vec2  vUV;     ///< Material texture coordinate.
in vec3  vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
in vec3  vPos;    ///< Position relative to the camera, along the world's axes.
in vec3  vWorld;  ///< Position in the scene, tens of metres.
in float vPart;   ///< 0 the sky, 1 the first model, 2 the second.

/**  HSV (all 0..1) to RGB.
 *
 * @param c  Hue, saturation, value. (in)
 *
 * @return
 *   The colour.
 **/
vec3 hsv2rgb( vec3 c )
{
    vec4 k = vec4( 1.0, 2.0 / 3.0, 1.0 / 3.0, 3.0 );
    vec3 p = abs( fract( c.xxx + k.xyz ) * 6.0 - k.www );
    return c.z * mix( k.xxx, clamp( p - k.xxx, 0.0, 1.0 ), c.y );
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

/**  Smooth 3D value noise, 0..1.
 *
 * @param x  The position. (in)
 *
 * @return
 *   The noise.
 **/
float valueNoise3( vec3 x )
{
    ivec3 i = ivec3( floor( x ) ); // whole numbers: a corner is the same number seen from every cell round it
    vec3  f = fract( x );
    f = f * f * ( 3.0 - 2.0 * f );
    float n000 = hash13( vec3( i + ivec3( 0, 0, 0 ) ) ), n100 = hash13( vec3( i + ivec3( 1, 0, 0 ) ) );
    float n010 = hash13( vec3( i + ivec3( 0, 1, 0 ) ) ), n110 = hash13( vec3( i + ivec3( 1, 1, 0 ) ) );
    float n001 = hash13( vec3( i + ivec3( 0, 0, 1 ) ) ), n101 = hash13( vec3( i + ivec3( 1, 0, 1 ) ) );
    float n011 = hash13( vec3( i + ivec3( 0, 1, 1 ) ) ), n111 = hash13( vec3( i + ivec3( 1, 1, 1 ) ) );
    return mix( mix( mix( n000, n100, f.x ), mix( n010, n110, f.x ), f.y ),
                mix( mix( n001, n101, f.x ), mix( n011, n111, f.x ), f.y ), f.z );
}

/**  Fractal noise, 0..1, that leaves out the octaves finer than a pixel.
 *
 * @param p     The position. (in)
 * @param foot  Width of a pixel in the same units (0: all octaves). (in)
 *
 * @return
 *   The sum of up to six octaves of value noise.
 **/
float fbm( vec3 p, float foot )
{
    float v = 0.0, a = 0.5;
    for ( int i = 0; i < 6; ++i )
    {
        float keep = 1.0 - smoothstep( 0.25, 0.7, foot );
        v += a * mix( 0.5, valueNoise3( p ), keep );
        p = mat3( 0.0, 1.6, 1.2, -1.6, 0.72, -0.96, -1.2, -0.96, 1.28 ) * p + 7.1;
        foot *= 2.0;
        a *= 0.5;
    }
    return v;
}

/**  One layer of round stars, one at a jittered place in some of the cells of a raster on the sphere.
 *
 * @param d      View direction (unit). (in)
 * @param k      Cells across a radian. (in)
 * @param share  Share of the cells that hold a star. (in)
 * @param px     Width of a pixel in radians. (in)
 *
 * @return
 *   The light of the layer.
 **/
vec3 starLayer( vec3 d, float k, float share, float px )
{
    vec3  cell = floor( d * k );
    vec3  h = vec3( hash13( cell + 3.1 ), hash13( cell + 11.7 ), hash13( cell + 23.3 ) );
    vec3  c = normalize( cell + 0.5 + ( h - 0.5 ) * 0.5 ) * k;
    vec3  q = abs( c - cell - 0.5 );
    float r = clamp( 1.5 * px * k, 0.05, 0.22 );
    float whole = 1.0 - smoothstep( 0.5 - 1.6 * r, 0.5 - r, max( q.x, max( q.y, q.z ) ) ); // not across a cell's wall
    vec3  e = d * k - c;
    float s = exp( -3.0 * dot( e, e ) / ( r * r ) ) * whole * step( hash13( cell + 41.9 ), share );
    float m = hash13( cell + 57.3 );
    return s * ( 0.12 + 1.5 * m * m * m * m ) * mix( vec3( 1.0, 0.80, 0.62 ), vec3( 0.72, 0.84, 1.0 ), h.x );
}

/**  The starry sky: two layers of stars and the glow of the galaxy's band.
 *
 * @param d   View direction (unit). (in)
 * @param px  Width of a pixel in radians. (in)
 *
 * @return
 *   The light of the sky.
 **/
vec3 stars( vec3 d, float px )
{
    float band = exp( -10.0 * pow( dot( d, normalize( vec3( 0.35, 0.82, -0.28 ) ) ) - 0.10, 2.0 ) );
    float dust = fbm( d * 4.0 + 3.0, px * 4.0 );
    vec3  col = starLayer( d, 46.0, 0.30, px ) + starLayer( d, 110.0, 0.16 + 0.34 * band, px ) * 0.6;
    return col + vec3( 0.050, 0.052, 0.068 ) * band * smoothstep( 0.25, 0.85, dust );
}

/// What a point of a hull is made of.
struct Skin
{
    vec3  base;  ///< Base colour, brought to a common brightness and darkened by the shade.
    vec3  lamps; ///< Its own light: windows, floodlights, drives.
    vec3  n;     ///< The normal with the relief.
    float rough; ///< Roughness, 0..1.
    float metal; ///< Metalness, 0..1.
    float shade; ///< Share of the sky it sees, 0..1.
};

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

/**  Reads a model's material at this fragment.
 *
 * @param tex     The material's texture array. (in)
 * @param layers  Its number of layers. (in)
 *
 * @return
 *   The surface.
 **/
Skin skin( sampler2DArray tex, int layers )
{
    Skin k;
    k.base = texture( tex, vec3( vUV, 0.0 ) ).rgb;
    k.rough = 0.55;
    k.metal = 0.35;
    float lamp = 0.0;
    if ( layers >= 2 )
    {
        vec4 mr = texture( tex, vec3( vUV, 1.0 ) );
        k.rough = mr.g;
        k.metal = mr.b;
        lamp = mr.r;
    }
    // The base colour gives the lamp only its hue: as a factor it would dim it a second time.
    k.lamps = k.base * ( lamp / max( max( k.base.r, max( k.base.g, k.base.b ) ), 0.02 ) );
    k.shade = min( length( vNormal ), 1.0 );
    k.n = normalize( vNormal );
    if ( layers >= 3 )
    {
        vec3 m = texture( tex, vec3( vUV, 2.0 ) ).rgb * 2.0 - 1.0;
        k.n = normalize( cotangentFrame( k.n, vPos, vUV ) * normalize( m + vec3( 0.0, 0.0, 1e-3 ) ) );
    }
    // The coarsest mip is the sheet's average: dark and bright liveries come out alike.
    vec3 avg = textureLod( tex, vec3( 0.5, 0.5, 0.0 ), 20.0 ).rgb;
    k.base *= clamp( 0.20 / max( dot( avg, vec3( 0.299, 0.587, 0.114 ) ), 0.02 ), 0.30, 2.0 );
    return k;
}

/**  The light of a distant source on a surface.
 *
 * @param k  The surface. (in)
 * @param v  Direction to the viewer (unit). (in)
 * @param l  Direction to the source (unit). (in)
 * @param c  Its colour and strength. (in)
 *
 * @return
 *   The reflected light.
 **/
vec3 lit( Skin k, vec3 v, vec3 l, vec3 c )
{
    float open = smoothstep( 0.05, 0.55, k.shade ); // no cast shadows: what lies deep gets little of it
    float diff = max( dot( k.n, l ), 0.0 );
    float gloss = mix( 90.0, 8.0, k.rough );
    float spec = pow( max( dot( k.n, normalize( l + v ) ), 0.0 ), gloss ) * ( 0.15 + 0.85 * ( 1.0 - k.rough ) );
    return c * open * ( k.base * diff + mix( vec3( 0.30 ), k.base, k.metal ) * spec * step( 0.0, dot( k.n, l ) ) );
}

/**  A planet seen from space: land, sea and cloud or the bands of a giant, its night side with the lights of towns,
 * the thin air along its limb.
 *
 * @param d     View direction (unit). (in)
 * @param c     Direction to the planet's centre (unit). (in)
 * @param sr    Sine of its angular radius (1: the camera stands on it). (in)
 * @param sun   Direction to its sun (unit). (in)
 * @param turn  Its rotation in radians. (in)
 * @param kind  0 a world with seas, 1 a banded giant, 2 a dry one. (in)
 * @param px    Width of a pixel in radians. (in)
 *
 * @return
 *   Its light (rgb) and how much of the sky it covers (a).
 **/
vec4 globe( vec3 d, vec3 c, float sr, vec3 sun, float turn, float kind, float px )
{
    float b = dot( d, c );
    float off = sqrt( max( 1.0 - b * b, 0.0 ) ); // how far the ray passes the centre
    float cover = ( 1.0 - smoothstep( sr - px, sr + px, off ) ) * step( 0.0, b );
    vec3  foot = normalize( d * b - c + 1e-6 ); // the limb's point under this direction
    vec3  air = kind < 0.5 ? vec3( 0.28, 0.55, 1.0 ) : kind < 1.5 ? vec3( 0.95, 0.75, 0.5 )
                                                                  : vec3( 0.9, 0.5, 0.3 );
    float up = max( off - sr, 0.0 ) / ( 0.018 * sr );
    float day = smoothstep( -0.22, 0.35, dot( foot, sun ) );
    vec3  halo = air * exp( -up * 1.3 ) * day * step( 0.0, b ) * 0.85;
    if ( cover <= 0.0 )
        return vec4( halo, 0.0 );

    float s = sqrt( max( sr * sr - min( off, sr ) * min( off, sr ), 0.0 ) );
    float t = b - s;
    vec3  n = normalize( d * t - c );
    float face = max( dot( n, -d ), 0.03 );
    float f = px * t / ( sr * face ); // a pixel's width on the globe, in radii
    float ct = cos( turn ), st = sin( turn );
    vec3  g = vec3( ct * n.x + st * n.z, 0.92 * n.y + 0.39 * ( ct * n.z - st * n.x ),
                    0.92 * ( ct * n.z - st * n.x ) - 0.39 * n.y );
    float light = dot( n, sun );
    float lit = smoothstep( -0.08, 0.35, light ) * ( 0.25 + 0.75 * max( light, 0.0 ) );
    vec3  col;
    if ( kind > 0.5 && kind < 1.5 )
    {
        float w = fbm( g * vec3( 3.0, 9.0, 3.0 ), f * 9.0 ) - 0.5;
        float band = 0.5 + 0.5 * sin( 26.0 * g.y + 5.0 * w );
        float fine = fbm( vec3( g.x * 4.0, g.y * 46.0 + 3.0 * w, g.z * 4.0 ), f * 46.0 );
        col = mix( vec3( 0.62, 0.42, 0.28 ), vec3( 0.88, 0.78, 0.62 ), band ) * ( 0.65 + 0.7 * fine );
        col *= lit;
    }
    else
    {
        float h = fbm( g * 2.1 + 4.0, f * 2.1 );
        float rough = fbm( g * 11.0, f * 11.0 );
        float land = smoothstep( 0.50, 0.53, h + 0.10 * ( rough - 0.5 ) );
        vec3  soil = mix( vec3( 0.16, 0.24, 0.10 ), vec3( 0.46, 0.36, 0.22 ), smoothstep( 0.35, 0.65, rough ) );
        vec3  sea = vec3( 0.012, 0.055, 0.12 );
        if ( kind > 1.5 )
        {
            soil = mix( vec3( 0.42, 0.20, 0.11 ), vec3( 0.66, 0.42, 0.25 ), rough );
            sea = soil * 0.55;
        }
        col = mix( sea, soil, land );
        vec3  w = vec3( fbm( g * 3.0 + 0.004 * time, f * 3.0 ), fbm( g * 3.0 + 8.0, f * 3.0 ), 0.5 ) - 0.5;
        float cloud = smoothstep( 0.50, 0.74, fbm( g * vec3( 5.0, 8.0, 5.0 ) + 3.2 * w + 21.0, f * 8.0 ) );
        cloud *= kind > 1.5 ? 0.35 : 0.92;
        col = mix( col, vec3( 0.86, 0.89, 0.93 ), cloud ) * lit;
        float glint = pow( max( dot( reflect( d, n ), sun ), 0.0 ), 60.0 ) * ( 1.0 - land ) * ( 1.0 - cloud );
        col += vec3( 1.0, 0.86, 0.66 ) * glint * 0.6 * ( kind > 1.5 ? 0.0 : 1.0 );
        // towns: clusters along the coasts, only at night
        float town = smoothstep( 0.60, 0.80, fbm( g * 38.0, f * 38.0 ) )
                     * smoothstep( 0.48, 0.66, fbm( g * 7.0 + 31.0, f * 7.0 ) );
        col += vec3( 1.0, 0.66, 0.30 ) * town * land * ( 1.0 - cloud ) * ( 1.0 - smoothstep( -0.12, 0.05, light ) )
               * 0.8;
    }
    float rim = pow( 1.0 - face, 3.0 );
    col = mix( col, air * day * 0.9, 0.75 * rim );
    return vec4( mix( halo, col, cover ), cover );
}

/**  How loud the music is at a place along a row that holds the whole spectrum, from the lows to the highs.
 *
 * @param u  The place, 0..1. (in)
 *
 * @return
 *   The slowed level there, 0..1, smooth from band to band.
 **/
float bandAt( float u )
{
    float x = clamp( u, 0.0, 0.999 ) * 25.0;
    int   i = int( x );
    return clamp( 1.5 * mix( audioSpectrumSlow[i], audioSpectrumSlow[i + 1], fract( x ) ), 0.0, 1.0 );
}

/**  Smooth 2D value noise, 0..1.
 *
 * @param x  The position. (in)
 *
 * @return
 *   The noise.
 **/
float bump( vec2 x )
{
    ivec2 i = ivec2( floor( x ) );
    vec2  f = fract( x );
    f = f * f * ( 3.0 - 2.0 * f );
    float a = hash13( vec3( i, 5 ) ), b = hash13( vec3( i + ivec2( 1, 0 ), 5 ) );
    float c = hash13( vec3( i + ivec2( 0, 1 ), 5 ) ), d = hash13( vec3( i + ivec2( 1, 1 ), 5 ) );
    return mix( mix( a, b, f.x ), mix( c, d, f.x ), f.y );
}

const float Moon = 9000.0;                         ///< The moon's radius, tens of metres.
const float Top = 16.0;                            ///< Nothing of the ground stands higher.
const vec3  Sun = vec3( -0.8571, 0.1870, 0.4800 ); ///< Direction to the sun, just over the horizon.

/// The domes: place on the ground and radius, tens of metres (claims.py, dome_town; the files are mirrored in x).
const vec3 Domes[7] = vec3[7]( vec3( 0.0, 0.0, 19.0 ), vec3( 33.0, 9.0, 13.0 ), vec3( -31.0, -6.0, 15.0 ),
                               vec3( -6.0, 37.0, 12.0 ), vec3( 25.0, -27.0, 14.0 ), vec3( -18.0, -37.0, 10.5 ),
                               vec3( -42.0, 26.0, 9.5 ) );

/**  How high the ground stands: craters of three sizes and hummocks, level where the town is.
 *
 * @param p     Place on the ground. (in)
 * @param many  How many octaves of hummocks are added up. (in)
 *
 * @return
 *   The height, tens of metres.
 **/
float ground( vec2 p, int many )
{
    float town = smoothstep( 62.0, 118.0, length( p ) ), h = 0.0, size = 170.0;
    for ( int k = 0; k < 3; ++k )
    {
        vec2 g = p / size + 7.7 * float( k ), i = floor( g );
        for ( int j = 0; j < 4; ++j ) // a bowl reaches into the neighbours: the four cells nearest to the point
        {
            vec2  c = i + vec2( j % 2, j / 2 ) + step( 0.5, fract( g ) ) - 1.0;
            vec3  key = vec3( c, float( k ) );
            float r = 0.22 + 0.26 * hash13( key + 3.0 ),
                  s = length( g - c - 0.5 - 0.24 * ( vec2( hash13( key ), hash13( key + 9.0 ) ) - 0.5 ) ) / r;
            h += size * r * 0.14
                 * ( s < 1.0 ? s * s - 0.72
                             : 0.28 * exp( -9.0 * ( s - 1.0 ) * ( s - 1.0 ) / 0.35 ) * smoothstep( 1.7, 1.2, s ) );
        }
        size *= 0.36;
    }
    float a = 3.6, f = 0.018;
    for ( int i = 0; i < many; ++i )
    {
        h += a * ( bump( p * f + 7.3 * float( i ) ) - 0.5 );
        a *= 0.46;
        f *= 2.13;
        p = vec2( 0.8 * p.x - 0.6 * p.y, 0.6 * p.x + 0.8 * p.y );
    }
    return min( h * mix( 0.02, 1.0, town ), Top );
}

/**  Where a ray meets the ground.
 *
 * @param o  The camera's place; the ground lies round y = 0. (in)
 * @param d  The ray's direction (unit). (in)
 *
 * @return
 *   How far it goes; a million where it meets none.
 **/
float toGround( vec3 o, vec3 d )
{
    vec3  c = vec3( o.x, -Moon, o.z );
    float b = dot( o - c, d ), r = Moon + Top, k = b * b - dot( o - c, o - c ) + r * r;
    if ( k <= 0.0 || ( b > 0.0 && o.y > Top ) )
        return 1e6;
    float t = max( -b - sqrt( k ), 0.0 ), old = t, over = 1.0;
    for ( int i = 0; i < 44; ++i )
    {
        vec3  p = o + d * t;
        float now = length( p - c ) - Moon - ground( p.xz, 2 );
        if ( now < 0.0015 * t )
            return mix( old, t, clamp( over / max( over - now, 1e-3 ), 0.0, 1.0 ) );
        old = t;
        over = now;
        t += max( 0.62 * now, 0.010 * t + 0.02 );
        if ( t > 1400.0 )
            break;
    }
    return 1e6;
}

/**  The domes along a ray: the light that fills them and the sheen of their glass.
 *
 * @param o     The camera's place. (in)
 * @param d     The view's direction (unit). (in)
 * @param far_  How far the view goes. (in)
 * @param grow  Colour of the plants' light. (in)
 * @param px    Width of a pixel in radians. (in)
 *
 * @return
 *   Their light (rgb) and how much they hide (a).
 **/
vec4 domes( vec3 o, vec3 d, float far_, vec3 grow, float px )
{
    vec3  sum = vec3( 0.0 );
    float hide = 0.0;
    for ( int i = 0; i < 7; ++i )
    {
        vec3 r = vec3( Domes[i].z, 0.62 * Domes[i].z, Domes[i].z ), p = ( o - vec3( Domes[i].x, 1.6, Domes[i].y ) ) / r,
             q = d / r;
        float a = dot( q, q ), b = dot( p, q ), h = b * b - a * ( dot( p, p ) - 1.0 );
        if ( h <= 0.0 )
            continue;
        float s = sqrt( h ), t0 = max( ( -b - s ) / a, 0.0 ), t1 = min( ( -b + s ) / a, far_ );
        float foot = ( 1.6 - o.y ) / ( abs( d.y ) < 1e-4 ? -1e-4 : d.y ); // the glass stands on the ground
        if ( d.y < 0.0 )
            t1 = min( t1, foot );
        else
            t0 = max( t0, foot );
        if ( t1 <= t0 )
            continue;
        float e = bandAt( ( float( i ) + 0.5 ) / 7.5 ), way = ( t1 - t0 ) / Domes[i].z;
        float edge = 1.0 - exp( -h / ( 6.0 * px * a * length( p ) + 1e-7 ) );
        vec3  c = mix( grow, vec3( 1.0, 0.86, 0.62 ), fract( 0.37 * float( i ) + 0.2 ) );
        sum += c * ( 0.05 + 0.13 * e ) * way * edge;
        vec3  m = normalize( ( p + q * t0 ) / r );
        float slope = abs( dot( m, d ) ), sheen = 0.04 + 0.70 * pow( 1.0 - slope, 4.0 );
        sum += edge * sheen
               * ( vec3( 0.10, 0.12, 0.17 ) + c * 0.12
                   + vec3( 1.0, 0.94, 0.84 ) * 3.0 * pow( max( dot( reflect( d, m ), Sun ), 0.0 ), 260.0 ) );
        hide = max( hide, edge * sheen * 0.5 );
    }
    return vec4( sum, hide );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float dist = length( vPos );
    vec3  dir = vPos / max( dist, 1e-4 ), v = -dir, eye = vWorld - vPos;
    float px = clamp( length( fwidth( dir ) ), 1e-4, 0.01 );
    vec3  grow = hsv2rgb( vec3( tintP / 6.2831853, 0.55, 1.0 ) ), col, tone = vec3( 1.0, 0.93, 0.84 );
    vec3  high = normalize( vec3( 0.34, 0.36, 0.87 ) ),
          glow = kindP < 0.5 ? vec3( 0.45, 0.60, 0.85 ) : vec3( 0.80, 0.64, 0.46 );
    float far_ = dist, back = 0.16 + 0.10 * audioSwell;
    if ( vPart < 0.5 )
    {
        far_ = toGround( eye, dir );
        vec4 g = globe( dir, high, 0.24, Sun, 0.004 * time, kindP, px );
        col = stars( dir, px ) * ( 1.0 - g.a ) + g.rgb * 0.95;
        if ( far_ < 1e5 )
        {
            vec3  p = eye + dir * far_;
            float e = max( 0.25, px * far_ * 1.2 );
            int   many = px * far_ < 0.4 ? 6 : px * far_ < 1.6 ? 4
                                                               : 2;
            float h = ground( p.xz, many );
            vec3  n = normalize(
                vec3( h - ground( p.xz + vec2( e, 0.0 ), many ), e, h - ground( p.xz + vec2( 0.0, e ), many ) ) );
            vec3 dust = mix( vec3( 0.30, 0.285, 0.27 ), vec3( 0.42, 0.40, 0.385 ), bump( p.xz * 0.05 ) );
            col = dust
                  * ( tone * 1.7 * max( dot( n, Sun ), 0.0 )
                      + glow * back * ( 0.35 + 0.65 * max( dot( n, high ), 0.0 ) ) + 0.02 );
            for ( int i = 0; i < 7; ++i ) // what falls out of the domes on the ground round them
            {
                vec3  l = vec3( Domes[i].x, 5.0, Domes[i].y ) - p;
                float r2 = dot( l, l ), rr = Domes[i].z * Domes[i].z;
                vec3  c = mix( grow, vec3( 1.0, 0.86, 0.62 ), fract( 0.37 * float( i ) + 0.2 ) );
                col += dust * c * ( 0.5 + 1.3 * bandAt( ( float( i ) + 0.5 ) / 7.5 ) )
                       * max( dot( n, l / sqrt( r2 ) ) + 0.15, 0.0 ) * rr / ( r2 + 0.3 * rr );
            }
        }
    }
    else
    {
        Skin k = skin( texMeshMaterial, texMeshMaterialLayers );
        // Under a dome its light falls from above; outside there is the sun, low, and the world in the sky.
        vec3  p = eye + vPos;
        float under = 0.0, e = 0.0;
        vec3  c = grow;
        for ( int i = 0; i < 7; ++i )
        {
            float w = smoothstep( 1.03, 0.98,
                                  length( ( p - vec3( Domes[i].x, 1.6, Domes[i].y ) )
                                          / vec3( Domes[i].z, 0.62 * Domes[i].z, Domes[i].z ) ) );
            under = max( under, w );
            e = mix( e, bandAt( ( float( i ) + 0.5 ) / 7.5 ), w );
            c = mix( c, mix( grow, vec3( 1.0, 0.86, 0.62 ), fract( 0.37 * float( i ) + 0.2 ) ), w );
        }
        col = k.base * ( glow * back * 0.6 + 0.09 ) * ( 0.35 + 1.3 * k.shade );
        col += lit( k, v, Sun, tone * 1.7 * ( 1.0 - 0.6 * under ) ) + lit( k, v, high, glow * back * 1.6 );
        col += lit( k, v, vec3( 0.0, 1.0, 0.0 ), mix( c, vec3( 1.0 ), 0.35 ) * under * ( 1.2 + 1.7 * e ) );
        col += k.lamps * ( 1.2 + 0.4 * audioKick );
    }
    vec4 g = domes( eye, dir, far_, grow, px );
    col = col * ( 1.0 - g.a ) + g.rgb;
    fragColor = vec4( max( col, 0.0 ), 1.0 );
}
