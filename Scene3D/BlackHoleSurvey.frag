#version 330 core
/*****************************************************************************\
 *                            BlackHoleSurvey.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  BLACK HOLE SURVEY: a survey ship at her station, and the disc whose far side stands above the hole.
 *
 *  The light of the disc is bent: what lies behind the hole is seen over it and under it, and a thin ring runs round
 * the shadow itself.  One half comes towards us and is brighter, the other goes away.  Before it lies the survey ship
 * with her booms out; a smaller craft goes down on a long fall and never quite arrives.
 *
 *    sceneTime     -> the disc's turning, our way in and round it: the stars move behind the lens
 *    audioSpectrum -> the ship's windows; the rings of the disc hear a band each (light only)
 *    audioSwell    -> the disc (light only)
 *    audioKick     -> the running lights, the disc's inner edge (light only)
 *
 *  Per entry: tintP the disc's hue, viewP 0 low over the disc, 1 higher; sizeP the ships' size.  The rays are followed
 *  through the bent space step by step (Schwarzschild, 72 steps).  Models: two ships (Tools/shipyard).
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
uniform float viewP; ///< Which of the scene's camera places (see the file description of the .frag).

in vec2  vUV;     ///< Material texture coordinate.
in vec3  vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
in vec3  vPos;    ///< Position relative to the camera, along the world's axes.
in vec3  vLocal;  ///< Position in the model's own frame.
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

/**  The disc's light at a place in its plane.
 *
 * @param q   The place, in radii of the horizon. (in)
 * @param d   The ray's direction there (unit). (in)
 * @param px  Width of a pixel there, in the same units. (in)
 *
 * @return
 *   Its light (rgb) and how much it hides (a).
 **/
