#version 330 core
/*****************************************************************************\
 *                              SlagFall.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SLAG FALL: a smelter over the night side of a moon tips its slag, and it falls for minutes.
 *
 *  White where it leaves the lip, yellow, red, at last only a glow; on the plain it has made a lake with a skin that
 * breaks and closes again.  By its light one sees the works from below, and the plain as far as the next ridge.
 *
 *    sceneTime     -> the falling, the turning of the works, the hauler
 *    audioSpectrum -> the stream: the spectrum lies along it, a loud band runs thick and bright there
 *    audioSwell    -> the lake's glow
 *    audioKick     -> the works' windows (light only)
 *
 *  Per entry: viewP 0 from the side, 1 from above, 2 from the plain; tintP the hue of the sky.  Models: Tools/shipyard,
 *  refinery, a hauler.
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

const float Ground = -330.0;                  ///< Where the moon's plain lies, tens of metres.
const vec3  Lip = vec3( 31.0, -26.0, 300.0 ); ///< Where the slag leaves the works.

/**  A place on the stream of slag.
 *
 * @param u  How far down, 0 at the lip, 1 on the ground. (in)
 *
 * @return
 *   The place, tens of metres.
 **/
vec3 stream( float u )
{
    return Lip + vec3( 74.0 * u, ( Ground - Lip.y ) * u * u, -16.0 * u );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float dist = length( vPos );
    vec3  dir = vPos / max( dist, 1e-4 ), v = -dir;
    float px = clamp( length( fwidth( dir ) ), 1e-4, 0.01 );
    vec3  cold, warm = skyColours( tintP, cold ), col, eye = vWorld - vPos, foot = stream( 1.0 );
    float end = vPart < 0.5 ? 1e6 : dist, lake = 0.75 + 0.60 * audioSwell;
    vec3  fire = vec3( 1.0, 0.46, 0.15 );
    if ( vPart < 0.5 )
    {
        col = calmed( nebula( dir, warm, cold, px ) * 0.66 );
        float s = ( Ground - eye.y ) / ( dir.y < -1e-5 ? dir.y : -1e-5 );
        if ( dir.y < 0.0 && s < 5200.0 )
        {
            end = s;
            vec3  p = eye + dir * s;
            float f = px * s / max( -dir.y, 1e-3 ), r = length( p.xz - foot.xz );
            // The plain: a slope from noise, craters, lit from the lake.
            vec2  g = p.xz * 0.011;
            float h0 = fbm( vec3( g, 1.0 ), f * 0.011 ), hx = fbm( vec3( g + vec2( 0.10, 0.0 ), 1.0 ), f * 0.011 ),
                  hz = fbm( vec3( g + vec2( 0.0, 0.10 ), 1.0 ), f * 0.011 );
            float fine = fbm( vec3( p.xz * 0.13, 2.0 ), f * 0.13 );
            vec3  nor = normalize( vec3( ( h0 - hx ) * 6.5, 1.0, ( h0 - hz ) * 6.5 ) );
            vec3  L = vec3( foot.x, Ground + 26.0, foot.z ) - p;
            vec3  rock = vec3( 0.20, 0.185, 0.175 ) * ( 0.55 + 0.9 * fine );
            col = rock
                  * ( cold * 0.40 + 0.08
                      + max( dot( nor, normalize( vec3( -0.6, 0.35, 0.5 ) ) ), 0.0 ) * vec3( 0.95, 1.05, 1.30 ) );
            col += rock * fire * 9.0 * lake * max( dot( nor, normalize( L ) ), 0.0 ) / ( 1.0 + dot( L, L ) / 16000.0 );
            // The lake: a dark skin with glowing seams, whole at the shore, open where the stream comes down.
            float shore = 92.0 + 34.0 * ( fbm( vec3( p.xz * 0.030, 6.0 ), f * 0.03 ) - 0.5 ) * 2.0,
                  in_ = smoothstep( shore + 2.0, shore - 3.0, r );
            float seam = abs( fbm( vec3( p.xz * 0.075, 0.02 * sceneTime ), f * 0.075 ) - 0.5 );
            float heat = clamp( smoothstep( 0.055, 0.0, seam ) * ( 0.4 + 0.7 * exp( -r / 40.0 ) )
                                    + 1.3 * exp( -r / 17.0 ) + 0.16,
                                0.0, 1.6 );
            col = mix( col,
                       mix( vec3( 0.55, 0.06, 0.015 ), vec3( 1.0, 0.72, 0.32 ), clamp( heat - 0.35, 0.0, 1.0 ) ) * heat
                           * lake * 1.25,
                       in_ );
            col = mix( col, cold * 0.030, 1.0 - exp( -s / 3200.0 ) );
        }
    }
    else
    {
        bool ship = vPart > 1.5;
        Skin k = ship ? skin( texMeshMaterial2, texMeshMaterialLayers2 )
                      : skin( texMeshMaterial, texMeshMaterialLayers );
        col = k.base * ( cold * 0.22 + 0.06 ) * ( 0.3 + 1.2 * k.shade );
        col += lit( k, v, normalize( vec3( -0.60, 0.55, -0.45 ) ), mix( cold, vec3( 0.62, 0.70, 0.86 ), 0.6 ) * 2.5 );
        col += lampLight( k, v, stream( 0.10 ) - vWorld, 46.0, fire * 3.2 );
        col += lit( k, v, normalize( foot - vWorld ), fire * 1.15 * lake );
        col += k.lamps * organ( vLocal, 12.0 ) * 1.05;
    }
    // The stream: forty pieces of its bow, each a line the ray passes at some distance.
    vec3 glow = vec3( 0.0 );
    for ( int i = 0; i < 40; ++i )
    {
        float u0 = float( i ) / 40.0, s, m, e = bandAt( u0 );
        float off = nearest( dir, stream( u0 ) - eye, stream( u0 + 0.025 ) - eye, s, m ), u = u0 + 0.025 * m;
        vec3  c = mix( vec3( 1.0, 0.88, 0.62 ), vec3( 1.0, 0.34, 0.07 ), smoothstep( 0.0, 0.75, u ) );
        float seen = smoothstep( -4.0, 4.0, end - s + 3.0 ) * step( 0.0, s );
        glow = max( glow, c * seen * 0.15 * ( 0.4 + e ) * exp( -off / ( 7.0 + 12.0 * u ) ) );
        if ( off > 45.0 + 3.0 * px * max( s, 0.0 ) )
            continue; // the clots only where the stream itself is
        // It falls evenly in the root of the depth, so the clots keep their distances along u.
        float clot = fbm( vec3( 34.0 * u - 2.2 * sceneTime, 3.0, 1.0 ), 0.2 ), torn = smoothstep( 0.25, 0.95, u );
        float wide = ( 2.0 + 4.2 * u ) * ( 0.65 + 0.8 * e ) * mix( 1.0, smoothstep( 0.30, 0.66, clot ) * 1.5, torn );
        float w2 = wide * wide + 0.6 * px * px * s * s;
        glow = max( glow, c * seen * ( 1.35 - 0.75 * u ) * ( 0.7 + 0.8 * e ) * wide / sqrt( w2 )
                              * exp( -off * off / max( w2, 1e-3 ) ) );
    }
    col += glow;
    fragColor = vec4( max( col, 0.0 ), 1.0 );
}
