#version 330 core
/*****************************************************************************\
 *                            CrawlerCaravan.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CRAWLER CARAVAN: towns on tracks, crossing a desert at daybreak.
 *
 *  Five crawlers in a line, each a hundred and seventy metres long on eight tracks, with lit decks, cranes, a garden
 * under glass, floodlights before them and a trail of dust behind.  Two moons and the last stars stand over the dunes.
 *
 *  The desert is marched as a height field; the dust is thick in the wake of every crawler and thins out upwards.
 *
 *    sceneTime     -> the caravan's way (a steady walk), the dust
 *    sceneProgress -> the camera's way along it
 *    audioSpectrum -> the lit decks: every storey follows one band (light only)
 *    audioSwell    -> the daybreak (light only)
 *    audioKick     -> the floodlights (light only)
 *
 *  Per entry: viewP 0 before the first of them, near the ground, 1 on the deck of the second, 2 from the side and
 * above; tintP the hue of the morning.  Model: Tools/shipyard/places.py, crawler, as often as the entry's instances.
 *
 *  @author René Weller
 */

out vec4 fragColor; ///< The pixel's colour (output).

uniform float          time;                  ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float          sceneTime;             ///< Seconds since this activation (starts at 0).
uniform float          audioKick;             ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float          audioSwell;            ///< Slow loudness envelope, 0..1 (seconds).
uniform float          audioSpectrum[32];     ///< Spectrum bands, 0..1.
uniform float          audioSpectrumSlow[32]; ///< The spectrum over half a second.
uniform sampler2DArray texMeshMaterial;       ///< The model's material (base colour, roughness and own light, normals).
uniform int            texMeshMaterialLayers; ///< Number of layers in texMeshMaterial.

uniform float tintP; ///< Hue of the nebula or the light, radians.

in vec2  vUV;     ///< Material texture coordinate.
in vec3  vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
in vec3  vPos;    ///< Position relative to the camera, along the world's axes.
in vec3  vLocal;  ///< Position in the model's own frame.
in float vPart;   ///< 0 the sky, 1 the first model, 2 the second.
in vec3  vEye;    ///< The camera's place in the world.
in float vKey;    ///< Which crawler this is.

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

/**  The dunes' height; low where the caravan goes.
 *
 * @param m     The place, units of two metres. (in)
 * @param foot  Width of a pixel there. (in)
 *
 * @return
 *   The height, never above the track's plane near it.
 **/
float dunes( vec2 m, float foot )
{
    float w = 2.4 * sin( 0.011 * m.y + 1.0 ) + 1.6 * sin( 0.017 * m.x + 0.006 * m.y );
    float a = 0.021 * m.x + 0.008 * m.y + 0.8 * w * 0.35, b = 0.047 * m.x - 0.017 * m.y + 0.6 * sin( 0.013 * m.y );
    float ridge = 1.0 - abs( sin( a ) ), small = 1.0 - abs( sin( b ) );
    float side = smoothstep( 46.0, 210.0, abs( m.x ) );
    float grain = ( valueNoise3( vec3( m * 0.16, 1.0 ) ) - 0.5 ) * ( 1.0 - smoothstep( 1.0, 5.0, foot ) );
    return side * ( 34.0 * ridge * ridge + 9.0 * small * small ) + 0.35 * grain - 0.4;
}

const vec3 Sun = vec3( 0.560, 0.115, 0.820 ); ///< Direction to the sun (unit), just up.

/**  The morning's two colours.
 *
 * @param gold  Near the sun. (out)
 * @param rose  Along the horizon. (out)
 * @param blue  Overhead. (out)
 **/
void morning( out vec3 gold, out vec3 rose, out vec3 blue )
{
    float swell = 0.78 + 0.34 * audioSwell + 0.12 * audioKick;
    gold = hsv2rgb( vec3( 0.085 + 0.04 * sin( tintP ), 0.58, 1.0 ) ) * swell;
    rose = hsv2rgb( vec3( 0.985 + 0.06 * sin( tintP + 1.0 ), 0.50, 0.80 ) ) * swell;
    blue = hsv2rgb( vec3( 0.62 + 0.10 * sin( tintP + 2.0 ), 0.62, 0.42 ) ) * swell;
}

/**  The sky alone.
 *
 * @param d   View direction (unit). (in)
 * @param px  Width of a pixel in radians. (in)
 *
 * @return
 *   Its light.
 **/
