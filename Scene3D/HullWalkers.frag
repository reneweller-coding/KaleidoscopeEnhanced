#version 330 core
/*****************************************************************************\
 *                              HullWalkers.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  HULL WALKERS: twenty-four people work on the skin of a ship in dock, each in the light of one's own lamp.
 *
 *  A patch of her hull is open; one looks past the ribs and the lagged pipes into lit rooms.  Some walk along the
 * rails, some repaint her name, some hang on their lines over the patch, where the arm holds the next plate.
 *
 *    sceneTime     -> the walkers' way, our own
 *    audioSpectrum -> the lamps on their helmets, each its own band (light only)
 *    audioSwell    -> the floodlights on the masts
 *    audioKick     -> the windows in the open patch (light only)
 *
 *  Per entry: viewP 0 along the ship, 1 among them, 2 across; tintP the hue of the sky; kindP the planet (-1 none).
 * Models: Tools/shipyard/nights.py, hull_piece; ways.py, crew (a kit).
 *
 *  @author René Weller
 */

out vec4 fragColor; ///< The pixel's colour (output).

uniform float          time;                   ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float          sceneTime;              ///< Seconds since this activation (starts at 0).
uniform float          audioKick;              ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float          audioSwell;             ///< Slow loudness envelope, 0..1 (seconds).
uniform float          audioSpectrumSlow[32];  ///< The spectrum over half a second.
uniform sampler2DArray texMeshMaterial; ///< The model's material (base colour, roughness and own light, normals).
uniform sampler2DArray texMeshMaterial2;       ///< The second model's material.
uniform int            texMeshMaterialLayers;  ///< Number of layers in texMeshMaterial.
uniform int            texMeshMaterialLayers2; ///< Number of layers in texMeshMaterial2.

uniform float viewP; ///< Which of the scene's camera places (see the file description of the .frag).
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

/**  How near a ray comes to a line between two points.
 *
 * @param d  The ray's direction (unit); it starts at the origin. (in)
 * @param a  One end. (in)
 * @param b  The other. (in)
 * @param t  How far along the ray that is. (out)
 * @param m  How far along the line, 0 at a, 1 at b. (out)
 *
 * @return
 *   The distance.
 **/
float nearest( vec3 d, vec3 a, vec3 b, out float t, out float m )
{
    vec3  u = b - a;
    float uu = dot( u, u ), ud = dot( u, d ), ad = dot( a, d ), au = dot( a, u );
    m = clamp( ( ud * ad - au ) / max( uu - ud * ud, 1e-3 ), 0.0, 1.0 );
    t = max( ad + m * ud, 0.0 );
    return length( a + u * m - d * t );
}

/**  The two colours of a scene's sky.
 *
 * @param hue   Its hue in radians. (in)
 * @param cold  The colour of the thin parts. (out)
 *
 * @return
 *   The colour of the dense parts.
 **/
vec3 skyColours( float hue, out vec3 cold )
{
    cold = hsv2rgb( vec3( hue / 6.2831853 + 0.42, 0.55, 0.55 ) );
    return hsv2rgb( vec3( hue / 6.2831853, 0.62, 1.0 ) );
}

/**  What the picture's brightest parts of the sky are held down to, so that lamps stay brighter than clouds.
 *
 * @param c  The light of the sky. (in)
 *
 * @return
 *   The same, its peaks softened.
 **/
vec3 calmed( vec3 c )
{
    return c - 0.62 * max( c - 0.68, 0.0 );
}

/**  A small lamp of finite reach on a surface.
 *
 * @param k      The surface. (in)
 * @param v      Direction to the viewer (unit). (in)
 * @param d      From the surface to the lamp, metres. (in)
 * @param reach  At this distance half its light is left, metres. (in)
 * @param c      Its colour and strength. (in)
 *
 * @return
 *   The reflected light.
 **/
