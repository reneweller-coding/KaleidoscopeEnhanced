#version 330 core
/*****************************************************************************\
 *                              RunningDark.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  RUNNING DARK: a convoy with its lights out, in the shadow of a giant.
 *
 *  They left in what they had.  Two dozen old ships go one behind the other through the night of a great planet,
 * windows shut, beacons off; each shows one small lamp astern for the next to follow.  Of the planet one sees only the
 * thin bright line of its air, with the sun behind it, and storms that glow in the clouds of its night; of the ships,
 * what stands before that line.
 *
 *    sceneTime     -> the convoy's way, every ship's drifting in its place
 *    sceneProgress -> the camera's way along it
 *    audioSpectrum -> the lamps astern, the one window somebody forgot: each ship one band; the storms (light only)
 *    audioSwell    -> the bright line of the planet's air (light only)
 *    audioKick     -> the same, and the lamps (light only)
 *
 *  Per entry: viewP 0 in the midst of them, 1 from the side, against the bright line, 2 behind the last; kindP the
 * planet, tintP the hue of the sky, hueP the lamps'.  Model: a kit of eight ships (Tools/shipyard/dark.py, flotilla),
 * as often as the entry's instances.
 *
 *  @author René Weller
 */

out vec4 fragColor; ///< The pixel's colour (output).

uniform float          time;                  ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float          audioKick;             ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float          audioSwell;            ///< Slow loudness envelope, 0..1 (seconds).
uniform float          audioSpectrum[32];     ///< Spectrum bands, 0..1.
uniform float          audioSpectrumSlow[32]; ///< The spectrum over half a second.
uniform int            meshInstances;         ///< Number of instances the scene draws (the entry's instances).
uniform sampler2DArray texMeshMaterial;       ///< The model's material (base colour, roughness and own light, normals).
uniform int            texMeshMaterialLayers; ///< Number of layers in texMeshMaterial.

uniform float tintP; ///< Hue of the nebula or the light, radians.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
uniform float viewP; ///< Which of the scene's camera places (see the file description of the .frag).
uniform float kindP; ///< The world outside: 0 with seas, 1 a banded giant, 2 a dry one.

in vec2  vUV;     ///< Material texture coordinate.
in vec3  vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
in vec3  vPos;    ///< Position relative to the camera, along the world's axes.
in vec3  vLocal;  ///< Position in the model's own frame.
in float vPart;   ///< 0 the sky, 1 the first model, 2 the second.
in vec3  vEye;    ///< The camera's place in the world.
in float vKey;    ///< Which ship this is.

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

/**  Tells whether this fragment's picture comes from a given part of the shipyard's sheet (Tools/shipyard/atlas.py).
 *
 * @param r  The part: x, y, width, height in texels of the 3072 texel sheet. (in)
 *
 * @return
 *   1 inside it, 0 elsewhere.
 **/
