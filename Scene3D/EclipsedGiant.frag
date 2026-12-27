#version 330 core
/*****************************************************************************\
 *                              EclipsedGiant.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ECLIPSED GIANT: a ringed giant stands before its own sun, and a station lies in the shadow with all its windows lit.
 *
 *  The sun is behind the globe, so everything that is thin glows: the air along the limb, a hair of light all the way
 *  round, and the rings, which let the light through.  Station and ships are black shapes with lamps until the sun
 * creeps out from behind the limb and touches them.
 *
 *    sceneTime     -> the sun's way out from behind the limb, the ship, the station's turning
 *    audioSpectrum -> the rings: the lows on the innermost, the highs on the outermost ringlets; the decks (light only)
 *    audioSwell    -> the glow round the limb (light only)
 *    audioKick     -> the decks (light only)
 *
 *  Per entry: viewP 0 the station before the rings, 1 along with the ship, 2 beside the wheel; tintP the hue of the
 * rings.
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

const vec3  Giant = vec3( 0.2653, 0.1042, 0.9585 ); ///< Direction to the giant's middle.
const float Wide = 0.36;                            ///< Its radius at a distance of one.
const vec3  Axis = vec3( 0.2822, 0.9063, -0.3148 ); ///< The axis of globe and rings.

/**  Direction to the sun: it starts behind the globe and comes out over the limb after half a minute.
 *
 * @param off  How far it stands from the globe's middle, in radii. (out)
 *
 * @return
 *   The direction (unit).
 **/
vec3 sunAt( out float off )
{
    off = 0.88 + 0.0040 * sceneTime;
    vec3 e = normalize( cross( normalize( vec3( -0.62, 0.78, 0.0 ) ), Giant ) );
    return normalize( Giant + e * off * Wide );
}

/**  The rings with the sun behind them.
 *
 * @param d   View direction (unit). (in)
 * @param s   Direction to the sun (unit). (in)
 * @param px  Width of a pixel in radians. (in)
 *
 * @return
 *   Their light (rgb) and how much they hide (a).
 **/