vec3 lampLight( Skin k, vec3 v, vec3 d, float reach, vec3 c )
{
    float r2 = dot( d, d );
    return lit( k, v, d / sqrt( max( r2, 1e-3 ) ), c / ( 1.0 + r2 / ( reach * reach ) ) );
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

const float Skin_ = 140.0; ///< Radius of the drum they walk on, metres (Tools/shipyard/nights.py, HULL).
const int   Shift = 24;    ///< How many people are out.

/**  Where one of them is.
 *
 * @param i   Which one. (in)
 * @param up  Away from the hull there (unit). (out)
 * @param go  Which way along the ship they go, +1 or -1. (out)
 * @param h   How high over the hull; some hang on their lines. (out)
 *
 * @return
 *   The place of their belt, metres.
 **/
vec3 walker( int i, out vec3 up, out float go, out float h )
{
    float a = fract( float( i ) * 0.6180 + 0.17 ), b = fract( float( i ) * 0.7549 + 0.61 ),
          c = fract( float( i ) * 0.5698 + 0.33 ), u;
    int   k = i % 4;
    go = b > 0.5 ? 1.0 : -1.0;
    h = 0.98;
    if ( k == 0 ) // along the open patch
        u = c > 0.5 ? -0.014 - 0.03 * a : 0.31 + 0.04 * a;
    else if ( k == 1 ) // on the name, with paint
        u = -0.39 + 0.29 * a;
    else if ( k == 2 ) // along the rails
        u = a > 0.5 ? -0.475 : 0.415;
    else // on their lines, over the patch and beside it
    {
        u = -0.10 + 0.42 * a;
        h = 3.5 + 7.0 * c + 0.35 * sin( 0.16 * sceneTime + 9.0 * a );
    }
    float z = mod( 160.0 * b + go * ( k == 3 ? 0.10 : 0.26 ) * sceneTime + 7.0 * float( i ), 160.0 ) - 92.0;
    up = vec3( -sin( u ), cos( u ), 0.0 ); // the file is mirrored in x
    return vec3( 0.0, -Skin_, z ) + up * ( Skin_ + h );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float dist = length( vPos );
    vec3  dir = vPos / max( dist, 1e-4 ), v = -dir;
    float px = clamp( length( fwidth( dir ) ), 1e-4, 0.01 );
    vec3 cold, warm = skyColours( tintP, cold ), col, eye = vWorld - vPos, Sun = normalize( vec3( -0.80, 0.30, 0.45 ) );
    vec3  P = vWorld, N = vec3( 0.0, 1.0, 0.0 );
    float end = vPart < 0.5 ? 1e6 : dist;
    bool  hull = vPart > 0.5;
    Skin  k = Skin( vec3( 0.0 ), vec3( 0.0 ), N, 0.7, 0.2, 1.0 );
    if ( vPart < 0.5 )
    {
        col = calmed( nebula( dir, warm, cold, px ) * 0.75 );
        if ( kindP > -0.5 )
        {
            vec4 g = globe( dir, normalize( viewP > 1.5 ? vec3( -1.0, 0.16, 0.90 ) : vec3( 0.34, 0.20, 1.0 ) ), 0.24,
                            Sun, 0.004 * time, kindP, px );
            col = col * ( 1.0 - g.a ) + g.rgb * 0.8;
        }
        // The rest of the ship: the same drum, on and on, as far as its ends.
        vec3  o = eye + vec3( 0.0, Skin_, 0.0 );
        float a = dot( dir.xy, dir.xy ), b = dot( o.xy, dir.xy ), h = b * b - a * ( dot( o.xy, o.xy ) - Skin_ * Skin_ );
        float s = h > 0.0 ? ( -b - sqrt( h ) ) / a : -1.0;
        if ( s > 0.0 && abs( eye.z + dir.z * s ) < 520.0 )
        {
            hull = true;
            end = s;
            P = eye + dir * s;
            N = vec3( ( P.xy + vec2( 0.0, Skin_ ) ) / Skin_, 0.0 );
            float u = atan( N.x, N.y ) * Skin_, f = px * s / max( dot( N, v ), 0.05 );
            vec2  g = vec2( u / 9.0, P.z / 13.0 ), c = floor( g );
            vec2  e = ( 0.5 - abs( g - c - 0.5 ) ) * vec2( 9.0, 13.0 );
            float seam = smoothstep( 0.05 + f, 0.0, min( e.x, e.y ) ) * min( 0.10 / ( f + 1e-3 ), 1.0 );
            float old = fbm( vec3( u * 0.05, P.z * 0.05, 3.0 ), f * 0.05 ), tone = hash13( vec3( c, 4.0 ) );
            k.base = vec3( 0.36, 0.40, 0.44 ) * ( 0.55 + 0.5 * old + 0.25 * tone ) * ( 1.0 - 0.6 * seam );
            k.n = N;
            vec2 w = abs( fract( vec2( u / 1.6, P.z / 26.0 ) ) - 0.5 );
            k.lamps = vec3( 1.0, 0.80, 0.55 ) * smoothstep( 0.30, 0.22, w.x ) * smoothstep( 0.050, 0.035, w.y )
                      * exp( -f * 0.8 ) * step( 0.55, hash13( vec3( floor( u / 1.6 ), floor( P.z / 26.0 ), 5.0 ) ) );
        }
    }
    else
        k = vPart > 1.5 ? skin( texMeshMaterial2, texMeshMaterialLayers2 )
                        : skin( texMeshMaterial, texMeshMaterialLayers );
    if ( hull )
    {
        col = k.base * ( cold * 0.20 + 0.055 ) * ( 0.3 + 1.2 * k.shade );
        col += lit( k, v, Sun, vec3( 1.0, 0.90, 0.78 ) * 1.15 );
        col += lit( k, v, normalize( vec3( 0.35, 0.80, -0.50 ) ), mix( cold, vec3( 0.55, 0.62, 0.76 ), 0.6 ) * 0.42 );
        // Three masts with floodlights (they stand where nights.py puts them).
        float flood = 0.75 + 0.55 * audioSwell;
        col += lampLight( k, v, vec3( 51.0, 26.0, 58.0 ) - P, 40.0, vec3( 0.86, 0.93, 1.0 ) * 1.6 * flood );
        col += lampLight( k, v, vec3( -79.0, 6.0, 20.0 ) - P, 40.0, vec3( 0.86, 0.93, 1.0 ) * 1.6 * flood );
        col += lampLight( k, v, vec3( -36.0, 36.0, -72.0 ) - P, 44.0, vec3( 0.86, 0.93, 1.0 ) * 1.9 * flood );
        for ( int i = 0; i < Shift; ++i )
        {
            vec3  up, at;
            float go, h;
            at = walker( i, up, go, h );
            at += up * 0.75 + vec3( 0.0, 0.0, 0.45 * go );
            vec3  d = at - P;
            float r2 = dot( d, d );
            if ( r2 > 900.0 )
                continue;
            // A lamp on a helmet shines ahead and down.
            float cone = smoothstep( 0.10, 0.80,
                                     dot( normalize( -d ), normalize( vec3( 0.0, 0.0, go ) - 0.75 * up ) ) );
            float e = clamp( 1.5 * audioSpectrumSlow[i], 0.0, 1.0 );
            col += lit( k, v, d / sqrt( r2 + 0.05 ),
                        vec3( 1.0, 0.90, 0.72 ) * ( 0.10 + 0.90 * cone ) * ( 3.2 + 4.2 * e )
                            * smoothstep( 900.0, 300.0, r2 ) / ( 1.0 + r2 / 14.0 ) );
        }
        if ( vPart > 1.5 ) // their suits have marks that shine back
            col += k.base * vec3( 0.50, 0.55, 0.62 ) * 0.45;
        col += k.lamps * ( vPart > 1.5 ? 0.9 : 1.15 + 0.4 * audioKick );
    }
    // The lamps themselves, and the lines of those who hang.
    for ( int i = 0; i < Shift; ++i )
    {
        vec3  up, at;
        float go, h, s, m;
        at = walker( i, up, go, h );
        vec3 d = at + up * 0.75 + vec3( 0.0, 0.0, 0.30 * go ) - eye;
        s = dot( d, dir );
        float off = length( d - dir * s ), wide = max( 0.07, px * s * 0.9 ),
              e = clamp( 1.5 * audioSpectrumSlow[i], 0.0, 1.0 );
        if ( s > 0.0 && s < end + 0.6 )
            col += vec3( 1.0, 0.92, 0.76 ) * ( 0.5 + 0.5 * max( dot( normalize( -d ), vec3( 0.0, 0.0, go ) ), 0.0 ) )
                   * ( ( 1.0 + e ) * exp( -off * off / ( wide * wide ) ) * min( 0.10 / wide + 0.25, 1.0 )
                       + 0.10 * ( 0.5 + e ) * exp( -off / 0.55 ) );
        if ( h > 2.0 )
        {
            float l = nearest( dir, at - eye, at - up * ( h + 0.5 ) + vec3( 1.6, 0.0, -2.5 * go ) - eye, s, m ),
                  w = max( 0.02, 0.6 * px * s );
            col = mix( col, vec3( 0.80, 0.50, 0.16 ),
                       step( s, end ) * smoothstep( w, 0.3 * w, l ) * min( 0.03 / w, 1.0 ) );
        }
    }
    fragColor = vec4( max( col, 0.0 ), 1.0 );
}
