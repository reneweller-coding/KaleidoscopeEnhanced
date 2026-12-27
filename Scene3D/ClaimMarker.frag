#version 330 core
/*****************************************************************************\
 *                              ClaimMarker.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CLAIM MARKER: somebody was here first.  A mast with one lamp hangs over a world without a sun, and says whose it is.
 *
 *  Nobody has come by for eleven years.  Now a small trader draws near with her lamps low, to read the plate; the beam
 * goes round, over the ground, over her hull, and out again.
 *
 *    sceneTime     -> the beam's turning (even, once in twenty seconds), the trader's way, the ground's
 *    audioSpectrum -> the fires in the ground: the deeper the note, the wider the seams that glow
 *    audioSwell    -> the lamp
 *    audioKick     -> the trader's lamps (light only)
 *
 *  Per entry: viewP 0 before the marker, 1 from below, 2 over the trader's back; tintP the hue of the sky; sizeP the
 * ship. Models: Tools/shipyard/wonders.py, beacon; ships.py, a marginer.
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

uniform float tintP; ///< Hue of the nebula or the light, radians.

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

const float Far_ = 300.0;  ///< How far under the lamp the ground is, tens of metres.
const float Ball = 4500.0; ///< The world's radius.

/**  A direction turned about the x axis: the ground goes by under us.
 *
 * @param v  The direction. (in)
 * @param a  The angle, radians. (in)
 *
 * @return
 *   The turned direction.
 **/
