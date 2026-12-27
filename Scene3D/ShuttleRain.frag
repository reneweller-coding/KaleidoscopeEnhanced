#version 330 core
/*****************************************************************************\
 *                              ShuttleRain.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SHUTTLE RAIN: the evening shift goes home.  From the wheel to the world and back run fourteen shuttles.
 *
 *  Where they come into the air they draw light behind them, going down gold, coming up blue, and each track stands for
 * a minute before it fades.
 *
 *    sceneTime     -> the shuttles, the wheel, the world's turning
 *    audioSpectrum -> the tracks, each its own band: a loud one is long and bright
 *    audioSwell    -> the glow where they meet the air
 *    audioKick     -> the wheel's windows (light only)
 *
 *  Per entry: viewP 0 past the wheel, 1 over it, down, 2 from the clouds, up; tintP the hue of the sky and
 *  of the land; kindP which part of the world.  Models: Tools/shipyard, a wheel station, a lander (many instances).
 *
 *  @author René Weller
 */

out vec4 fragColor; ///< The pixel's colour (output).

uniform float          time;                   ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float          sceneTime;              ///< Seconds since this activation (starts at 0).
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

const int   Flock = 14;                           ///< How many shuttles are under way.
const float Ball = 5200.0;                        ///< The world's radius, tens of metres.
const vec3  Mid = vec3( -300.0, -5390.0, 900.0 ); ///< Its middle.

/**  A place on a shuttle's way between the station and the ground.
 *
 * @param i  Which shuttle. (in)
 * @param u  How far down, 0 at the station, 1 where the clouds are. (in)
 *
 * @return
 *   The place, tens of metres.
 **/
vec3 track( int i, float u )
{
    float a = fract( float( i ) * 0.6180 + 0.21 ), b = fract( float( i ) * 0.7549 + 0.43 );
    vec3  from = vec3( 44.0, 12.0, 168.0 ), to = vec3( -230.0 + 520.0 * a, -270.0, 420.0 + 620.0 * b );
    vec3  p = mix( from, to, vec3( u, u * u * ( 1.4 - 0.4 * u ), u ) ); // level at first, then steeper and steeper
    return p + vec3( 26.0 * ( b - 0.5 ), 0.0, 0.0 ) * sin( 3.1415927 * u );
}

/**  How far a shuttle is on its way; every other one comes up.
 *
 * @param i   Which shuttle. (in)
 * @param up  +1 down, -1 up. (out)
 *
 * @return
 *   0 .. 1.
 **/
float when( int i, out float up )
{
    up = i % 2 == 0 ? 1.0 : -1.0;
    float first = fract( float( i ) * 0.3819 + 0.10 ),
          t = fract( first + sceneTime / ( 62.0 + 17.0 * fract( float( i ) * 0.77 ) ) );
    return up > 0.0 ? t : 1.0 - t;
}

/**  The world under the station: seas, coasts, mountains, clouds with their shadows, the air over its edge.
 *
 * @param eye   The camera. (in)
 * @param d     View direction (unit). (in)
 * @param sun   Direction to the sun (unit). (in)
 * @param land  Hue of its land. (in)
 * @param px    Width of a pixel in radians. (in)
 *
 * @return
 *   The light and how much it covers what is behind.
 **/