vec4 litRings( vec3 d, vec3 s, float px )
{
    float k = dot( d, Axis ), t = dot( Giant, Axis ) / ( abs( k ) < 1e-4 ? 1e-4 : k );
    if ( t < 0.0 )
        return vec4( 0.0 );
    vec3  q = d * t - Giant;
    float r = length( q ) / Wide, f = px * t / ( Wide * max( abs( k ), 0.02 ) );
    float b = dot( d, Giant );
    if ( 1.0 - b * b < Wide * Wide && t > b ) // behind the globe
        return vec4( 0.0 );
    float a = smoothstep( 1.26, 1.31, r ) * ( 1.0 - smoothstep( 2.52, 2.62, r ) );
    a *= 1.0 - 0.94 * smoothstep( 1.985, 1.995, r ) * ( 1.0 - smoothstep( 2.075, 2.085, r ) );
    a *= 1.0 - 0.80 * smoothstep( 2.395, 2.40, r ) * ( 1.0 - smoothstep( 2.42, 2.425, r ) );
    float fine = fbm( vec3( r * 36.0, 3.0, 7.0 ), f * 36.0 ), broad = fbm( vec3( r * 6.5, 11.0, 2.0 ), f * 6.5 );
    a *= 0.22 + 0.78 * smoothstep( 0.30, 0.62, broad ) * ( 0.55 + 0.9 * fine );
    float along = dot( q, s ), side = length( q - s * along ) / Wide;
    float shadow = 1.0 - ( 1.0 - smoothstep( 0.93, 1.05, side ) ) * step( along, 0.0 );
    float fore = pow( max( dot( d, s ), 0.0 ), 9.0 ), close = pow( max( dot( d, s ), 0.0 ), 60.0 );
    float e = bandAt( ( r - 1.28 ) / 1.30 );
    vec3  warm = hsv2rgb( vec3( tintP / 6.2831853, 0.42, 1.0 ) ), pale = vec3( 0.80, 0.88, 1.0 );
    vec3  col = mix( pale, warm, smoothstep( 0.32, 0.66, broad ) ) * ( 0.26 + 0.85 * fore + 1.10 * close );
    return vec4( col * a * ( 0.02 + 0.98 * shadow ) * ( 0.62 + 1.25 * e ), 0.75 * a );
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
    float free, b = dot( d, Giant ), off = sqrt( max( 1.0 - b * b, 0.0 ) );
    vec3  s = sunAt( free ), foot = normalize( d * b - Giant + 1e-6 ), e = normalize( s - Giant * dot( s, Giant ) );
    float cover = ( 1.0 - smoothstep( Wide - px, Wide + px, off ) ) * step( 0.0, b ),
          out_ = smoothstep( 0.985, 1.035, free );
    vec3  warm = hsv2rgb( vec3( tintP / 6.2831853, 0.62, 1.0 ) );
    // the night side: bands that the rings' light just lets one guess
    vec3  n = normalize( foot * min( off / Wide, 1.0 ) - d * sqrt( max( 1.0 - off * off / ( Wide * Wide ), 0.0 ) ) );
    float lat = dot( n, Axis );
    float band = fbm( vec3( lat * 15.0, 0.6 * n.x + 0.004 * time, 2.0 ), px * 40.0 );
    vec3  col = mix( stars( d, px ), warm * 0.050 * ( 0.4 + 1.2 * band ) * ( 0.7 + 0.6 * audioSwell ), cover );
    // the limb: a hair of light round the globe, a blaze where the sun is near
    float at = max( dot( foot, e ), 0.0 ), hair = 0.0075 * Wide + px;
    float glow = exp( -abs( off - Wide ) / hair ) + 0.30 * exp( -abs( off - Wide ) / ( 6.0 * hair ) );
    float blaze = 0.34 + 0.60 * pow( at, 4.0 ) + 1.7 * pow( at, 40.0 );
    col += mix( warm, vec3( 1.0, 0.93, 0.80 ), pow( at, 10.0 ) ) * glow * blaze * step( 0.0, b )
           * ( 0.75 + 0.45 * audioSwell );
    vec4 g = litRings( d, s, px );
    col = col * ( 1.0 - g.a ) + g.rgb;
    float ang = length( d - s );
    col += vec3( 1.0, 0.88, 0.70 )
           * ( ( 0.30 + 0.45 * out_ ) * exp( -11.0 * ang ) * ( 1.0 - 0.55 * cover )
               + out_ * ( 0.85 * exp( -70.0 * ang ) + 2.2 * smoothstep( 0.0125, 0.0105, ang ) * ( 1.0 - cover ) ) );
    return col;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float dist = length( vPos );
    vec3  dir = vPos / max( dist, 1e-4 ), v = -dir, col;
    float px = clamp( length( fwidth( dir ) ), 1e-4, 0.01 );
    if ( vPart < 0.5 )
        col = backdrop( dir, px );
    else
    {
        Skin  k = vPart > 1.5 ? skin( texMeshMaterial2, texMeshMaterialLayers2 )
                              : skin( texMeshMaterial, texMeshMaterialLayers );
        float off;
        vec3  s = sunAt( off ), warm = hsv2rgb( vec3( tintP / 6.2831853, 0.45, 1.0 ) );
        float free = smoothstep( 0.97, 1.06, off );
        float run = onSheet( vec4( 2688.0, 2560.0, 384.0, 384.0 ) ),
              drive = onSheet( vec4( 2304.0, 2560.0, 384.0, 384.0 ) );
        col = k.base * ( vec3( 0.055, 0.062, 0.085 ) + warm * 0.060 ) * ( 0.35 + 1.4 * k.shade );
        // what comes from the glowing rings, from the limb, and at last from the sun
        col += lit( k, v, normalize( Giant * 0.8 + Axis * 0.6 ), warm * ( 0.95 + 0.40 * audioSwell ) );
        col += lit( k, v, normalize( vec3( -0.58, 0.42, -0.70 ) ), vec3( 0.50, 0.62, 0.90 ) * 0.42 ); // the stars' side
        col += lit( k, v, s, mix( vec3( 1.1, 0.52, 0.24 ), vec3( 3.2, 2.9, 2.5 ), free ) );
        col += k.lamps * organ( vLocal, vPart > 1.5 ? 11.0 : 14.0 )
               * ( 2.5 + 0.5 * audioSwell + run * 0.9 + 0.8 * drive );
    }
    fragColor = vec4( max( col, 0.0 ), 1.0 );
}
