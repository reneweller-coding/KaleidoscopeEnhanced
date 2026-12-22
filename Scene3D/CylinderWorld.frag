#version 330 core
/*****************************************************************************\
 *                             CylinderWorld.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CYLINDER WORLD: a country on the inside of a cylinder, three kilometres across.
 *
 *  Three strips of land with a river each, fields, woods, villages, a town with towers, and between the strips three
 * strips of window through which the stars go round.  The country climbs on both sides and closes overhead; clouds hang
 * round the thread of light in the middle, and airships cross.
 *
 *  Fields, water, roads and woods are painted here by the place on the ground; the same formula for the river has set
 * the houses and the bridges in the model.
 *
 *    sceneProgress -> the way along the country (steady; a residual drift goes on under the crossfade)
 *    sceneTime     -> the turning of the sky in the windows, the clouds
 *    audioSpectrum -> the lit windows of the houses, village by village a band (light only)
 *    audioSwell    -> the thread of light (light only)
 *    audioKick     -> lamps and the thread (light only)
 *
 *  Per entry: viewP 0 over the land, 1 near the thread of light, 2 low along the river; dayP 1 by day, 0 by night;
 * tintP the hue of the sky outside, kindP the world it goes round.  Model: Tools/shipyard/places.py, cylinder.
 *
 *  @author René Weller
 */

out vec4 fragColor; ///< The pixel's colour (output).

uniform float          time;                  ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float          audioKick;             ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float          audioSwell;            ///< Slow loudness envelope, 0..1 (seconds).
uniform float          audioSpectrum[32];     ///< Spectrum bands, 0..1.
uniform float          audioSpectrumSlow[32]; ///< The spectrum over half a second.
uniform sampler2DArray texMeshMaterial;       ///< The model's material (base colour, roughness and own light, normals).
uniform int            texMeshMaterialLayers; ///< Number of layers in texMeshMaterial.

uniform float tintP; ///< Hue of the nebula or the light, radians.
uniform float kindP; ///< The world outside: 0 with seas, 1 a banded giant, 2 a dry one.
uniform float dayP;  ///< 1 by day, 0 by night.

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

/**  How far a strip's river runs from the strip's middle (river() in Tools/shipyard/places.py).
 *
 * @param z  Metres along the cylinder. (in)
 * @param k  Which strip, 0..2. (in)
 *
 * @return
 *   The angle, radians.
 **/
float river( float z, float k )
{
    return 0.17 * sin( z / 900.0 + 1.7 * k ) + 0.07 * sin( z / 370.0 + 2.9 * k );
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
    float a = 0.045 * time, c = cos( a ), s = sin( a ); // the cylinder turns: from inside the sky does
    vec3  e = vec3( c * d.x - s * d.y, s * d.x + c * d.y, d.z ), sun = normalize( vec3( -0.5, 0.3, -0.8 ) );
    vec4  g = globe( e, normalize( vec3( 0.93, 0.22, 0.30 ) ), 0.440, sun, 0.006 * time, kindP, px );
    return ( nebula( e, warm, cold, px ) * 1.15 * ( 1.0 - g.a ) + g.rgb * 1.3 ) * ( 0.80 + 0.30 * audioSwell );
}

/**  The clouds round the thread of light.
 *
 * @param d     The ray's direction (unit). (in)
 * @param dist  How far it goes. (in)
 * @param px    Width of a pixel in radians. (in)
 *
 * @return
 *   How bright they are (r) and how much they hide (g).
 **/
