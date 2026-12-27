#version 330 core
/*****************************************************************************\
 *                              GeyserGate.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  GEYSER GATE: two ships fly low over an ice moon, between fountains that rise from its cracks straight into space.
 *
 *  The moon is small, its air is nothing, and under the ice there is warm water: along the cracks it shoots up for
 *  kilometres, freezes on the way, and hangs against the low sun like curtains of glass dust.  It falls back as snow,
 * or does not fall back at all and becomes the ring that its giant wears.
 *
 *    sceneTime     -> the flight over the ground
 *    time          -> the ice rising in the fountains
 *    audioSpectrum -> the fountains, each a band of its own; the decks (light only)
 *    audioSwell    -> the fountains as a whole, the sky (light only)
 *    audioKick     -> the decks (light only)
 *
 *  Per entry: viewP 0 below the ships, 1 over the leader's shoulder, 2 the ships come towards us; tintP the hue of the
 *  light; kindP the giant or world in the sky.
 *
 *  @author René Weller
 */

out vec4 fragColor; ///< The pixel's colour (output).

uniform float          time;                   ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float          audioKick;              ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float          audioSwell;             ///< Slow loudness envelope, 0..1 (seconds).
uniform float          audioSpectrum[32];      ///< Spectrum bands, 0..1.
uniform float          audioSpectrumSlow[32];  ///< The spectrum over half a second.
uniform sampler2DArray texMeshMaterial; ///< The model's material (base colour, roughness and own light, normals).
uniform sampler2DArray texMeshMaterial2;       ///< The second model's material.
uniform int            texMeshMaterialLayers;  ///< Number of layers in texMeshMaterial.
uniform int            texMeshMaterialLayers2; ///< Number of layers in texMeshMaterial2.

uniform float tintP; ///< Hue of the nebula or the light, radians.
uniform float kindP; ///< The planet: 0 seas, 1 a banded giant, 2 a dry one; below 0 there is none.

in vec2  vUV;     ///< Material texture coordinate.
in vec3  vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
in vec3  vPos;    ///< Position relative to the camera, along the world's axes.
in vec3  vLocal;  ///< Position in the model's own frame.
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

/**  How bright the lit decks stand here: every section of a hull listens to one band of the spectrum.
 *
 * @param q  Position in the model's own frame. (in)
 * @param n  Sections per unit of it. (in)
 *
 * @return
 *   The factor for the lamps: 0.55 in silence, up to 1.7 where the band is loud, and a third more on the kick.
 *
 * Four fifths of the slowed band: a whole field of windows on the fast one goes from dark to full in a frame.
 **/