vec3 turned( vec3 v, float a )
{
    float c = cos( a ), s = sin( a );
    return vec3( v.x, c * v.y - s * v.z, s * v.y + c * v.z );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float dist = length( vPos );
    vec3  dir = vPos / max( dist, 1e-4 ), v = -dir;
    float px = clamp( length( fwidth( dir ) ), 1e-4, 0.01 );
    vec3  cold, warm = skyColours( tintP, cold ), col, eye = vWorld - vPos, o = vec3( 0.0, 0.0, 88.0 ), P = vWorld,
                lamp = vec3( 1.0, 0.90, 0.72 );
    float end = vPart < 0.5 ? 1e6 : dist, a = 0.314 * sceneTime + 0.8, power = 0.75 + 0.55 * audioSwell;
    vec3  beam = normalize( vec3( sin( a ), -0.16, cos( a ) ) ); // it looks a little down, two ways at once
    if ( vPart < 0.5 )
    {
        col = calmed( nebula( dir, warm, cold, px ) * 0.70 );
        // The ground: a ball ninety kilometres through, three kilometres under the lamp.
        vec3  c = eye - vec3( 0.0, -Far_ - Ball, 88.0 );
        float b = dot( c, dir ), h = b * b - dot( c, c ) + Ball * Ball;
        float air = exp( -max( length( c - dir * b ) - Ball, 0.0 ) / 60.0 ) * step( b, 0.0 );
        col += cold * 0.10 * air * step( h, 0.0 );
        if ( h > 0.0 && b < 0.0 )
        {
            float s = -b - sqrt( h );
            P = eye + dir * s;
            vec3  N = normalize( P - vec3( 0.0, -Far_ - Ball, 88.0 ) ), g = turned( N, 0.0011 * sceneTime ) * 34.0;
            float f = px * s / max( dot( N, v ), 0.05 ) * 34.0 / Ball;
            float h0 = fbm( g, f ), h1 = fbm( g * 4.7 + 3.0, f * 4.7 ), fine = fbm( g * 24.0, f * 24.0 );
            float hx = fbm( g + vec3( 0.10, 0.0, 0.0 ), f ), hz = fbm( g + vec3( 0.0, 0.0, 0.10 ), f );
            vec3  n = normalize( N + 3.2 * vec3( h0 - hx, 0.0, h0 - hz ) );
            vec3  rock = vec3( 0.115, 0.110, 0.115 ) * ( 0.5 + 0.7 * h1 + 0.5 * fine );
            col = rock * ( cold * 0.50 + 0.05 ) * ( 0.4 + 0.8 * h0 )
                  + rock * mix( cold, vec3( 0.6 ), 0.5 ) * 1.1
                        * max( dot( n, normalize( vec3( -0.7, 0.28, 0.45 ) ) ), 0.0 );
            // Old fires: seams between the plates, each as wide as its band is loud.
            float seam = abs( fbm( g * 1.6 + 1.5 * h1, f * 1.6 ) - 0.5 ),
                  low_ = bandAt( clamp( 2.2 * h0 - 0.55, 0.0, 1.0 ) );
            float heat = smoothstep( 0.012 + 0.040 * low_ + f, 0.0, seam ) * smoothstep( 0.44, 0.60, h0 );
            col += mix( vec3( 0.75, 0.12, 0.03 ), vec3( 1.0, 0.62, 0.22 ), heat ) * heat * ( 0.30 + 0.9 * low_ );
            vec3  d = P - o;
            float on = pow( max( abs( dot( normalize( d ), beam ) ), 0.0 ), 240.0 );
            col += rock * lamp * power * on * 14.0 * max( dot( n, -normalize( d ) ), 0.0 );
            col = mix( col, cold * 0.16, clamp( 1.0 - exp( -s / 5200.0 ), 0.0, 1.0 ) );
            end = s;
        }
    }
    else
    {
        bool ship = vPart > 1.5;
        Skin k = ship ? skin( texMeshMaterial2, texMeshMaterialLayers2 )
                      : skin( texMeshMaterial, texMeshMaterialLayers );
        col = k.base * ( cold * 0.26 + 0.05 ) * ( 0.3 + 1.2 * k.shade );
        col += lit( k, v, normalize( vec3( -0.70, 0.45, -0.45 ) ), mix( cold, vec3( 0.62, 0.68, 0.80 ), 0.6 ) * 1.9 );
        col += lit( k, v, normalize( vec3( 0.2, -1.0, 0.1 ) ), vec3( 0.60, 0.26, 0.12 ) * 0.30 );
        if ( ship )
        {
            vec3  d = o - vWorld;
            float on = pow( max( abs( dot( normalize( d ), beam ) ), 0.0 ), 90.0 );
            col += lit( k, v, normalize( d ), lamp * power * ( 0.20 + 3.4 * on ) );
            col += k.lamps * ( 0.8 + 0.5 * audioKick );
        }
        else
        {
            col += lampLight( k, v, o - vWorld, 5.0, lamp * 1.6 * power );
            col += k.lamps * 0.9;
        }
    }
    // The beam in the thin dust: two long cones of light, brightest near the lamp and when they look at us.
    for ( int i = 0; i < 2; ++i )
    {
        vec3  d = i == 0 ? beam : -vec3( beam.x, -beam.y, beam.z );
        float s, m, off = nearest( dir, o - eye, o - eye + d * 700.0, s, m ), wide = 1.6 + 700.0 * m * 0.030;
        col += lamp * power * 0.34 * exp( -off * off / ( wide * wide ) ) * exp( -4.5 * m )
               * smoothstep( -3.0, 3.0, end - s ) * step( 0.0, s )
               * ( 1.0 + 1.2 * pow( max( dot( d, -dir ), 0.0 ), 8.0 ) );
    }
    vec3  u = o - eye;
    float s = dot( u, dir ), off = length( u - dir * s ), facing = pow( abs( dot( normalize( u ), beam ) ), 40.0 );
    if ( s > 0.0 && s < end + 3.0 )
        col += lamp * power
               * ( ( 0.8 + 1.2 * facing ) * exp( -off * off / 2.2 )
                   + ( 0.10 + 0.50 * facing ) * exp( -off / ( 3.0 + 9.0 * facing ) ) );
    fragColor = vec4( max( col, 0.0 ), 1.0 );
}