vec4 disc( vec3 q, vec3 d, float px )
{
    float r = length( q.xz );
    float in_ = smoothstep( 2.55, 3.05, r ) * ( 1.0 - smoothstep( 9.0, 13.5, r ) );
    if ( in_ <= 0.0 )
        return vec4( 0.0 );
    // The inside laps the outside.  Two copies of the pattern, each wound up for a while and then let go unseen.
    float ang = atan( q.z, q.x ), v = 1.9 / pow( r, 1.5 ), n = 0.0, turn = time / 26.0;
    for ( int i = 0; i < 2; ++i )
    {
        float ph = fract( turn + 0.5 * float( i ) ), a = ang - v * 26.0 * ( ph - 0.5 ) - 0.12 * time;
        vec3  p = vec3( cos( a ) * r, 3.0 * float( i ), sin( a ) * r );
        float s = 0.55 * fbm( vec3( p.x * 0.55, 1.7 * r + p.y, p.z * 0.55 ), 1.7 * px )
                  + 0.45 * fbm( vec3( p.x * 0.35, 5.5 * r + p.y, p.z * 0.35 ), 5.5 * px );
        n += s * ( 0.5 - 0.5 * cos( 6.2831853 * ph ) );
    }
    int   band = clamp( int( ( r - 3.0 ) * 2.4 ), 0, 23 );
    float hear = clamp(
        1.6 * mix( audioSpectrumSlow[band], audioSpectrumSlow[band + 1], fract( max( ( r - 3.0 ) * 2.4, 0.0 ) ) ), 0.0,
        1.0 );
    // moving matter: brighter and bluer where it comes towards us
    vec3  way = vec3( -q.z, 0.0, q.x ) / r;
    float beta = 0.52 / sqrt( max( r - 1.0, 0.5 ) ) * 1.35, shift = 1.0 / ( 1.0 + beta * dot( way, d ) );
    float hot = pow( 3.0 / r, 1.35 ) * shift;
    float hue = tintP / 6.2831853;
    vec3  tone = mix( hsv2rgb( vec3( hue - 0.03, 0.90, 0.75 ) ), hsv2rgb( vec3( hue + 0.05, 0.42, 1.0 ) ),
                      smoothstep( 0.20, 0.95, hot ) );
    float body = smoothstep( 0.22, 0.72, n );
    float glow = ( 0.10 + 1.25 * body ) * hot * shift * shift
                 * ( 0.56 + 0.62 * hear + 0.28 * audioSwell + 0.26 * audioKick );
    glow += 0.5 * exp( -pow( ( r - 3.15 ) / 0.22, 2.0 ) ) * shift * shift * ( 0.8 + 0.4 * audioKick );
    return vec4( tone * glow * 1.35, 0.35 + 0.55 * body ) * vec4( vec3( in_ ), in_ );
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
    // The hole's own frame: its disc lies in y = 0; we come in from 25 radii towards 16 and rise a little over it.
    float come = sceneTime / ( sceneTime + 45.0 ), away = 25.0 - 9.0 * come;
    float lift = ( viewP > 0.5 ? 0.24 : 0.085 ) + 0.10 * come + 0.018 * sin( 0.04 * time ), c = cos( lift ),
          s = sin( lift );
    vec3  p = vec3( 0.0, away * s, -away * c ), dir = vec3( d.x, d.y * c - d.z * s, d.z * c + d.y * s );
    vec3  col = vec3( 0.0 );
    float left = 1.0, h2 = dot( cross( p, dir ), cross( p, dir ) ), gone = 0.0;
    vec3  v = dir;
    float far = 0.0, met = 0.0, rim = smoothstep( 1.0, 5.0, abs( sqrt( h2 ) - 2.598 ) / ( away * px ) ); // rays that
                                                                                                         // wind round
                                                                                                         // it: thinner
                                                                                                         // than a pixel
    for ( int i = 0; i < 72; ++i )
    {
        float r2 = dot( p, p ), r = sqrt( r2 );
        if ( r < 1.02 )
        {
            gone = 1.0;
            break;
        }
        if ( r > 26.0 && dot( p, v ) > 0.0 )
            break;
        float ds = clamp( 0.115 * r, 0.05, 1.6 );
        vec3  a = -1.5 * h2 * p / ( r2 * r2 * r );
        vec3  m = p + v * ds * 0.5; // half a step, then the whole one from there
        float mr2 = dot( m, m );
        vec3  vm = v + a * ds * 0.5, am = -1.5 * h2 * m / ( mr2 * mr2 * sqrt( mr2 ) );
        vec3  q = p + vm * ds;
        if ( q.y * p.y < 0.0 )
        {
            vec3  x = mix( p, q, p.y / ( p.y - q.y ) );
            float at = far + ds;
            vec4  l = disc( x, normalize( vm ), px * at / max( abs( normalize( vm ).y ), 0.06 ) );
            l *= met < 0.5 ? 1.0 : met < 1.5 ? rim
                                             : 0.0;
            met += 1.0;
            col += left * l.rgb;
            left *= 1.0 - l.a;
        }
        v += am * ds;
        p = q;
        far += ds;
    }
    if ( gone < 0.5 && left > 0.01 )
    {
        vec3  o = normalize( v );
        float round_ = 0.020 * sceneTime; // we go round it: the sky moves behind the lens
        o.xz = mat2( cos( round_ ), -sin( round_ ), sin( round_ ), cos( round_ ) ) * o.xz;
        col += left * stars( vec3( o.x, o.y * c + o.z * s, o.z * c - o.y * s ), px );
    }
    float off = length( cross( d, vec3( 0.0, 0.0, 1.0 ) ) ); // the glow of all of it in the glass
    col += hsv2rgb( vec3( tintP / 6.2831853, 0.75, 1.0 ) ) * ( 0.05 * exp( -off * 3.4 ) ) * ( 0.7 + 0.6 * audioSwell );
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
        Skin k = vPart > 1.5 ? skin( texMeshMaterial2, texMeshMaterialLayers2 )
                             : skin( texMeshMaterial, texMeshMaterialLayers );
        k.lamps *= organ( vLocal, 14.0 );
        vec3  tone = hsv2rgb( vec3( tintP / 6.2831853 + 0.03, 0.50, 1.0 ) );
        vec3  l = normalize( vec3( -0.10, 0.10, 1.0 ) ); // the disc stands behind them, wide and low
        float graze = pow( 1.0 - max( dot( k.n, v ), 0.0 ), 3.0 );
        col = k.base * ( vec3( 0.080, 0.088, 0.115 ) + tone * 0.05 ) * ( 0.35 + 1.4 * k.shade );
        col += lit( k, v, normalize( vec3( -0.80, 0.18, 0.45 ) ), tone * 2.2 )
               + lit( k, v, normalize( vec3( 0.75, 0.22, 0.50 ) ), tone * 1.3 );
        col += lit( k, v, normalize( vec3( -0.35, 0.75, -0.55 ) ), vec3( 0.55, 0.62, 0.80 ) );
        col += k.base * tone * graze * max( dot( -v, l ), 0.0 ) * ( 0.8 + 0.6 * audioSwell );
        float run = onSheet( vec4( 2688.0, 2560.0, 384.0, 384.0 ) ),
              drive = onSheet( vec4( 2304.0, 2560.0, 384.0, 384.0 ) );
        col += k.lamps * ( 1.6 + 0.4 * audioSwell + run * ( 0.9 + 0.7 * audioKick ) + drive );
    }
    fragColor = vec4( max( col, 0.0 ), 1.0 );
}