float organ( vec3 q, float n )
{
    int   band = int( hash13( floor( q * n + 0.37 ) + 3.5 ) * 24.0 );
    float e = clamp( ( 0.8 * audioSpectrumSlow[band] + 0.2 * audioSpectrum[band] ) * 1.6, 0.0, 1.0 );
    return ( 0.55 + 1.15 * e ) * ( 1.0 + 0.35 * audioKick );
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

const float Moon = 2600.0;                        ///< The moon's radius, tens of metres.
const vec3  Sun = vec3( 0.2790, 0.1545, 0.9478 ); ///< Direction to the sun, low ahead.
const float Rows = 230.0;                         ///< From one crack to the next, tens of metres.

/**  How high the ground stands over the moon's round.
 *
 * @param p     Place on the ground. (in)
 * @param many  How many octaves are added up. (in)
 *
 * @return
 *   The height, tens of metres.
 **/
float ground( vec2 p, int many )
{
    // Long ridges on either side of the cracks, old ones across them, hummocks between.
    float bend = 26.0 * ( bump( p * 0.0065 ) - 0.5 ), z = p.y + bend + 0.12 * p.x;
    float row = abs( fract( z / Rows + 0.5 ) - 0.5 ) * Rows;
    float h = 7.0 * exp( -pow( ( row - 15.0 ) / 7.5, 2.0 ) ) - 6.0 * exp( -row * row / 60.0 );
    float old = abs( bump( p * 0.013 + 31.0 ) - 0.5 ) * 2.0;
    h += 5.0 * smoothstep( 0.20, 0.0, old );
    float a = 5.0, f = 0.031;
    for ( int i = 0; i < many; ++i )
    {
        h += a * ( bump( p * f + 7.3 * float( i ) ) - 0.5 );
        a *= 0.46;
        f *= 2.13;
        p = vec2( 0.8 * p.x - 0.6 * p.y, 0.6 * p.x + 0.8 * p.y );
    }
    return h;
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
    const float Top = 13.0; // nothing stands higher
    vec3        c = vec3( o.x, -Moon, o.z );
    float       b = dot( o - c, d ), r = Moon + Top, k = b * b - dot( o - c, o - c ) + r * r;
    if ( k <= 0.0 || ( b > 0.0 && o.y > Top ) )
        return 1e6;
    float t = max( -b - sqrt( k ), 0.0 ), old = t, over = 1.0;
    for ( int i = 0; i < 44; ++i )
    {
        vec3  p = o + d * t;
        float now = length( p - c ) - Moon - ground( p.xz, 2 );
        if ( now < 0.0015 * t )
        {
            t = mix( old, t, clamp( over / max( over - now, 1e-3 ), 0.0, 1.0 ) );
            return t;
        }
        old = t;
        over = now;
        t += max( 0.62 * now, 0.010 * t + 0.2 );
        if ( t > 1100.0 )
            break;
    }
    return 1e6;
}

/**  The light of the ice.
 *
 * @param p     Place on the ground. (in)
 * @param d     The view's direction (unit). (in)
 * @param t     How far away it is. (in)
 * @param tone  Colour of the sunlight. (in)
 * @param px    Width of a pixel in radians. (in)
 *
 * @return
 *   Its light.
 **/
vec3 ice( vec3 p, vec3 d, float t, vec3 tone, float px )
{
    float e = max( 0.35, px * t * 1.2 );
    int   many = px * t < 0.5 ? 6 : px * t < 2.0 ? 4
                                                 : 2;
    float h = ground( p.xz, many );
    vec3  n = normalize(
        vec3( h - ground( p.xz + vec2( e, 0.0 ), many ), e, h - ground( p.xz + vec2( 0.0, e ), many ) ) );
    float bend = 26.0 * ( bump( p.xz * 0.0065 ) - 0.5 ), z = p.z + bend + 0.12 * p.x;
    float row = abs( fract( z / Rows + 0.5 ) - 0.5 ) * Rows, crack = exp( -row * row / 46.0 );
    vec3  snow = mix( vec3( 0.86, 0.90, 0.95 ), vec3( 0.42, 0.62, 0.78 ),
                      smoothstep( 0.35, 0.75, bump( p.xz * 0.021 + 3.0 ) ) );
    snow = mix( snow, vec3( 0.12, 0.36, 0.50 ), 0.85 * crack ); // fresh ice in the cracks is blue
    float sunny = max( dot( n, Sun ), 0.0 );
    vec3  col = snow * ( tone * 1.7 * sunny + vec3( 0.040, 0.055, 0.085 ) * ( 0.5 + 0.5 * n.y ) );
    float glint = pow( max( dot( reflect( d, n ), Sun ), 0.0 ), 22.0 );
    return col + tone * glint * 0.55 + vec3( 0.06, 0.30, 0.42 ) * crack * ( 0.35 + 0.65 * audioSwell );
}

/**  The fountains along the view: columns of ice dust that open upwards, lit from behind.
 *
 * @param o     The camera's place. (in)
 * @param d     The view's direction (unit). (in)
 * @param far_  How far the view goes. (in)
 * @param tone  Colour of the sunlight. (in)
 * @param px    Width of a pixel in radians. (in)
 *
 * @return
 *   Their light (rgb) and how much they hide (a).
 **/
vec4 fountains( vec3 o, vec3 d, float far_, vec3 tone, float px )
{
    vec3  sum = vec3( 0.0 );
    float left = 1.0, fore = pow( max( dot( d, Sun ), 0.0 ), 7.0 ), flat_ = max( length( d.xz ), 1e-3 );
    float first = floor( o.z / Rows ) + 0.0;
    for ( int j = 0; j < 4; ++j )
        for ( int i = 0; i < 6; ++i )
        {
            vec3  key = vec3( float( i ), mod( first + float( j ), 128.0 ), 4.0 );
            float h = hash13( key ), g = hash13( key + 17.0 );
            float x = ( float( i ) - 2.5 + 0.7 * ( h - 0.5 ) ) * 96.0;
            x += 26.0 * sign( x ); // a gate is left open in the middle
            float z = ( first + float( j ) + 1.0 ) * Rows - 0.12 * x;
            z -= 26.0 * ( bump( vec2( x, z ) * 0.0065 ) - 0.5 );
            vec2  c = vec2( x, z ) - o.xz;
            float t = dot( c, d.xz ) / ( flat_ * flat_ ); // where the view passes the column
            if ( t <= 0.0 || t * flat_ > 900.0 )
                continue;
            float side = ( c.x * d.z - c.y * d.x ) / flat_, y = o.y + d.y * t + dot( c, c ) / ( 2.0 * Moon );
            if ( y < 0.0 )
                continue;
            float e = bandAt( fract( 0.381966 * ( float( i ) + 6.0 * key.y ) ) ),
                  tall = ( 62.0 + 60.0 * g ) * ( 0.72 + 0.55 * e );
            float wide = 2.2 + 0.24 * y + 0.0009 * y * y, u = side / wide;
            if ( abs( u ) > 3.2 )
                continue;
            float grain = fbm( vec3( 2.2 * u + 9.0 * g, 0.045 * y - 0.38 * time, 5.0 * h ),
                               px * t * max( 0.045, 2.2 / wide ) );
            float dens = exp( -u * u ) * exp( -y / tall ) * ( 0.30 + 1.25 * smoothstep( 0.25, 0.75, grain ) );
            dens += 0.9 * exp( -4.0 * u * u ) * exp( -y / ( 0.22 * tall ) ); // the jet itself
            dens *= smoothstep( 0.0, 3.0, y + 1.5 ) * smoothstep( -9.0, 9.0, far_ - t ) * smoothstep( 12.0, 70.0, t );
            float a = 1.0 - exp( -0.62 * dens );
            sum += left * a * ( tone * ( 0.42 + 1.35 * fore ) + vec3( 0.03, 0.05, 0.08 ) )
                   * ( 0.55 + 0.75 * e + 0.25 * audioSwell );
            left *= 1.0 - 0.72 * a;
        }
    return vec4( sum, 1.0 - left );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float dist = length( vPos );
    vec3  dir = vPos / max( dist, 1e-4 ), v = -dir, eye = vWorld - vPos;
    float px = clamp( length( fwidth( dir ) ), 1e-4, 0.01 );
    vec3  tone = mix( hsv2rgb( vec3( tintP / 6.2831853, 0.40, 1.0 ) ), vec3( 1.0, 0.95, 0.88 ), 0.45 ), col;
    float far_ = dist;
    if ( vPart < 0.5 )
    {
        far_ = toGround( eye, dir );
        vec3 c = normalize( vec3( -0.44, 0.30, 0.85 ) );
        vec4 g = globe( dir, c, 0.25, Sun, 0.004 * time, kindP, px );
        col = stars( dir, px ) * ( 1.0 - g.a ) + g.rgb * 0.9;
        vec4 r = rings( dir, c, 0.25, normalize( vec3( 0.30, 0.90, 0.30 ) ), Sun, px );
        col = col * ( 1.0 - r.a ) + r.rgb * 0.9;
        col += tone
               * ( 0.55 * exp( -length( dir - Sun ) * 16.0 )
                   + 1.9 * smoothstep( 0.0165, 0.0140, length( dir - Sun ) ) );
        if ( far_ < 1e5 )
        {
            col = ice( eye + dir * far_, dir, far_, tone, px );
            col = mix( col, tone * 0.20, 1.0 - exp( -far_ / 1500.0 ) );
        }
    }
    else
    {
        Skin  k = vPart > 1.5 ? skin( texMeshMaterial2, texMeshMaterialLayers2 )
                              : skin( texMeshMaterial, texMeshMaterialLayers );
        float run = onSheet( vec4( 2688.0, 2560.0, 384.0, 384.0 ) ),
              drive = onSheet( vec4( 2304.0, 2560.0, 384.0, 384.0 ) );
        col = k.base * vec3( 0.045, 0.052, 0.070 ) * ( 0.35 + 1.4 * k.shade );
        col += lit( k, v, Sun, tone * 3.0 );
        col += lit( k, v, vec3( 0.0, -1.0, 0.0 ), mix( tone, vec3( 0.7, 0.85, 1.0 ), 0.5 ) * 0.55 ); // off the ice
        col += lit( k, v, normalize( vec3( -0.50, 0.55, -0.67 ) ), vec3( 0.45, 0.58, 0.80 ) * 1.0 );
        col += k.lamps * organ( vLocal, 14.0 ) * ( 2.2 + 0.4 * audioSwell + run * 0.8 + drive * 1.0 );
    }
    vec4 f = fountains( eye, dir, far_, tone, px );
    col = col * ( 1.0 - f.a ) + f.rgb;
    fragColor = vec4( max( col, 0.0 ), 1.0 );
}