vec2 clouds( vec3 d, float dist, float px )
{
    float far = min( dist, 620.0 ), hide = 0.0, light = 0.0;
    float t = 6.0;
    for ( int i = 0; i < 16; ++i )
    {
        if ( t > far || hide > 0.97 )
            break;
        float go = 5.0 + 0.16 * t;
        vec3  q = vEye + d * ( t + 0.5 * go );
        float r = length( q.xy ), band = exp( -pow( ( r - 84.0 ) / 20.0, 2.0 ) );
        if ( band > 0.02 )
        {
            float n = fbm( q * vec3( 0.028, 0.028, 0.020 ) + vec3( 0.0, 0.0, 0.010 * time ),
                           max( px * t, 0.4 * go ) * 0.028 );
            float dens = smoothstep( 0.56, 0.82, n ) * band * smoothstep( 4.0, 24.0, t );
            float a = 1.0 - exp( -dens * go * 0.075 );
            light += ( 1.0 - hide ) * a * ( 0.92 + 0.30 * clamp( ( 84.0 - r ) / 24.0, -1.0, 1.0 ) );
            hide += ( 1.0 - hide ) * a;
        }
        t += go;
    }
    return vec2( light, hide );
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
        vec3  P = vec3( -vLocal.x, vLocal.yz ) * 9600.0; // metres; the file is mirrored in x
        float r = length( P.xy ), soil = onSheet( vec4( 2304.0, 2944.0, 768.0, 128.0 ) ),
              pane = onSheet( vec4( 2304.0, 2560.0, 384.0, 384.0 ) ),
              tree = onSheet( vec4( 2304.0, 0.0, 768.0, 768.0 ) ),
              run = onSheet( vec4( 2688.0, 2560.0, 384.0, 384.0 ) );
        vec3  in_ = vec3( vLocal.x, -vLocal.y, 0.0 ) * vec3( -1.0, 1.0, 1.0 ) / max( length( vLocal.xy ), 1e-4 );
        float day = dayP, thread = 0.80 + 0.26 * audioSwell + 0.27 * audioKick;
        vec3  noon = mix( vec3( 0.50, 0.62, 0.98 ), vec3( 1.85, 1.74, 1.49 ), day ) * thread;
        if ( pane > 0.5 )
            col = backdrop( dir, px ) * mix( 1.0, 0.8, day ) + vec3( 0.09, 0.13, 0.19 ) * day * thread;
        else
        {
            vec3 base = k.base * 2.1;
            vec3 side = normalize( in_ + 0.75 * vec3( -in_.y, in_.x, 0.0 ) + vec3( 0.0, 0.0, 0.35 ) );
            if ( soil > 0.5 )
            {
                // Which strip, how far from its middle; then what grows there.
                float a = atan( P.y, P.x ), third = 2.0943951, strip = floor( ( a + 1.5707963 ) / third + 0.5 );
                float u = a + 1.5707963 - strip * third, id = mod( strip + 3.0, 3.0 ); // 0 below, 1 at thirty degrees,
                                                                                       // 2 at a hundred and fifty
                float d = abs( u - river( P.z, id ) ) * 1600.0, foot = px * dist * 10.0;
                vec2  m = vec2( u * 1600.0, P.z );
                float n1 = fbm( vec3( m * 0.0042, id * 7.0 ), foot * 0.0042 ),
                      n2 = fbm( vec3( m * 0.031, id * 7.0 + 3.0 ), foot * 0.031 );
                vec3  grass = mix( vec3( 0.105, 0.235, 0.045 ), vec3( 0.245, 0.355, 0.085 ), n2 ),
                      heath = mix( vec3( 0.20, 0.20, 0.085 ), vec3( 0.36, 0.30, 0.19 ), n2 );
                base = mix( grass, heath, smoothstep( 0.50, 0.68, n1 + 0.22 * abs( u ) / 0.733 ) );
                // Fields: plots of uneven size in the flat land, each with its crop, hedges between them.
                vec2  g = vec2( m.x / 96.0 + 0.6 * sin( floor( m.y / 170.0 ) * 2.4 ), m.y / 170.0 ), cell = floor( g ),
                      f = abs( fract( g ) - 0.5 );
                vec3  h = vec3( hash13( vec3( cell, id + 1.0 ) ), hash13( vec3( cell, id + 5.0 ) ),
                                hash13( vec3( cell, id + 9.0 ) ) );
                vec3  crop = h.x < 0.3 ? vec3( 0.55, 0.45, 0.15 ) : h.x < 0.55 ? vec3( 0.28, 0.40, 0.10 )
                                                                : h.x < 0.75   ? vec3( 0.37, 0.25, 0.15 )
                                                                : h.x < 0.9    ? vec3( 0.45, 0.50, 0.20 )
                                                                               : vec3( 0.50, 0.32, 0.46 );
                float rows = 0.88
                             + 0.12 * sin( m.x * ( h.y > 0.5 ? 0.9 : 0.0 ) + m.y * ( h.y > 0.5 ? 0.0 : 0.9 ) )
                                   * ( 1.0 - smoothstep( 1.0, 3.0, foot ) );
                float flat_ = ( 1.0 - smoothstep( 0.42, 0.56, abs( u ) / 0.733 + 0.5 * ( n1 - 0.5 ) ) )
                              * step( h.z, 0.74 );
                vec2  edge = 0.5 - f, w = vec2( 3.0 / 96.0, 3.0 / 170.0 ) + foot / vec2( 96.0, 170.0 );
                float hedge = 1.0 - smoothstep( 0.0, 1.0, min( edge.x / w.x, edge.y / w.y ) );
                base = mix( base,
                            mix( crop * rows * ( 0.8 + 0.5 * n2 ), vec3( 0.09, 0.16, 0.05 ),
                                 hedge * min( 1.0, 4.0 / ( 1.0 + foot ) ) ),
                            flat_ );
                float road = 1.0 - smoothstep( 3.5, 5.0 + foot, abs( d - 62.0 ) );
                base = mix( base, vec3( 0.50, 0.46, 0.38 ), road * min( 1.0, 9.0 / ( 4.0 + foot ) ) );
                base = mix( base, vec3( 0.55, 0.48, 0.33 ), 1.0 - smoothstep( 44.0, 52.0 + foot, d ) );
                float wet = 1.0 - smoothstep( 36.0, 41.0 + foot, d );
                col = base * noon * ( 0.42 + 0.95 * max( dot( k.n, side ), 0.0 ) );
                vec3  rip = normalize( in_
                                       + 0.05
                                             * vec3( valueNoise3( vec3( m * 0.12, 0.5 * time ) ) - 0.5,
                                                     valueNoise3( vec3( m * 0.12 + 9.0, 0.5 * time ) ) - 0.5,
                                                     valueNoise3( vec3( m * 0.12 + 5.0, 0.4 * time ) ) - 0.5 )
                                             * ( 1.0 - smoothstep( 1.0, 9.0, foot ) ) );
                vec3  back = reflect( dir, rip ); // in the water stands the thread of light
                float away = length(
                    vEye.xy + vPos.xy
                    + back.xy * max( -dot( vEye.xy + vPos.xy, back.xy ) / max( dot( back.xy, back.xy ), 1e-3 ), 0.0 ) );
                float face = pow( 1.0 - max( dot( rip, v ), 0.0 ), 3.0 );
                vec3  water = mix( vec3( 0.030, 0.085, 0.10 ), vec3( 0.42, 0.52, 0.60 ), 0.15 + 0.75 * face ) * noon
                              + vec3( 1.0, 0.94, 0.80 ) * noon * 1.3 * exp( -away * away / 130.0 );
                col = mix( col, water, wet );
            }
            else
            {
                if ( tree > 0.5 )
                    base = mix( vec3( 0.10, 0.19, 0.055 ), vec3( 0.23, 0.31, 0.09 ), valueNoise3( vLocal * 900.0 ) );
                if ( abs( P.z ) > 4796.0 && r > 40.0 ) // the ends: gardens on the terraces
                    base = mix(
                        base, mix( vec3( 0.13, 0.22, 0.06 ), vec3( 0.32, 0.38, 0.12 ), valueNoise3( vLocal * 300.0 ) ),
                        0.85 * smoothstep( 0.40, 0.52, fbm( vLocal * 46.0, px * dist * 0.05 ) ) );
                col = base * noon * ( 0.42 + 0.95 * max( dot( k.n, side ), 0.0 ) );
                // Lit windows, village by village a band; they hardly show by day.
                int   band = 1 + int( hash13( floor( vLocal * vec3( 7.0, 7.0, 26.0 ) + 0.37 ) + 3.5 ) * 20.0 );
                float e = clamp( 1.5 * ( 0.8 * audioSpectrumSlow[band] + 0.2 * audioSpectrum[band] ), 0.0, 1.0 );
                col += k.lamps * mix( 1.9 + 2.1 * e, 0.22, day * step( r, 1590.0 ) * ( 1.0 - run ) ) * step( 30.0, r );
                if ( r < 30.0 )
                    col = mix( vec3( 0.55, 0.68, 1.0 ), vec3( 1.0, 0.96, 0.86 ), day ) * mix( 1.5, 2.6, day ) * thread;
                else
                    col += k.lamps * run * ( 0.6 + 0.8 * audioKick );
            }
        }
        vec3 air = mix( vec3( 0.060, 0.090, 0.180 ), vec3( 0.26, 0.50, 0.92 ), day ) * thread;
        if ( pane < 0.5 && r > 30.0 )
            col = mix( col, air, 1.0 - exp( -dist / mix( 1300.0, 560.0, day ) ) );
    }
    vec2  c = clouds( dir, dist, px );
    float through = mix( 0.40, 1.0, dayP ) * ( 0.80 + 0.26 * audioSwell + 0.27 * audioKick );
    col = col * ( 1.0 - 0.92 * c.y ) + mix( vec3( 0.20, 0.26, 0.44 ), vec3( 1.26, 1.30, 1.34 ), dayP ) * c.x * through;
    // The thread's own glow in the air.
    vec2  o = vEye.xy, e = dir.xy / max( length( dir.xy ), 1e-3 );
    float near = abs( o.x * e.y - o.y * e.x ), t = -dot( o, e ) / max( length( dir.xy ), 1e-3 );
    col += mix( vec3( 0.30, 0.42, 0.80 ), vec3( 1.0, 0.90, 0.70 ), dayP ) * 0.20 * exp( -near / 9.0 ) * step( 0.0, t )
           * exp( -max( t, 0.0 ) / 700.0 ) * through;
    col -= 0.60 * max( col - 0.66, 0.0 );
    fragColor = vec4( max( col, 0.0 ), 1.0 );
}
