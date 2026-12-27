#version 330 core
/*****************************************************************************\
 *                              ComingDown.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  COMING DOWN: a ship goes down through the upper air of a world in a coat of fire.
 *
 *  She is not hot herself: the field holds the air off, a hand's breadth before the hull, and it is the air that burns,
 * white where it is pressed hardest, then gold, then violet in the long train behind.  Below lie the clouds, and the
 * edge of the world is a thin blue line.
 *
 *    sceneTime     -> the world below going by, the streaming of the fire
 *    audioSpectrum -> the threads of the train: round it lies the spectrum, each thread as long as its band is loud
 *    audioSwell    -> how wide the coat stands off the hull
 *    audioKick     -> the bow's light (light only)
 *
 *  Per entry: viewP 0 beside her, 1 behind her, 2 she comes towards us; tintP the hue the train turns to; kindP the
 * world (0 seas, 2 a dry one); sizeP the ship.  Models: Tools/shipyard/glide.py, the slim ones.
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
uniform float sizeP; ///< Size of the craft, 1 = as staged.

in vec2      vUV;     ///< Material texture coordinate.
in vec3      vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
in vec3      vPos;    ///< Position relative to the camera, along the world's axes.
in vec3      vWorld;  ///< Position in the scene, tens of metres.
in float     vPart;   ///< 0 the sky, 1 the first model, 2 the second.
flat in vec3 vAt;     ///< The ship's middle, from the camera.
flat in vec3 vGo;     ///< The way she falls (unit).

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

/**  A sun as a small disc with its corona.
 *
 * @param d     View direction (unit). (in)
 * @param s     Direction to the sun (unit). (in)
 * @param size  Its angular radius, radians. (in)
 * @param c     Its colour. (in)
 *
 * @return
 *   The light.
 **/
