#version 330 core
/*****************************************************************************\
 *                              CraterTown.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CRATER TOWN: a town on an airless moon, its gardens under glass.
 *
 *  Eleven domes in a crater, joined by tubes with lit windows; under the glass one sees trees, houses and lamps.  Three
 * pads with floodlights, a tower, greenhouses in a row, fields of cells, rovers on their roads.  Over the rim stands
 * the world the moon goes round, with its rings.  A shuttle comes down on one of the pads.
 *
 *  What lies under the glass is drawn where the ray would meet the domes' floor, so it moves behind the panes as it
 * should.
 *
 *    sceneTime     -> the camera's round, the shuttle's way down, the world's turning
 *    sceneProgress -> how near it goes
 *    audioSpectrum -> every dome's lamps follow one band (light only)
 *    audioSwell    -> the gardens' light (light only)
 *    audioKick     -> the lamps of the pads and the roads, the gardens, the day a little (light only)
 *
 *  Per entry: viewP 0 from above, 1 low between the domes, 2 from the crater's rim; tintP the hue of the sky, kindP the
 *  world, warmP 1 for red ground, 0 for grey.  Models: Tools/shipyard/places.py, crater_town, and a shuttle.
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
uniform float kindP; ///< The world outside: 0 with seas, 1 a banded giant, 2 a dry one.
uniform float warmP; ///< 1 for red ground, 0 for grey.

in vec2  vUV;     ///< Material texture coordinate.
in vec3  vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
in vec3  vPos;    ///< Position relative to the camera, along the world's axes.
in vec3  vLocal;  ///< Position in the model's own frame.
in float vPart;   ///< 0 the sky, 1 the first model, 2 the second.
in vec3  vEye;    ///< The camera's place in the world.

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

/**  A bright nebula: folded clouds in two colours with dark lanes, thinning out to the starry sky.
 *
 * @param d     View direction (unit). (in)
 * @param warm  Colour of the dense parts. (in)
 * @param cold  Colour of the thin parts. (in)
 * @param px    Width of a pixel in radians. (in)
 *
 * @return
 *   The light of the sky in this direction.
 **/
