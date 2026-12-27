#version 330 core
/*****************************************************************************\
 *                              BrakingLoop.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  BRAKING LOOP: a ship that has burnt no fuel for ninety years comes in and lets the wind of the star stop her.
 *
 *  She has let out a wire, one kilometre and a half across, and a current runs in it that will not cease.  The star's
 * wind has to go round it; where it cannot, it glows.  Eight ropes hold the ship to her loop.  It takes four years.
 *
 *    sceneTime     -> the wind along the bubble, the crew's drum, our way
 *    audioSpectrum -> the wire: once round lies the whole spectrum, the lows at the foot, the highs at the top
 *    audioSwell    -> the bubble's skins, the star's corona
 *    audioKick     -> her windows (light only)
 *
 *  Per entry: viewP 0 from behind, towards the star, 1 along her hull, 2 from ahead; tintP the hue of the sky and of
 * the glow.  Models: Tools/shipyard/reaches.py, loop_ship.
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

uniform float viewP; ///< Which of the scene's camera places (see the file description of the .frag).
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

const float Wide = 84.0;  ///< Radius of the loop, tens of metres.
const float Back = -70.0; ///< How far behind the ship's middle it stands.

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float dist = length( vPos );
    vec3  dir = vPos / max( dist, 1e-4 ), v = -dir;
    float px = clamp( length( fwidth( dir ) ), 1e-4, 0.01 );
    vec3  cold, warm = skyColours( tintP, cold ), col, eye = vWorld - vPos, Sun = normalize( vec3( 0.12, 0.10, 1.0 ) );
    float end = vPart < 0.5 ? 1e6 : dist;
    vec3  wire = mix( cold, vec3( 0.72, 0.86, 1.0 ), 0.5 );
    if ( vPart < 0.5 )
    {
        col = calmed( nebula( dir, warm, cold, px ) * 0.80 );
        // The star: its disc, its corona with rays that turn slowly.
        float b = dot( dir, Sun ), a = acos( clamp( b, -1.0, 1.0 ) );
        vec3  x = normalize( cross( vec3( 0.0, 1.0, 0.0 ), Sun ) ), y = cross( Sun, x );
        float u = atan( dot( dir, y ), dot( dir, x ) ),
              ray = fbm( vec3( 2.2 * cos( u ), 2.2 * sin( u ), 0.02 * sceneTime + 1.4 * a ), 0.02 );
        col += vec3( 1.0, 0.93, 0.80 ) * 2.2 * smoothstep( 0.038 + px, 0.038 - px, a );
        col += mix( warm, vec3( 1.0, 0.84, 0.60 ), 0.6 ) * ( 0.55 + 0.35 * audioSwell )
               * ( exp( -a * 9.0 ) * ( 0.35 + 1.1 * ray ) + 0.6 * exp( -a * 40.0 ) );
    }
    else
    {
        Skin k = skin( texMeshMaterial, texMeshMaterialLayers );
        col = k.base * ( cold * 0.20 + 0.05 ) * ( 0.3 + 1.2 * k.shade );
        col += lit( k, v, Sun, vec3( 1.0, 0.94, 0.82 ) * 2.6 );
        col += lit( k, v, normalize( viewP > 1.5 ? vec3( 0.8, 0.5, 0.6 ) : viewP > 0.5 ? vec3( 0.7, 0.7, 0.4 )
                                                                                       : vec3( -0.7, 0.4, -0.7 ) ),
                    mix( cold, vec3( 0.62, 0.70, 0.84 ), 0.6 ) * ( viewP < 0.5 ? 2.8 : 1.4 ) );
        // The loop shines on her from behind.
        col += lit( k, v, normalize( vec3( 0.0, 0.0, Back ) - vWorld ), wire * ( 0.35 + 0.6 * audioSwell ) );
        col += k.lamps * ( 1.15 + 0.45 * audioKick );
    }
    // Eight ropes from the winches to the wire.
    vec3 mid = vec3( 0.0, 0.0, Back ) - eye;
    for ( int i = 0; i < 8; ++i )
    {
        float a = 0.7853982 * float( i ), s, m;
        vec3  o = vec3( cos( a ), sin( a ), 0.0 );
        float l = nearest( dir, o * 7.4 + vec3( 0.0, 0.0, 1.2 ) - eye, o * Wide + mid, s, m ),
              w = max( 0.10, 0.7 * px * s );
        if ( s > 0.0 && s < end )
            col += mix( vec3( 0.60, 0.62, 0.66 ), wire, m ) * 0.75 * smoothstep( w, 0.2 * w, l ) * min( 0.14 / w, 1.0 );
    }
    // The wire: the place on the circle that the ray comes nearest to, on both sides of it.
    for ( int i = 0; i < 2; ++i )
    {
        // Begin where the ray meets the loop's plane or, seen from the side, at the near and the far edge.
        vec3  c = -mid; // the camera, seen from the loop's middle
        float s = 0.0, l = 1e6;
        vec2  o = i == 0 ? vec2( 1.0, 0.0 ) : vec2( -1.0, 0.0 );
        float a = dot( dir.xy, dir.xy ), b = dot( c.xy, dir.xy ), h = b * b - a * ( dot( c.xy, c.xy ) - Wide * Wide );
        float t0 = ( -b + ( i == 0 ? -1.0 : 1.0 ) * sqrt( max( h, 0.0 ) ) ) / max( a, 1e-5 ),
              t1 = -c.z / ( abs( dir.z ) < 1e-4 ? 1e-4 : dir.z );
        s = clamp( mix( t1, t0, clamp( a / ( a + 4.0 * dir.z * dir.z ), 0.0, 1.0 ) ), 0.0, 2000.0 );
        vec3 p;
        for ( int j = 0; j < 7; ++j )
        {
            vec3 e = c + dir * s;
            p = vec3( normalize( e.xy + 1e-5 ) * Wide, 0.0 );
            s = max( dot( p - c, dir ), 0.0 );
        }
        l = length( c + dir * s - p );
        float u = atan( abs( p.x ), -p.y ) / 3.14159265, e = bandAt( u ), w = max( 0.22, 0.9 * px * s );
        if ( s > 0.0 && s < end )
            col += ( i == 0 ? 1.0 : 1.0 ) * 0.5 * wire
                   * ( ( 0.9 + 3.2 * e ) * exp( -l * l / ( w * w ) ) * min( 0.40 / w, 1.0 )
                       + ( 0.06 + 0.62 * e ) * exp( -l / ( 1.3 + 3.4 * e ) ) );
    }
    // Where the wind must go round: three skins, one in the other, open away from the star.
    for ( int i = 0; i < 3; ++i )
    {
        float top = 62.0 + 26.0 * float( i ), bow = 0.0062 - 0.0011 * float( i ); // z = Back + top - bow * r * r
        vec3  o = eye - vec3( 0.0, 0.0, Back + top );
        float a = bow * dot( dir.xy, dir.xy ), b = 2.0 * bow * dot( o.xy, dir.xy ) + dir.z,
              c = bow * dot( o.xy, o.xy ) + o.z, h = b * b - 4.0 * a * c;
        if ( h <= 0.0 )
            continue;
        float q = sqrt( h ), edge = 1.0 - exp( -h * 9.0 );
        for ( int j = 0; j < 2; ++j )
        {
            float s = ( -b + ( j == 0 ? -q : q ) ) / ( 2.0 * max( a, 1e-6 ) );
            vec3  p = o + dir * s;
            float r = length( p.xy );
            if ( s <= 0.0 || r > 330.0 )
                continue;
            vec3  n = normalize( vec3( 2.0 * bow * p.xy, 1.0 ) );
            float u = atan( p.y, p.x ), f = px * s / 40.0, slope = max( abs( dot( n, dir ) ), 0.12 );
            float run = fbm( vec3( 3.2 * cos( u ), 3.2 * sin( u ), 0.020 * r - 0.16 * sceneTime + 4.0 * float( i ) ),
                             f ),
                  fine = fbm( vec3( 11.0 * cos( u ), 11.0 * sin( u ), 0.035 * r - 0.27 * sceneTime + 9.0 * float( i ) ),
                              3.4 * f );
            float much = smoothstep( 0.36, 0.72, 0.6 * run + 0.4 * fine ) * exp( -r / ( 95.0 + 20.0 * float( i ) ) )
                         / slope * edge;
            col += mix( mix( warm, cold, 0.35 + 0.3 * float( i ) ), vec3( 0.65, 0.80, 1.0 ), 0.25 ) * much
                   * ( viewP < 0.5 ? 2.4 : 1.6 ) * ( 0.050 + 0.085 * audioSwell ) * smoothstep( 0.0, 14.0, s )
                   * smoothstep( 0.0, 3.0, end - s );
        }
    }
    fragColor = vec4( max( col, 0.0 ), 1.0 );
}
