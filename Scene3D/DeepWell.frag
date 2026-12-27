#version 330 core
/*****************************************************************************\
 *                              DeepWell.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  DEEP WELL: a shaft from one side of an asteroid to the other, three kilometres, and somebody has dug it.
 *
 *  Ledge under ledge, on each a ring of lamps, galleries that go off into the rock, pipes, rails; on the rails cages
 * and buckets of ore, some up, some down, all day.  The rock has the marks of the drills on it; the dust hangs in the
 * light.
 *
 *    sceneTime     -> our way down or up, the lifts
 *    audioSpectrum -> the ledges' lamps: every ledge one band, the light runs down the rock as the spectrum does
 *    audioSwell    -> the dust in the light
 *    audioKick     -> the galleries' lamps (light only)
 *
 *  Per entry: viewP 0 down, 1 across by a ledge, 2 up; tintP the hue of the lamps.  Models: Tools/shipyard/nights.py,
 *  mine_shaft (many instances), lift_cages (a kit).
 *
 *  @author René Weller
 */

out vec4 fragColor; ///< The pixel's colour (output).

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

/**  How bright the ring of lamps on a ledge is.
 *
 * @param n  Which ledge, counted upwards. (in)
 *
 * @return
 *   0..1.
 **/
float ledge( float n )
{
    return clamp( 1.5 * audioSpectrumSlow[int( mod( 96.5 - n, 24.0 ) )], 0.0, 1.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float dist = length( vPos );
    vec3  dir = vPos / max( dist, 1e-4 ), v = -dir;
    float px = clamp( length( fwidth( dir ) ), 1e-4, 0.01 );
    vec3  tone = mix( hsv2rgb( vec3( tintP / 6.2831853, 0.50, 1.0 ) ), vec3( 1.0, 0.86, 0.66 ), 0.55 ), col,
          eye = vWorld - vPos;
    vec3  haze = mix( tone, vec3( 0.50, 0.50, 0.52 ), 0.45 ) * ( 0.13 + 0.10 * audioSwell );
    if ( vPart < 0.5 )
        col = mix( stars( dir, px ), haze, 0.55 );
    else
    {
        bool  lift = vPart > 1.5;
        Skin  k = lift ? skin( texMeshMaterial2, texMeshMaterialLayers2 )
                       : skin( texMeshMaterial, texMeshMaterialLayers );
        float stone = lift ? 0.0 : onSheet( vec4( 2304.0, 2944.0, 768.0, 128.0 ) ), foot = px * dist;
        if ( stone > 0.5 )
        {
            // The rock: beds of ore through it, drill marks from top to bottom, broken faces.
            float a = atan( vWorld.x, vWorld.z ) * 26.0, f1 = fbm( vWorld * 0.16, foot * 0.16 ),
                  f2 = fbm( vWorld * 1.1, foot * 1.1 ), f3 = fbm( vWorld * 1.1 + 31.0, foot * 1.1 );
            float bed = fbm( vec3( 1.5, vWorld.y * 0.22 + 5.0 * f1, 3.0 ), foot * 0.22 ), drill = cos( a * 5.2 );
            k.base = mix( vec3( 0.235, 0.215, 0.195 ), vec3( 0.40, 0.30, 0.20 ), smoothstep( 0.46, 0.60, bed ) )
                     * ( 0.55 + 0.9 * f2 );
            k.base *= 1.0 - 0.18 * smoothstep( 0.5, 1.0, drill ) * exp( -foot * 5.0 );
            float vein = smoothstep( 0.035, 0.0, abs( fbm( vWorld * 0.35 + 7.0, foot * 0.35 ) - 0.5 ) )
                         * smoothstep( 0.48, 0.60, f1 );
            k.base = mix( k.base, vec3( 0.62, 0.50, 0.30 ), 0.7 * vein );
            k.n = normalize( k.n + 1.3 * vec3( f2 - 0.5, 0.6 * ( f1 - 0.5 ), f3 - 0.5 ) );
            k.rough = mix( 0.92, 0.35, vein );
            k.metal = 0.6 * vein;
        }
        // Light comes from the rings of lamps over and under the place; they stand twelve units from each other.
        float r = length( vWorld.xz ), y = vWorld.y / 12.0 - 0.5, below_ = floor( y ), fr = y - below_;
        vec3  in_ = vec3( -vWorld.x, 0.0, -vWorld.z ) / max( r, 1.0 );
        float e0 = 0.55 + 1.5 * ledge( below_ ), e1 = 0.55 + 1.5 * ledge( float( int( below_ ) + 1 ) ), d0 = fr * 12.0,
              d1 = 12.0 - d0;
        col = k.base * ( haze * 1.8 + 0.05 ) * ( 0.3 + 1.2 * k.shade );
        col += lit( k, v, normalize( in_ * 3.0 - vec3( 0.0, d0, 0.0 ) ), tone * e0 * 2.7 / ( 1.0 + d0 * d0 / 14.0 ) );
        col += lit( k, v, normalize( in_ * 3.0 + vec3( 0.0, d1, 0.0 ) ), tone * e1 * 3.2 / ( 1.0 + d1 * d1 / 20.0 ) );
        col += lampLight( k, v, eye - vWorld, 16.0, vec3( 0.86, 0.92, 1.0 ) * 0.7 );
        col += k.lamps * ( lift ? 1.1 : 0.55 + 0.7 * mix( ledge( below_ ), ledge( float( int( below_ ) + 1 ) ), fr ) );
        col = mix( col, haze, 1.0 - exp( -dist * dist / ( 21000.0 + 110.0 * dist ) ) );
    }
    fragColor = vec4( max( col, 0.0 ), 1.0 );
}
