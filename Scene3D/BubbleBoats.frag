#version 330 core
/*****************************************************************************\
 *                              BubbleBoats.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  BUBBLE BOATS: a dozen boats made of nothing but force go out on a lake of methane, under an orange sky.
 *
 *  It is a hundred and eighty degrees below frost; the lake is as still as oil, and through the haze stands a giant
 * with its rings.  In every boat sit two of the machine folk.  The boats' skins shimmer, each to a part of the music,
 * and lie in the lake a second time.
 *
 *    sceneTime     -> the boats' way, the machines' turning, the slow waves
 *    audioSpectrum -> the boats: each one a part of the spectrum, the light and the bands on its skin
 *    audioSwell    -> the waves, the haze's glow
 *    audioKick     -> the machines' lights (light only)
 *
 *  Per entry: viewP 0 with the boats, 1 close to the lake, 2 from above; tintP the hue of the first boat; kindP the
 * planet. Model: Tools/shipyard/glide.py, machine_folk (a kit of 27, two instances).
 *
 *  @author René Weller
 */

out vec4 fragColor; ///< The pixel's colour (output).

uniform float          time;                  ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float          sceneTime;             ///< Seconds since this activation (starts at 0).
uniform float          audioKick;             ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float          audioSwell;            ///< Slow loudness envelope, 0..1 (seconds).
uniform float          audioSpectrumSlow[32]; ///< The spectrum over half a second.
uniform sampler2DArray texMeshMaterial;       ///< The model's material (base colour, roughness and own light, normals).
uniform int            texMeshMaterialLayers; ///< Number of layers in texMeshMaterial.

uniform float tintP; ///< Hue of the nebula or the light, radians.
uniform float kindP; ///< The planet: 0 seas, 1 a banded giant, 2 a dry one; below 0 there is none.

in vec2       vUV;     ///< Material texture coordinate.
in vec3       vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
in vec3       vPos;    ///< Position relative to the camera, along the world's axes.
in float      vPart;   ///< 0 the sky, 1 the first model, 2 the second.
flat in vec3  vEye;    ///< The camera's place; the lake lies at y = 0.
flat in vec3  vAura;   ///< The colour of this boat.
flat in float vImage;  ///< 1 for an image in the lake.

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

/**  A planet's rings.
 *
 * @param d     View direction (unit). (in)
 * @param c     Direction to the planet's centre (unit), which is one unit away. (in)
 * @param sr    The planet's radius in the same units. (in)
 * @param axis  The rings' axis (unit). (in)
 * @param sun   Direction to the sun (unit). (in)
 * @param px    Width of a pixel in radians. (in)
 *
 * @return
 *   Their light (rgb) and how much they hide (a); nothing where the planet stands before them.
 **/