vec3 sunDisc( vec3 d, vec3 s, float size, vec3 c )
{
    float a = acos( clamp( dot( d, s ), -1.0, 1.0 ) ) / size;
    return c
           * ( 1.6 * smoothstep( 1.08, 0.92, a ) + 0.75 * exp( -0.9 * max( a - 1.0, 0.0 ) )
               + 0.10 / ( 1.0 + 0.05 * a * a ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float dist = length( vPos );
    vec3  dir = vPos / max( dist, 1e-4 ), v = -dir;
    float px = clamp( length( fwidth( dir ) ), 1e-4, 0.01 );
    vec3  train = hsv2rgb( vec3( tintP / 6.2831853, 0.70, 1.0 ) ), col, Sun = normalize( vec3( -0.52, 0.20, 0.83 ) );
    float end = vPart < 0.5 ? 1e6 : dist;
    // Along the fall and across it.
    vec3  X = normalize( cross( vGo, vec3( 0.0, 1.0, 0.0 ) ) ), Y = cross( X, vGo );
    float nose = 23.0 * sizeP + 1.2;
    if ( vPart < 0.5 )
    {
        col = stars( dir, px ) * 0.8;
        vec4 g = globe( dir, vec3( 0.0, -1.0, 0.0 ), 0.972, Sun, 0.0045 * sceneTime, kindP, px );
        g *= smoothstep( 0.0, -0.10, dir.y ); // its air has thinned out long before the level line
        col = col * ( 1.0 - g.a ) + g.rgb * 1.05;
        // The air over the edge of the world.
        float rise = asin( clamp( dir.y, -1.0, 1.0 ) ) + 0.2372,
              day = 0.5 + 0.5 * dot( normalize( dir.xz ), normalize( Sun.xz ) );
        col += ( vec3( 0.16, 0.36, 0.80 ) * exp( -max( rise, 0.0 ) * 26.0 )
                 + vec3( 0.85, 0.42, 0.18 ) * day * day * exp( -max( rise, 0.0 ) * 80.0 ) )
               * ( 0.25 + 0.85 * day ) * smoothstep( -0.05, 0.0, rise );
        col += sunDisc( dir, Sun, 0.018, vec3( 1.0, 0.95, 0.86 ) ) * smoothstep( -0.01, 0.01, rise );
    }
    else
    {
        Skin  k = skin( texMeshMaterial, texMeshMaterialLayers );
        vec3  p = vWorld - vAt;
        float z = dot( p, vGo ), front = smoothstep( -20.0, 22.0, z );
        vec3  heat = mix( train, vec3( 1.0, 0.70, 0.38 ), front );
        col = k.base * ( vec3( 0.06, 0.08, 0.12 ) + heat * 0.16 ) * ( 0.3 + 1.1 * k.shade );
        col += lit( k, v, Sun, vec3( 1.0, 0.94, 0.85 ) * 1.8 )
               + lit( k, v, vec3( 0.0, -1.0, 0.0 ), vec3( 0.26, 0.36, 0.52 ) );
        col += lit( k, v, normalize( vGo + 0.7 * normalize( p - vGo * z ) ), heat * ( 0.5 + 1.6 * front ) );
        col += k.lamps * 0.9;
    }
    // The fire: three thin shells in one another that open backwards from the bow like the wave before a ship's stem.
    // Each is a paraboloid, so the ray meets it at two known places; no steps, no grain.
    vec3 sum = vec3( 0.0 ), e = vec3( dot( -vAt, X ), dot( -vAt, Y ), nose + dot( vAt, vGo ) ),
         d = vec3( dot( dir, X ), dot( dir, Y ), -dot( dir, vGo ) );
    for ( int i = 0; i < 3; ++i )
    {
        float K = ( 1.70 + 0.62 * float( i ) ) * ( 0.90 + 0.30 * audioSwell ), K2 = K * K,
              lead = 0.4 + 0.7 * float( i ); // r * r = K2 * ( z + lead )
        float a = dot( d.xy, d.xy ), b = dot( e.xy, d.xy ) - 0.5 * K2 * d.z,
              h = b * b - a * ( dot( e.xy, e.xy ) - K2 * ( e.z + lead ) );
        if ( h <= 0.0 )
            continue;
        float edge = 1.0 - exp( -h / ( 5.0 * px * K2 * sqrt( a ) * length( vAt ) * 0.25 + 1e-6 ) );
        for ( int j = 0; j < 2; ++j )
        {
            float s = ( -b + ( j == 0 ? -sqrt( h ) : sqrt( h ) ) ) / max( a, 1e-5 );
            vec3  q = e + d * s;
            float z = max( q.z + lead, 0.0 ), thick = 0.42 + 0.030 * z, u = atan( q.y, q.x ),
                  much = bandAt( abs( u ) / 3.14159265 );
            if ( s <= 0.0 || z > 190.0 )
                continue;
            float seen = smoothstep( -0.6, 0.6, end - s ),
                  slope = abs( dot( normalize( vec3( q.xy, -0.5 * K2 ) ), d ) );
            float off = 7.0 * float( i ), foot = px * s;
            float thread = fbm( vec3( 2.8 * cos( u ), 2.8 * sin( u ), 0.050 * z - 1.10 * sceneTime + off ),
                                foot * 0.25 );
            float fine = fbm( vec3( 9.0 * cos( u ), 9.0 * sin( u ), 0.15 * z - 2.9 * sceneTime + off ), foot * 0.9 );
            float g = mix( 1.0, smoothstep( 0.30, 0.78, thread + 0.50 * ( fine - 0.5 ) ) * 1.8,
                           smoothstep( 0.0, 26.0, z ) )
                      * smoothstep( 190.0, 90.0, z );
            float hot = exp( -z / 8.0 ), long_ = exp( -z / ( 20.0 + 46.0 * much ) );
            vec3  c = mix( mix( train, vec3( 1.0, 0.52, 0.20 ), long_ ), vec3( 1.0, 0.90, 0.74 ), hot );
            // The way through a thin shell; along its edge it is as long as the shell's bend lets it be.
            float path = thick / sqrt( slope * slope + thick / ( 2.0 * K * sqrt( z + 0.6 ) + 2.0 ) );
            sum += c * g * seen * edge * path * ( 1.5 * hot * ( 1.0 + 0.3 * audioKick ) + 0.40 * long_ + 0.06 )
                   * ( i == 0 ? 1.0 : 0.55 );
        }
    }
    sum *= 0.55;
    col += sum / ( 1.0 + 0.55 * max( sum.r, max( sum.g, sum.b ) ) );
    fragColor = vec4( max( col, 0.0 ), 1.0 );
}