float onSheet( vec4 r )
{
    vec2 q = ( vec2( vUV.x, 1.0 - vUV.y ) * 3072.0 - r.xy ) / r.zw; // the loader turns v round, the sheet counts from
                                                                    // the top
    return step( 0.0, q.x ) * step( q.x, 1.0 ) * step( 0.0, q.y ) * step( q.y, 1.0 );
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

/**  Where a ship of the convoy is.
 *
 * @param i  Its number, 0 the first. (in)
 *
 * @return
 *   Its place; they go along z, one behind the other, none quite in line.
 **/
vec3 berth( float i )
{
    vec3  h = dice( i + 2.3 ), g = dice( i + 40.9 );
    float side = mod( i, 2.0 ) < 0.5 ? -1.0 : 1.0;
    vec3  at = vec3( side * ( 20.0 + 34.0 * h.x ), ( h.y - 0.5 ) * 46.0, 560.0 - 27.0 * i + 9.0 * ( h.z - 0.5 ) );
    return at
           + vec3( 2.2 * sin( 0.041 * time + 6.28 * g.x ), 1.6 * sin( 0.035 * time + 6.28 * g.y ),
                   4.5 * sin( 0.027 * time + 6.28 * g.z ) );
}

/**  Where the planet and its sun stand.
 *
 * @param c    Direction to the planet's middle (unit). (out)
 * @param sr   Sine of its angular radius. (out)
 * @param sun  Direction to the sun behind it (unit). (out)
 **/
void heavens( out vec3 c, out float sr, out vec3 sun )
{
    if ( viewP > 0.5 && viewP < 1.5 )
    {
        c = normalize( vec3( -0.86, -0.62, 0.42 ) );
        sr = 0.70;
        sun = normalize( c + vec3( 0.10, 0.60, 0.16 ) );
    }
    else
    {
        c = normalize( vec3( -0.52, -0.30, 1.0 ) );
        sr = 0.52;
        sun = normalize( c + vec3( 0.36, 0.26, 0.10 ) );
    }
}

/**  How loud a ship's band is.
 *
 * @param i  Which ship. (in)
 *
 * @return
 *   0..1.
 **/
float loud( float i )
{
    int b = 1 + int( mod( 7.0 * i, 23.0 ) );
    return clamp( 1.7 * ( 0.8 * audioSpectrumSlow[b] + 0.2 * audioSpectrum[b] ), 0.0, 1.0 );
}

/**  What lies behind the craft.
 *
 * @param d   View direction (unit). (in)
 * @param px  Width of a pixel in radians. (in)
 *
 * @return
 *   The light of the sky.
 **/
vec3 backdrop( vec3 d, float px )
{
    vec3  warm = hsv2rgb( vec3( tintP / 6.2831853, 0.62, 1.0 ) ),
          cold = hsv2rgb( vec3( tintP / 6.2831853 + 0.42, 0.55, 0.55 ) );
    vec3  c, sun;
    float sr;
    heavens( c, sr, sun );
    float beat = 0.60 + 0.45 * audioSwell + 0.40 * audioKick, b = dot( d, c ), off = sqrt( max( 1.0 - b * b, 0.0 ) );
    vec3  col = stars( d, px ) * 0.85 + cold * 0.05 * smoothstep( 0.40, 0.75, fbm( d * 2.0 + 3.0, px * 2.0 ) );
    vec4  g = globe( d, c, sr, sun, 0.004 * time, kindP, px );
    col = col * ( 1.0 - g.a )
          + g.rgb * 1.30 * beat * smoothstep( 0.0, 0.05, 1.0 - g.a + smoothstep( 0.86 * sr, sr, off ) );
    vec3 air = kindP < 0.5 ? vec3( 0.38, 0.66, 1.0 ) : kindP < 1.5 ? vec3( 1.0, 0.72, 0.42 )
                                                                   : vec3( 1.0, 0.52, 0.30 );
    // Storms on the night side: whole regions of cloud lit from within, swelling and going down with a few bands each.
    if ( b > 0.0 && off < sr )
    {
        vec3  n = ( d * ( b - sqrt( max( sr * sr - off * off, 0.0 ) ) ) - c ) / sr;
        float a = 0.012 * time, ca = cos( a ), sa = sin( a ), foot = px / ( sr * max( -dot( n, d ), 0.05 ) );
        vec3  q = vec3( ca * n.x + sa * n.z, n.y * ( kindP > 0.5 && kindP < 1.5 ? 2.6 : 1.2 ), ca * n.z - sa * n.x );
        float puffs = fbm( q * 21.0, foot * 21.0 ), sum = 0.0;
        for ( int i = 0; i < 3; ++i )
        {
            float cloud = smoothstep(
                0.47, 0.70,
                fbm( q * ( 3.4 + 1.3 * float( i ) ) + 19.0 * float( i ) + vec3( 0.0, 0.035 * time, 0.0 ),
                     foot * 4.0 ) );
            sum += cloud * ( 0.10 + 0.95 * loud( 2.0 + 3.0 * float( i ) ) );
        }
        col += mix( air, vec3( 0.62, 0.66, 1.0 ), 0.55 ) * sum * ( 0.06 + 1.10 * puffs * puffs )
               * ( 0.75 + 0.35 * audioKick ) * smoothstep( 0.0, 0.25, -dot( n, d ) );
    }
    // The air with the sun behind it: a bright line, brightest where the sun is about to come up.
    float to = max( dot( normalize( d - c * b + 1e-5 ), normalize( sun - c * dot( sun, c ) ) ), 0.0 ),
          front = step( 0.0, b );
    float line = exp( -abs( off - sr ) / ( 0.006 + 0.9 * px ) ),
          veil = exp( -max( off - sr, 0.0 ) / 0.045 ) * step( sr, off )
                 + exp( -max( sr - off, 0.0 ) / 0.012 ) * step( off, sr );
    col += ( mix( air, vec3( 1.0 ), 0.45 ) * line * ( 0.05 + 1.10 * to * to )
             + air * veil * ( 0.03 + 0.34 * to * to * to ) )
           * front * beat;
    vec3 axis = normalize( vec3( 0.30, 0.94, -0.16 ) );
    vec4 r = rings( d, c, 0.62 * sr, axis, sun, px );
    if ( kindP > 0.5 && kindP < 1.5 )
        col = col * ( 1.0 - 0.8 * r.a ) + r.rgb * vec3( 0.40, 0.34, 0.28 ) * beat;
    return col;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float dist = length( vPos );
    vec3  dir = vPos / max( dist, 1e-4 ), v = -dir;
    float px = clamp( length( fwidth( dir ) ), 1e-4, 0.01 );
    vec3  col;
    if ( vPart < 0.5 )
        col = backdrop( dir, px );
    else
    {
        Skin  k = skin( texMeshMaterial, texMeshMaterialLayers );
        vec3  warm = hsv2rgb( vec3( tintP / 6.2831853, 0.62, 1.0 ) ),
              cold = hsv2rgb( vec3( tintP / 6.2831853 + 0.42, 0.55, 0.55 ) );
        vec3  c, sun, air = kindP < 0.5 ? vec3( 0.38, 0.66, 1.0 ) : kindP < 1.5 ? vec3( 1.0, 0.72, 0.42 )
                                                                                : vec3( 1.0, 0.52, 0.30 );
        float sr, beat = 0.60 + 0.45 * audioSwell + 0.40 * audioKick, e = loud( vKey ),
                  run = onSheet( vec4( 2688.0, 2560.0, 384.0, 384.0 ) ),
                  drive = onSheet( vec4( 2304.0, 2560.0, 384.0, 384.0 ) );
        heavens( c, sr, sun );
        vec3 rim = normalize( c + 1.05 * sr * normalize( sun - c * dot( sun, c ) ) ); // where the line is brightest
        col = k.base * ( cold * 0.20 + air * 0.07 * beat + 0.015 ) * ( 0.30 + 1.4 * k.shade );
        col += lit( k, v, rim, air * 5.0 * beat ) + lit( k, v, normalize( vec3( -rim.x, 0.6, -rim.z ) ), cold * 0.70 );
        col += air * 0.55 * beat * pow( 1.0 - max( dot( k.n, v ), 0.0 ), 3.0 ) * max( dot( dir, rim ), 0.0 ) * k.shade;
        // Shut windows; one in some hundreds has been forgotten.
        float forgot = step( 0.9925, hash13( floor( vLocal * 74.0 ) + vKey ) );
        col += k.lamps * ( 1.0 - run ) * ( 1.0 - drive ) * ( 0.012 + 0.85 * forgot * ( 0.4 + 0.9 * e ) )
               + k.lamps * run * 0.05 + vec3( 0.9, 0.35, 0.15 ) * drive * 0.09;
    }
    // The lamp each of them shows the next one.
    vec3  lamp = hsv2rgb( vec3( 0.53 + 0.09 * sin( hueP ), 0.62, 1.0 ) );
    float far = vPart < 0.5 ? 1e5 : dist;
    for ( int i = 0; i < 8 * meshInstances; ++i )
    {
        vec3  o = berth( float( i ) ) + vec3( 0.0, 3.0, -25.0 ) - vEye;
        float t = dot( o, dir ), off = length( o - dir * t ), r = max( 0.55, 1.4 * px * t );
        if ( t > 0.0 )
        {
            float see = smoothstep( -9.0, -2.0, far - t ) * smoothstep( 6.0, 30.0, t ), e = loud( float( i ) );
            col += lamp * see * ( exp( -off * off / ( r * r ) ) * 1.3 * min( 1.0, 0.9 / r ) + 0.10 * exp( -off / 3.2 ) )
                   * ( 0.40 + 0.80 * e + 0.30 * audioKick );
        }
    }

    col -= 0.62 * max( col - 0.68, 0.0 ) * step( vPart, 0.5 );
    fragColor = vec4( max( col, 0.0 ), 1.0 );
}