vec4 rings( vec3 d, vec3 c, float sr, vec3 axis, vec3 sun, float px )
{
    float k = dot( d, axis );
    float t = dot( c, axis ) / ( abs( k ) < 1e-4 ? 1e-4 : k );
    if ( t < 0.0 )
        return vec4( 0.0 );
    vec3  q = d * t - c;
    float r = length( q ) / sr;
    float f = px * t / ( sr * max( abs( k ), 0.02 ) );
    float b = dot( d, c );
    float off2 = 1.0 - b * b;
    if ( off2 < sr * sr && t > b ) // behind the globe
        return vec4( 0.0 );
    float a = smoothstep( 1.32, 1.36, r ) * ( 1.0 - smoothstep( 2.30, 2.38, r ) );
    a *= 1.0 - 0.92 * smoothstep( 1.93, 1.94, r ) * ( 1.0 - smoothstep( 2.00, 2.01, r ) );
    float fine = fbm( vec3( r * 34.0, 3.0, 7.0 ), f * 34.0 ), broad = fbm( vec3( r * 6.0, 11.0, 2.0 ), f * 6.0 );
    a *= 0.25 + 0.75 * smoothstep( 0.30, 0.62, broad ) * ( 0.55 + 0.9 * fine );
    // the globe's shadow across them
    float along = dot( q, sun );
    float side = length( q - sun * along ) / sr;
    float shadow = 1.0 - ( 1.0 - smoothstep( 0.94, 1.04, side ) ) * step( along, 0.0 );
    vec3  col = mix( vec3( 0.62, 0.52, 0.42 ), vec3( 0.95, 0.90, 0.82 ), fine ) * ( 0.06 + 0.94 * shadow );
    return vec4( col * a * 0.8, a );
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

/**  A skin of force: a thin shell of light round something, brightest where one looks along it.
 *
 * @param ro    The camera in the shell's own frame, its middle the origin. (in)
 * @param d     View direction in that frame (unit). (in)
 * @param far_  Distance of the first solid thing in this direction. (in)
 * @param r     The shell's half axes. (in)
 * @param px    Width of a pixel in radians. (in)
 * @param run   How far the pattern on it has run, radians. (in)
 * @param at    Where along the shell's z the ray comes in, -1..1. (out)
 *
 * @return
 *   How much of its light is in the ray, 0 .. about 1.
 **/
float film( vec3 ro, vec3 d, float far_, vec3 r, float px, float run, out float at )
{
    vec3  p = ro / r, q = d / r;
    float a = dot( q, q ), b = dot( p, q ), h = b * b - a * ( dot( p, p ) - 1.0 );
    at = 0.0;
    if ( h <= 0.0 )
        return 0.0;
    float s = sqrt( h ), sum = 0.0;
    float edge = 1.0 - exp( -h / ( 6.0 * px * a * length( p ) + 1e-7 ) ); // the outline is a line of light, no step
    for ( int i = 0; i < 2; ++i )
    {
        float t = ( -b + ( i == 0 ? -s : s ) ) / a;
        vec3  e = p + q * t;
        float seen = smoothstep( 0.0, 0.02 * r.x, t ) * smoothstep( 0.0, 0.01 * r.x, far_ - t );
        float slope = abs( dot( normalize( e / r ), d ) );
        float wave = 0.5 + 0.5 * sin( 9.0 * e.z - run + 2.0 * sin( 3.0 * atan( e.y, e.x ) + 4.0 * e.z ) );
        sum += seen * ( 0.030 + 0.55 * pow( 1.0 - slope, 3.0 ) ) * ( 0.45 + 0.55 * wave );
        if ( i == 0 || t * a < s )
            at = e.z;
    }
    return sum * edge;
}

const int  Boats = 12;                           ///< How many boats there are.
const vec3 Sun = vec3( 0.5970, 0.2388, 0.7659 ); ///< Direction to the sun.

/**  Where a boat is; the same as in the vertex stage.
 *
 * @param i  Which one. (in)
 *
 * @return
 *   Its middle, metres; it dips a little into the lake.
 **/
vec3 boat( int i )
{
    float f = float( i ), side = i % 2 == 0 ? 1.0 : -1.0, row = float( i / 2 );
    vec3 p = vec3( side * ( 4.6 + 3.4 * fract( f * 0.618 ) + 2.6 * row ) + 0.5 * sin( 0.13 * sceneTime + 1.7 * f ), 0.0,
                   13.0 + 8.0 * row + 3.0 * fract( f * 0.37 )
                       + 0.42 * sceneTime * ( 0.92 + 0.16 * fract( f * 0.77 ) ) );
    p.y = 0.95 + 0.10 * sin( 0.55 * sceneTime + 2.3 * f );
    return p;
}

/**  The haze and what shows through it.
 *
 * @param d   View direction (unit). (in)
 * @param px  Width of a pixel in radians. (in)
 *
 * @return
 *   The light.
 **/
vec3 haze( vec3 d, float px )
{
    float low = exp( -5.0 * max( d.y, 0.0 ) ), s = max( dot( d, Sun ), 0.0 );
    float w = fbm( vec3( d.x * 2.0, d.y * 9.0, d.z * 2.0 + 0.004 * time ), px * 9.0 ) - 0.5;
    vec3  col = mix( vec3( 0.16, 0.075, 0.035 ), vec3( 0.62, 0.33, 0.13 ), clamp( low + 0.35 * w, 0.0, 1.0 ) )
                * ( 0.85 + 0.35 * audioSwell );
    vec3  c = normalize( vec3( -0.34, 0.34, 1.0 ) ), axis = normalize( vec3( 0.28, 0.92, -0.20 ) );
    vec4  g = globe( d, c, 0.17, Sun, 0.004 * time, kindP, px ), r = rings( d, c, 0.17, axis, Sun, px );
    float veil = 0.55 * ( 1.0 - 0.55 * low );
    col = mix( col, col * 0.45 + g.rgb * vec3( 1.0, 0.75, 0.5 ), g.a * veil );
    col = mix( col, col * 0.7 + r.rgb * vec3( 0.9, 0.62, 0.38 ), r.a * veil * 0.9 );
    col += vec3( 1.0, 0.62, 0.28 ) * ( 0.32 * pow( s, 24.0 ) + 0.55 * pow( s, 400.0 ) );
    // Hills of ice along the far shore.
    float a = atan( d.x, d.z ), hill = 0.020 + 0.035 * fbm( vec3( a * 5.0, 2.0, 1.0 ), px * 5.0 )
                                       + 0.010 * fbm( vec3( a * 31.0, 5.0, 1.0 ), px * 31.0 );
    return mix( vec3( 0.20, 0.105, 0.055 ), col, smoothstep( hill - px, hill + px, d.y ) );
}

/**  The boats' skins along a ray.
 *
 * @param ro   Where it starts. (in)
 * @param d    Its direction (unit). (in)
 * @param end  Where it ends. (in)
 * @param px   Width of a pixel in radians. (in)
 *
 * @return
 *   Their light.
 **/
vec3 skins( vec3 ro, vec3 d, float end, float px )
{
    vec3 sum = vec3( 0.0 );
    for ( int i = 0; i < Boats; ++i )
    {
        vec3  p = ro - boat( i );
        float b = dot( p, d );
        if ( dot( p, p ) - b * b > 2.6 || b > 1.7 )
            continue;
        float z, e = clamp( 1.6 * audioSpectrumSlow[( i * 5 + 1 ) % 24], 0.0, 1.0 );
        float s = film( p, d, end, vec3( 1.25, 1.12, 1.55 ), px, 1.1 * sceneTime + float( i ), z );
        float fine = 0.5 + 0.5 * sin( 22.0 * z - 1.4 * sceneTime );
        vec3  c = 0.5
                  + 0.5
                        * cos( 6.2831853
                               * ( tintP / 6.2831853 + 0.40 * fract( float( i ) * 0.618 ) + 0.10 * z
                                   + vec3( 0.0, 0.33, 0.67 ) ) );
        sum += c * s * ( 0.55 + 1.5 * e * ( 0.4 + 0.6 * fine ) );
    }
    return sum;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float dist = length( vPos );
    vec3  dir = vPos / max( dist, 1e-4 ), v = -dir, col;
    float px = clamp( length( fwidth( dir ) ), 1e-4, 0.01 );
    float down = max( -dir.y, 1e-4 ), s = vEye.y / down, foot = px * s / down;
    vec2  at = vEye.xz + dir.xz * s, go = vec2( 0.05, 0.10 ) * sceneTime;
    vec2  tilt = ( vec2( bump( at * 0.5 + go ), bump( at.yx * 0.45 - go ) ) - 0.5 ) * exp( -foot * 0.8 )
                 * ( 0.016 + 0.030 * audioSwell );
    // Round every boat small rings go out.
    for ( int i = 0; i < Boats; ++i )
    {
        vec2  u = at - boat( i ).xz;
        float r = length( u );
        if ( r < 9.0 )
            tilt += u / max( r, 0.2 ) * 0.020 * sin( 3.4 * r - 1.5 * sceneTime + float( i ) ) * exp( -0.45 * r )
                    * smoothstep( 0.6, 1.6, r ) * exp( -foot * 1.5 );
    }
    vec3  nor = normalize( vec3( tilt.x, 1.0, tilt.y ) );
    float fres = 0.06 + 0.94 * pow( 1.0 - max( dot( nor, v ), 0.0 ), 5.0 ), mirror = clamp( 0.30 + fres, 0.0, 1.0 );
    if ( vPart < 0.5 )
    {
        if ( dir.y > 0.0 )
            col = haze( dir, px ) + skins( vEye, dir, 1e6, px );
        else
        {
            vec3 r = reflect( dir, nor );
            r.y = abs( r.y ) + 0.001;
            r = normalize( r );
            col = ( haze( r, max( px, 0.002 ) ) + skins( vec3( at.x, 0.0, at.y ), r, 1e6, px * 2.0 ) ) * mirror
                  * vec3( 0.80, 0.78, 0.80 );
            col += skins( vEye, dir, s, px );
        }
    }
    else
    {
        Skin  k = skin( texMeshMaterial, texMeshMaterialLayers );
        float turn = vImage > 0.5 ? -1.0 : 1.0;
        col = k.base * ( vec3( 0.42, 0.24, 0.12 ) + vAura * 0.45 ) * ( 0.35 + k.shade );
        col += lit( k, v, vec3( Sun.x, turn * Sun.y, Sun.z ), vec3( 1.0, 0.70, 0.40 ) * 1.4 );
        col += lit( k, v, normalize( vec3( -0.3, turn * 0.5, -0.8 ) ), vec3( 0.70, 0.55, 0.45 ) * 0.7 );
        col += k.lamps * ( 0.9 + 0.35 * audioKick );
        if ( vImage > 0.5 )
            col *= mirror * vec3( 0.80, 0.78, 0.80 );
        col += skins( vEye, dir, dist, px );
    }
    fragColor = vec4( max( col, 0.0 ), 1.0 );
}