vec4 below( vec3 eye, vec3 d, vec3 sun, vec3 land, float px )
{
    vec3  c = eye - Mid;
    float b = dot( c, d ), h = b * b - dot( c, c ) + Ball * Ball, near_ = length( c - d * b ) - Ball;
    vec3  E = normalize( c - d * b );
    float lit_ = smoothstep( -0.30, 0.35, dot( E, sun ) );
    if ( h <= 0.0 || b > 0.0 )
        return vec4( vec3( 0.20, 0.45, 1.0 ) * lit_
                         * ( 0.80 * exp( -max( near_, 0.0 ) / 26.0 ) + 0.18 * exp( -max( near_, 0.0 ) / 110.0 ) )
                         * step( b, 0.0 ),
                     0.0 );
    float s = -b - sqrt( h );
    vec3  N = ( c + d * s ) / Ball, V = -d;
    float f = px * s / max( dot( N, V ), 0.04 ) / Ball, a = 0.0009 * sceneTime + 1.7 * kindP;
    vec3  g = vec3( N.x, cos( a ) * N.y - sin( a ) * N.z, sin( a ) * N.y + cos( a ) * N.z ) * 14.0;
    f *= 14.0;
    vec3  bend = vec3( fbm( g * 1.3 + 7.0, f * 1.3 ), fbm( g * 1.3 + 19.0, f * 1.3 ), fbm( g * 1.3 + 31.0, f * 1.3 ) )
                 - 0.5;
    float n = fbm( g + 1.3 * bend, f ), m = fbm( g * 5.0 + 3.0 * bend, f * 5.0 ), o = fbm( g * 24.0, f * 24.0 );
    float level = n + 0.20 * ( m - 0.5 ) + 0.07 * ( o - 0.5 ), coast = smoothstep( 0.500, 0.504 + f * 0.3, level );
    vec3  soil = mix( vec3( 0.10, 0.17, 0.08 ), mix( vec3( 0.42, 0.33, 0.21 ), land, 0.15 ),
                      smoothstep( 0.42, 0.62, m ) );
    soil = mix( soil, vec3( 0.70, 0.72, 0.76 ), smoothstep( 0.60, 0.66, level ) ) * ( 0.65 + 0.7 * o );
    vec3  sea = mix( vec3( 0.012, 0.050, 0.110 ), vec3( 0.040, 0.200, 0.240 ), smoothstep( 0.465, 0.502, level ) );
    vec3  col = mix( sea, soil, coast );
    vec3  w = g * vec3( 2.4, 2.4, 2.4 ) + 4.5 * bend + 0.012 * sceneTime;
    float c1 = fbm( w, f * 2.4 ), c2 = fbm( w * 5.3 + 2.0 * bend, f * 12.7 ), c3 = fbm( w * 21.0, f * 50.0 );
    float cloud = smoothstep( 0.48, 0.72, c1 + 0.36 * ( c2 - 0.5 ) + 0.14 * ( c3 - 0.5 ) );
    float day = smoothstep( -0.12, 0.30, dot( N, sun ) ), eve = 4.0 * day * ( 1.0 - day );
    col += ( 1.0 - coast ) * vec3( 1.0, 0.90, 0.75 ) * 0.8 * pow( max( dot( reflect( d, N ), sun ), 0.0 ), 60.0 );
    col = mix( col, vec3( 0.82, 0.85, 0.90 ) * ( 0.70 + 0.6 * c2 ), 0.92 * cloud );
    vec3 night_ = col * vec3( 0.05, 0.07, 0.12 )
                  + vec3( 1.0, 0.70, 0.36 ) * coast * ( 1.0 - cloud )
                        * smoothstep( 0.52, 0.66, fbm( g * 9.0 + 5.0, f * 9.0 ) ) * smoothstep( 0.45, 0.65, o ) * 0.9;
    col = mix( night_, col * mix( vec3( 1.35 ), vec3( 1.40, 0.80, 0.52 ), 0.8 * eve ), day );
    float air = 1.0 - exp( -0.055 / max( dot( N, V ), 0.02 ) );
    return vec4( mix( col, vec3( 0.26, 0.50, 1.0 ) * ( 0.03 + 0.90 * day ), clamp( air, 0.0, 0.95 ) ), 1.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float dist = length( vPos );
    vec3  dir = vPos / max( dist, 1e-4 ), v = -dir;
    float px = clamp( length( fwidth( dir ) ), 1e-4, 0.01 );
    vec3 cold, warm = skyColours( tintP, cold ), col, eye = vWorld - vPos, Sun = normalize( vec3( -0.62, 0.30, 0.60 ) );
    float end = vPart < 0.5 ? 1e6 : dist;
    if ( vPart < 0.5 )
    {
        col = calmed( nebula( dir, warm, cold, px ) * 0.55 );
        vec3 c = Mid - eye;
        vec4 g = below( eye, dir, Sun, warm, px );
        col = col * ( 1.0 - g.a ) + g.rgb * 0.62;
        col += sunDisc( dir, Sun, 0.016, vec3( 1.0, 0.94, 0.84 ) ) * ( 1.0 - g.a );
    }
    else
    {
        bool ship = vPart > 1.5;
        Skin k = ship ? skin( texMeshMaterial2, texMeshMaterialLayers2 )
                      : skin( texMeshMaterial, texMeshMaterialLayers );
        col = k.base * ( cold * 0.22 + vec3( 0.12, 0.13, 0.15 ) ) * ( 0.3 + 1.2 * k.shade );
        col += lit( k, v, Sun, vec3( 1.0, 0.92, 0.82 ) * 3.0 );
        col += lit( k, v, normalize( vec3( 0.0, -1.0, 0.3 ) ), vec3( 0.42, 0.55, 0.75 ) * 1.1 ); // the world shines up
        col += lit( k, v, normalize( vec3( 0.4, 0.5, -0.8 ) ), mix( cold, vec3( 0.62, 0.68, 0.80 ), 0.7 ) * 1.6 );
        col += k.lamps * ( ship ? 1.0 : 1.6 * organ( vLocal.xzy, 14.0 ) );
    }
    // The tracks: eight pieces of each way behind the shuttle.
    for ( int i = 0; i < Flock; ++i )
    {
        float down, u = when( i, down ), e = clamp( 1.5 * audioSpectrumSlow[i + i / 2], 0.0, 1.0 ),
                    long_ = 0.26 + 0.26 * e;
        vec3  c = down > 0.0 ? vec3( 1.0, 0.66, 0.30 ) : vec3( 0.45, 0.72, 1.0 ), a = track( i, u ) - eye;
        float lit_ = 0.0;
        for ( int j = 0; j < 8; ++j )
        {
            float u1 = clamp( u - down * long_ * float( j + 1 ) / 8.0, 0.0, 1.0 ), s, m;
            vec3  b = track( i, u1 ) - eye;
            float off = nearest( dir, a, b, s, m ), x = ( float( j ) + m ) / 8.0, wide = 0.55 + 2.4 * x,
                  w = max( wide, 0.9 * px * s );
            float air = smoothstep( 0.18, 0.55, u - down * long_ * x ); // no air, no track
            lit_ = max( lit_, air * ( 1.0 - x ) * ( 1.0 - x )
                                  * ( wide / w * exp( -off * off / ( w * w ) )
                                      + 0.16 * exp( -off / ( 2.6 + 3.0 * audioSwell ) ) )
                                  * step( 0.0, s ) * smoothstep( -4.0, 4.0, end - s ) );
            a = b;
        }
        col += c * lit_ * ( 0.45 + 1.5 * e ) * smoothstep( 1.0, 0.94, u );
    }
    fragColor = vec4( max( col, 0.0 ), 1.0 );
}