vec3 heaven( vec3 d, float px )
{
    vec3 gold, rose, blue;
    morning( gold, rose, blue );
    float y = max( d.y, 0.0 ), a = max( dot( d, Sun ), 0.0 ),
          to = 0.5 + 0.5 * dot( normalize( d.xz ), normalize( Sun.xz ) );
    vec3  col = blue * mix( 1.0, 0.35, smoothstep( 0.0, 0.8, y ) ) + rose * 0.80 * exp( -y * 6.0 )
                + gold * 0.75 * exp( -y * 13.0 ) * to * to;
    col += stars( d, px ) * smoothstep( 0.18, 0.60, y ) * 0.7;
    vec4 g = globe( d, normalize( vec3( -0.62, 0.42, 0.66 ) ), 0.115, normalize( vec3( 0.75, 0.05, 0.55 ) ),
                    0.01 * time, 2.0, px );
    col = col * ( 1.0 - 0.75 * g.a ) + g.rgb * 0.75;
    g = globe( d, normalize( vec3( -0.30, 0.52, 0.80 ) ), 0.040, normalize( vec3( 0.75, 0.05, 0.55 ) ), 0.02 * time,
               2.0, px );
    col = col * ( 1.0 - 0.75 * g.a ) + g.rgb * 0.75;
    float veil = fbm( vec3( d.xz / ( y + 0.16 ) * vec2( 0.5, 1.6 ) + 0.004 * time, 3.0 ), px * 5.0 );
    col += ( gold * 0.5 + rose * 0.4 ) * smoothstep( 0.48, 0.80, veil ) * exp( -y * 3.4 ) * ( 0.3 + 0.9 * to );
    return col + gold * ( 5.0 * smoothstep( 0.99982, 0.99990, a ) + 0.9 * pow( a, 300.0 ) + 0.45 * pow( a, 18.0 ) );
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
    vec3 sky = heaven( normalize( vec3( d.x, max( d.y, 0.002 ), d.z ) ), px );
    if ( d.y > 0.20 )
        return sky;
    // The dunes: down to the plane first, then along the ray until it is under the sand.
    float gone = 3.2 * sceneTime, t = d.y < 0.0 ? max( ( vEye.y - 44.0 ) / -d.y, 1.0 ) : 1.0, last = t, over = 0.0;
    bool  hit = false;
    for ( int i = 0; i < 72; ++i )
    {
        vec3  q = vEye + d * t;
        float gap = q.y - dunes( q.xz + vec2( 0.0, gone ), px * t );
        if ( gap < 0.004 * t * 0.25 )
        {
            hit = true;
            break;
        }
        last = t;
        t += max( gap * 0.62, 0.0035 * t );
        if ( t > 2600.0 || q.y > 48.0 && d.y > 0.0 )
            break;
    }
    if ( !hit && d.y > -0.0004 )
        return sky;
    if ( !hit ) // so flat a ray that the steps ran out: the plain itself
        t = min( ( vEye.y + 0.3 ) / -d.y, 4000.0 );
    for ( int i = 0; hit && i < 6; ++i ) // closer in
    {
        float m = 0.5 * ( last + t );
        vec3  q = vEye + d * m;
        if ( q.y - dunes( q.xz + vec2( 0.0, gone ), px * m ) < 0.0 )
            t = m;
        else
            last = m;
    }
    vec3 gold, rose, blue, q = vEye + d * t;
    morning( gold, rose, blue );
    vec2  m = q.xz + vec2( 0.0, gone );
    float f = px * t, e = max( 0.5, 1.5 * f );
    vec3  n = normalize( vec3( dunes( m - vec2( e, 0.0 ), f ) - dunes( m + vec2( e, 0.0 ), f ), 2.0 * e,
                               dunes( m - vec2( 0.0, e ), f ) - dunes( m + vec2( 0.0, e ), f ) ) );
    float rip = sin( 1.9 * m.y + 2.2 * sin( 0.31 * m.x ) + 1.3 * m.x ) * ( 1.0 - smoothstep( 0.4, 1.4, f ) );
    n = normalize( n + 0.05 * rip * vec3( 0.55, 0.0, 0.83 ) );
    vec3 sand = mix( vec3( 0.42, 0.25, 0.15 ), vec3( 0.60, 0.40, 0.25 ), valueNoise3( vec3( m * 0.03, 2.0 ) ) );
    // The tracks of those who have gone before.
    float lane = min( abs( abs( m.x ) - 12.5 ), 20.0 );
    float tread = ( 1.0 - smoothstep( 2.4, 3.2 + f, lane ) )
                  * ( 0.75 + 0.25 * sin( 2.6 * m.y ) * ( 1.0 - smoothstep( 0.4, 1.2, f ) ) );
    sand *= 1.0 - 0.42 * tread;
    vec3 col = sand * ( gold * 3.0 * max( dot( n, Sun ), 0.0 ) + ( blue * 1.3 + rose * 0.35 ) * ( 0.55 + 0.45 * n.y ) );
    float haze = 1.0 - exp( -t / 900.0 );
    return mix( col, sky, haze );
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
        Skin k = skin( texMeshMaterial, texMeshMaterialLayers );
        vec3 gold, rose, blue;
        morning( gold, rose, blue );
        float pane = onSheet( vec4( 2304.0, 2560.0, 384.0, 384.0 ) ),
              run = onSheet( vec4( 2688.0, 2560.0, 384.0, 384.0 ) );
        col = k.base * ( blue * 1.6 + rose * 0.55 + 0.05 ) * ( 0.45 + 1.4 * k.shade ) + lit( k, v, Sun, gold * 3.6 );
        col += k.base * rose * 0.30 * max( -k.n.y, 0.0 ); // sand throws light from below
        int   band = 1 + int( clamp( ( vLocal.y - 14.0 ) / 3.2, 0.0, 14.0 ) )
                     + int( hash13( vec3( vKey, 3.0, 5.0 ) ) * 6.0 );
        float e = clamp( 1.5 * ( 0.8 * audioSpectrumSlow[band] + 0.2 * audioSpectrum[band] ), 0.0, 1.0 );
        if ( pane > 0.5 )
        {
            float n = fbm( vLocal * 0.42, px * dist * 0.8 ); // the garden under its glass
            float face = max( dot( k.n, v ), 0.0 ), mirror = 0.06 + 0.8 * pow( 1.0 - face, 4.0 );
            col = mix( vec3( 0.10, 0.22, 0.05 ), vec3( 0.42, 0.46, 0.15 ), n ) * ( 0.7 + 0.9 * e )
                  + vec3( 1.0, 0.75, 0.4 ) * pow( smoothstep( 0.55, 0.85, n ), 2.0 ) * 0.5;
            col = mix( col, heaven( normalize( vec3( reflect( dir, k.n ) ) + vec3( 0.0, 0.2, 0.0 ) ), 0.02 ), mirror );
        }
        else
            col += k.lamps * ( ( 1.0 - run ) * ( 0.75 + 1.3 * e ) + run * ( 1.5 + 0.7 * audioKick ) );
    }
    // Dust: a wake behind every crawler, blown to one side, gold where the sun stands behind it.
    vec3 gold, rose, blue;
    morning( gold, rose, blue );
    float far = min( vPart < 0.5 ? ( dir.y < 0.0 ? vEye.y / max( -dir.y, 1e-3 ) : 600.0 ) : dist, 600.0 ), veil = 0.0,
          step_ = far / 14.0;
    for ( int i = 0; i < 14; ++i )
    {
        vec3  q = vEye + dir * step_ * ( float( i ) + 0.5 );
        float back = fract( ( -q.z + 40.0 ) / 135.0 ); // from one crawler's tracks to the next one's bow
        float ahead = smoothstep( 40.0, -30.0, q.z );
        float high = 5.0 + 13.0 * back, wide = 26.0 + 22.0 * back, x = ( q.x + 14.0 * back ) / wide;
        float puff = fbm( vec3( q.x * 0.045, q.y * 0.07 - 0.05 * time, ( q.z + 3.2 * sceneTime ) * 0.035 ),
                          step_ * 0.030 );
        veil += ahead * exp( -max( q.y, 0.0 ) / high ) * exp( -x * x )
                * ( 0.35 + 0.65 * smoothstep( 0.0, 0.10, back ) * ( 1.0 - smoothstep( 0.85, 1.0, back ) ) )
                * smoothstep( 0.30, 0.75, puff ) * step_;
    }
    veil = 1.0 - exp( -veil * 0.024 );
    float to = max( dot( dir, Sun ), 0.0 );
    col = mix( col, gold * ( 0.36 + 0.75 * pow( to, 4.0 ) ) + rose * 0.22 + blue * 0.25, veil );
    col = mix( col, rose * 0.45 + gold * 0.25 + blue * 0.4, vPart < 0.5 ? 0.0 : 1.0 - exp( -dist / 1300.0 ) );
    col -= 0.55 * max( col - 0.75, 0.0 );
    fragColor = vec4( max( col, 0.0 ), 1.0 );
}