vec3 nebula( vec3 d, vec3 warm, vec3 cold, float px )
{
    vec3  drift = vec3( 0.0035 * time, 0.0, -0.0025 * time );
    vec3  q = d * 1.7 + drift;
    vec3  w = vec3( fbm( q, px * 1.7 ), fbm( q + 5.2, px * 1.7 ), fbm( q + 9.7, px * 1.7 ) ) - 0.5;
    float n = fbm( d * 2.3 + 1.9 * w + drift, px * 3.0 );
    float lane = fbm( d * 3.6 - 1.4 * w + 17.0, px * 5.0 );
    float dens = smoothstep( 0.34, 0.78, n );
    vec3  col = mix( cold, warm, smoothstep( 0.42, 0.74, n ) ) * dens * ( 0.35 + 0.95 * n );
    col *= mix( 0.16, 1.0, smoothstep( 0.34, 0.60, lane ) );
    col += warm * pow( smoothstep( 0.56, 0.86, n ), 2.0 ) * 0.7;
    return col + stars( d, px ) * ( 1.0 - 0.75 * dens );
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

const vec3 Sun = vec3( 0.700, 0.360, -0.617 ); ///< Direction to the sun (unit).

/**  The ground's colour.
 *
 * @param m     The place, metres. (in)
 * @param foot  Width of a pixel there, metres. (in)
 *
 * @return
 *   The colour.
 **/
vec3 regolith( vec2 m, float foot )
{
    float n1 = fbm( vec3( m * 0.006, 2.0 ), foot * 0.006 ), n2 = fbm( vec3( m * 0.09, 5.0 ), foot * 0.09 );
    vec3  grey = mix( vec3( 0.24, 0.235, 0.23 ), vec3( 0.40, 0.385, 0.36 ), n1 ),
          red = mix( vec3( 0.36, 0.17, 0.10 ), vec3( 0.56, 0.33, 0.20 ), n1 );
    return mix( grey, red, warmP ) * ( 0.60 + 0.8 * n2 );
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
    vec3 warm = hsv2rgb( vec3( tintP / 6.2831853, 0.62, 1.0 ) ),
         cold = hsv2rgb( vec3( tintP / 6.2831853 + 0.42, 0.55, 0.55 ) );
    vec3 c = normalize( vec3( -0.52, 0.27, 0.84 ) ), axis = normalize( vec3( 0.42, 0.86, 0.28 ) );
    vec3 col = nebula( d, warm, cold, px ) * 0.80;
    vec4 g = globe( d, c, 0.250, Sun, 0.008 * time, kindP, px ), r = rings( d, c, 0.250, axis, Sun, px );
    col = col * ( 1.0 - g.a ) + g.rgb * 1.35;
    col = col * ( 1.0 - r.a ) + r.rgb * 1.5;
    col *= 0.80 + 0.30 * audioSwell + 0.14 * audioKick;
    // Beyond the crater the plain goes on to a near horizon.
    float down = -d.y - 0.020;
    if ( down > 0.0 )
    {
        float t = min( ( vEye.y + 1.0 ) / max( -d.y, 1e-3 ), 2600.0 );
        vec2  m = ( vEye.xz + d.xz * t ) * 4.0;
        float f = px * t * 4.0 / max( -d.y, 0.02 );
        vec2  e = vec2( 14.0, 0.0 );
        float h0 = fbm( vec3( m * 0.012, 8.0 ), f * 0.012 ), hx = fbm( vec3( ( m + e.xy ) * 0.012, 8.0 ), f * 0.012 ),
              hz = fbm( vec3( ( m + e.yx ) * 0.012, 8.0 ), f * 0.012 );
        vec3  n = normalize( vec3( ( h0 - hx ) * 3.4, 1.0, ( h0 - hz ) * 3.4 ) );
        vec3  land = regolith( m, f ) * ( vec3( 3.6, 3.45, 3.15 ) * max( dot( n, Sun ), 0.0 ) + 0.05 );
        col = mix( col, land, smoothstep( 0.0, 1.5 * px, down ) );
    }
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
        Skin  k = vPart > 1.5 ? skin( texMeshMaterial2, texMeshMaterialLayers2 )
                              : skin( texMeshMaterial, texMeshMaterialLayers );
        vec3  warm = hsv2rgb( vec3( tintP / 6.2831853, 0.62, 1.0 ) ),
              cold = hsv2rgb( vec3( tintP / 6.2831853 + 0.42, 0.55, 0.55 ) );
        float soil = onSheet( vec4( 2304.0, 2944.0, 768.0, 128.0 ) ),
              pane = vPart < 1.5 ? onSheet( vec4( 2304.0, 2560.0, 384.0, 384.0 ) ) : 0.0,
              run = onSheet( vec4( 2688.0, 2560.0, 384.0, 384.0 ) );
        vec3  P = vec3( vEye + vPos ) * 4.0, fill = warm * 0.10 + cold * 0.18 + vec3( 0.07, 0.07, 0.08 );
        float lamp = 0.80 + 0.30 * audioSwell + 0.45 * audioKick;
        if ( pane > 0.5 )
        {
            // Which dome: the nearest of the eleven; or the greenhouses in their row.
            vec3  domes[11] = vec3[11]( vec3( 0.0, 0.0, 105.0 ), vec3( 215.0, 60.0, 66.0 ), vec3( -170.0, 150.0, 72.0 ),
                                        vec3( -120.0, -190.0, 58.0 ), vec3( 130.0, -200.0, 48.0 ),
                                        vec3( 40.0, 235.0, 44.0 ), vec3( -270.0, -60.0, 40.0 ),
                                        vec3( 300.0, -110.0, 36.0 ), vec3( 190.0, 210.0, 34.0 ),
                                        vec3( -285.0, 60.0, 30.0 ), vec3( -20.0, -300.0, 34.0 ) );
            float best = 1e6;
            int   which = 0;
            for ( int i = 0; i < 11; ++i )
            {
                float q = length( P.xz - domes[i].xy ) / domes[i].z;
                if ( q < best )
                {
                    best = q;
                    which = i;
                }
            }
            bool  row = best > 1.05; // a greenhouse
            int   band = row ? 9 : 1 + 2 * which;
            float e = clamp( 1.5 * ( 0.8 * audioSpectrumSlow[band] + 0.2 * audioSpectrum[band] ), 0.0, 1.0 ),
                  light = ( 0.64 + 0.35 * audioSwell + 0.30 * audioKick ) * ( 0.70 + 0.80 * e );
            vec3  sum = vec3( 0.0 );
            float veil = 0.0;
            for ( int i = 0; i < 4; ++i ) // tree tops, roofs, lamps, the floor: four storeys of it
            {
                float y = ( row ? 1.6 : 13.0 ) - ( row ? 0.4 : 4.0 ) * float( i ),
                      t = ( y - P.y ) / min( dir.y, -0.03 );
                vec2  m = P.xz + dir.xz * max( t, 0.0 );
                float in_ = row ? 1.0 : 1.0 - smoothstep( 0.90, 0.97, length( m - domes[which].xy ) / domes[which].z ),
                      foot = px * dist * 4.0;
                float n = fbm( vec3( m * 0.13, float( i ) * 3.0 + float( which ) ), foot * 0.13 ),
                      here = smoothstep( 0.56 - 0.07 * float( i ), 0.62 - 0.07 * float( i ), n ) * in_;
                vec3  green = mix( vec3( 0.10, 0.24, 0.06 ), vec3( 0.34, 0.46, 0.14 ), n ),
                      c = green * ( 0.55 + 0.25 * float( 3 - i ) );
                if ( !row && i == 2 ) // roofs between the trees
                    c = mix( c, vec3( 0.55, 0.24, 0.14 ), step( 0.60, hash13( vec3( floor( m / 11.0 ), 4.0 ) ) ) );
                if ( i == 3 )
                {
                    here = in_;
                    c = mix( vec3( 0.32, 0.29, 0.22 ), green, smoothstep( 0.40, 0.55, n ) );
                }
                vec2  g = m / 15.0, o = fract( g ) - 0.5;
                float glow = exp( -dot( o, o ) * 46.0 ) * step( 0.45, hash13( vec3( floor( g ), 7.0 + float( i ) ) ) )
                             * step( 1.0, float( i ) ) * in_;
                sum += ( 1.0 - veil ) * ( here * c * light * 1.5 + vec3( 1.0, 0.72, 0.36 ) * glow * light * 1.1 );
                veil += ( 1.0 - veil ) * here;
            }
            sum += ( 1.0 - veil ) * backdrop( dir, px ) * 0.80; // what stands behind the dome
            vec3  back = reflect( dir, k.n );
            float face = max( dot( k.n, v ), 0.0 ), mirror = 0.05 + 0.80 * pow( 1.0 - face, 4.0 );
            if ( row ) // beds under a vault: brighter along its ridge
                sum *= ( 0.30 + 0.55 * pow( max( k.n.y, 0.0 ), 2.0 ) )
                       * ( 0.70 + 0.45 * smoothstep( -0.2, 0.5, sin( P.z * 0.75 ) ) );
            sum += vec3( 1.0, 0.78, 0.46 ) * light * 0.13
                   * ( row ? 1.0 : exp( -max( P.y - 11.0, 0.0 ) / 46.0 ) ); // the air under the glass is lit too
            col = sum * ( 1.0 - mirror ) + mix( cold, warm, 0.4 ) * 0.20 * mirror
                  + vec3( 1.0, 0.95, 0.85 )
                        * ( 1.4 * smoothstep( 0.9970, 0.9990, dot( back, Sun ) )
                            + 0.10 * pow( max( dot( back, Sun ), 0.0 ), 24.0 ) );
        }
        else
        {
            vec3 day = vec3( 3.5, 3.35, 3.05 ) * ( 0.88 + 0.14 * audioSwell + 0.16 * audioKick );
            if ( soil > 0.5 && vPart < 1.5 && k.metal < 0.9 )
            {
                float foot = px * dist * 4.0;
                k.base = regolith( P.xz, foot );
                vec2  e = vec2( 2.5, 0.0 );
                float h0 = fbm( vec3( P.xz * 0.08, 3.0 ), foot * 0.08 ),
                      hx = fbm( vec3( ( P.xz + e.xy ) * 0.08, 3.0 ), foot * 0.08 ),
                      hz = fbm( vec3( ( P.xz + e.yx ) * 0.08, 3.0 ), foot * 0.08 );
                k.n = normalize( normalize( vNormal ) + vec3( ( h0 - hx ) * 1.5, 0.0, ( h0 - hz ) * 1.5 ) );
                k.rough = 1.0;
                k.metal = 0.0;
                day *= 0.80;
                // Roads: a ring round the great dome, spokes to the pads.
                float ring = abs( length( P.xz ) - 138.0 ),
                      spoke = min( abs( dot( P.xz, normalize( vec2( 170.0, -330.0 ) ) ) ),
                                   min( abs( dot( P.xz, normalize( vec2( 230.0, -330.0 ) ) ) ),
                                        abs( dot( P.xz, normalize( vec2( 320.0, 200.0 ) ) ) ) ) );
                float road = 1.0 - smoothstep( 4.5, 6.0 + foot, min( ring, max( spoke, 138.0 - length( P.xz ) ) ) );
                k.base = mix( k.base, k.base * 0.45 + 0.02, road * step( length( P.xz ), 385.0 ) );
                // The town's light on the ground round the domes.
                float glow = exp( -max( length( P.xz ) - 100.0, 0.0 ) / 130.0 );
                col = k.base * vec3( 1.0, 0.74, 0.42 ) * glow * 0.42 * lamp;
            }
            else
                col = vec3( 0.0 );
            col += k.base * fill * ( 0.40 + 1.5 * k.shade ) + lit( k, v, Sun, day );
            int   band = 1 + int( hash13( floor( vLocal * ( vPart > 1.5 ? 3.0 : 0.012 ) + 0.37 ) + 3.5 ) * 20.0 );
            float e = clamp( 1.5 * ( 0.8 * audioSpectrumSlow[band] + 0.2 * audioSpectrum[band] ), 0.0, 1.0 );
            col += k.lamps * ( ( 1.0 - run ) * ( 1.0 + 1.0 * e ) + run * 1.9 * lamp );
        }
    }

    col -= 0.62 * max( col - 0.68, 0.0 ) * step( vPart, 0.5 );
    fragColor = vec4( max( col, 0.0 ), 1.0 );
}
