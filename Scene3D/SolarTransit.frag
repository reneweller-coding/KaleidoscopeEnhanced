#version 330 core
/*****************************************************************************\
 *                             SolarTransit.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SOLAR TRANSIT: a station and a ship crossing the face of their sun, seen through a long glass.
 *
 *  The disc fills half the sky and boils: cells of light, dark spots with their fringes, arches of fire over the limb.
 *  Before it, black against the light and rimmed with it, a station turns and a freighter goes by.
 *
 *    sceneTime     -> the crossing (a constant pace), the boiling, the arches' slow dance
 *    audioSpectrum -> the lit decks on the dark side (light only)
 *    audioSwell    -> the disc, the corona (light only)
 *    audioKick     -> the running lights, a little of the corona (light only)
 *
 *  Per entry: tintP the star's hue (0 a deep orange one, about 0.6 a yellow, 3.7 a blue), viewP 0 the disc's middle, 1
 * its limb; sizeP the craft's size.  Models: a station and a ship (Tools/shipyard).
 *
 *  @author René Weller
 */

out vec4 fragColor; ///< The pixel's colour (output).

uniform float          time;                   ///< Seconds since this activation, plus a rolled start (see sceneTime).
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

/**  Where the star stands.
 *
 * @return
 *   The direction to its middle (unit).
 **/
vec3 star()
{
    return normalize( viewP > 0.5 ? vec3( 0.34, -0.36, 1.0 ) : vec3( 0.03, 0.02, 1.0 ) );
}

/**  The star's colour for a brightness: from its dark spots to its white cells.
 *
 * @param x  The brightness, 0..1. (in)
 *
 * @return
 *   The colour.
 **/
vec3 heat( float x )
{
    vec3 hot = hsv2rgb( vec3( tintP / 6.2831853 + 0.085, 0.42, 1.0 ) ),
         dull = hsv2rgb( vec3( tintP / 6.2831853 + 0.015, 0.92, 1.0 ) );
    return mix( dull * 0.10, dull * 0.85, smoothstep( 0.0, 0.45, x ) )
           + ( hot * 1.55 - dull * 0.75 ) * smoothstep( 0.35, 1.0, x );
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
    vec3  c = star(), side = normalize( cross( vec3( 0.0, 1.0, 0.0 ), c ) ), top = cross( c, side );
    float sr = viewP > 0.5 ? 0.46 : 0.36; // sine of its angular radius
    float b = dot( d, c ), off = sqrt( max( 1.0 - b * b, 0.0 ) ) + ( 1.0 - step( 0.0, b ) ) * 2.0;
    float edge = off / sr, disc = 1.0 - smoothstep( 1.0 - 1.5 * px / sr, 1.0 + 1.5 * px / sr, edge );
    float ang = atan( dot( d, top ), dot( d, side ) );
    float swell = 0.74 + 0.30 * audioSwell;
    vec2  e = vec2( cos( ang ), sin( ang ) );
    // the corona: streamers that lean and breathe, no two alike
    float ray = fbm( vec3( e * 2.2, 0.018 * time ), 0.0 ),
          fine = fbm( vec3( e * 9.0, 5.0 + 0.03 * time - 0.6 * edge ), 0.0 );
    float up = max( edge - 1.0, 0.0 );
    vec3  col = stars( d, px ) * smoothstep( 0.2, 1.6, up );
    col += heat( 0.55 ) * ( 0.62 * exp( -up * ( 5.5 - 5.0 * ray ) ) * ( 0.45 + 1.0 * fine ) + 0.10 * exp( -up * 1.1 ) )
           * swell * ( 1.0 + 0.14 * audioKick );
    // arches over the limb: loops of a folded noise, standing where the field is strong
    float where = smoothstep( 0.50, 0.68, fbm( vec3( e * 3.1, 9.0 + 0.010 * time ), 0.0 ) );
    float arc = fbm( vec3( e * 17.0, 7.0 * up - 0.05 * time ), px * 17.0 / sr );
    float loop_ = exp( -pow( ( arc - 0.5 ) / 0.055, 2.0 ) ) * exp( -up * 11.0 ) * where;
    col += heat( 0.42 ) * loop_ * 1.5 * swell;
    if ( disc > 0.0 )
    {
        float z = sqrt( max( 1.0 - edge * edge, 0.0 ) );
        vec3  n = ( ( d - c * b ) / sr ) + -c * z;
        float a = 0.012 * time, ca = cos( a ), sa = sin( a );
        vec3  g = vec3( ca * n.x + sa * n.z, n.y, ca * n.z - sa * n.x );
        float foot = px / ( sr * max( z, 0.06 ) );
        vec3  w = vec3( fbm( g * 5.0 + vec3( 0.0, 0.0, 0.020 * time ), foot * 5.0 ),
                        fbm( g * 5.0 + vec3( 4.7, 0.0, -0.017 * time ), foot * 5.0 ), 0.5 )
                  - 0.5;
        float broad = fbm( g * 3.0 + 1.2 * w + vec3( 0.0, 0.012 * time, 0.0 ), foot * 3.0 );
        float cell = fbm( g * 30.0 + 5.0 * w + vec3( 0.0, 0.10 * time, 0.0 ), foot * 30.0 );
        float vein = 1.0 - abs( 2.0 * fbm( g * 12.0 + 4.0 * w + vec3( 0.0, 0.0, 0.05 * time ), foot * 12.0 ) - 1.0 );
        float x = 0.32 + 0.62 * broad + 0.55 * ( cell - 0.5 ) + 0.30 * ( pow( vein, 5.0 ) - 0.2 );
        // spots: in two belts, a dark middle in a fringe
        float belt = exp( -pow( ( abs( g.y ) - 0.32 ) / 0.16, 2.0 ) );
        float spot = fbm( g * 7.0 + 0.5 * w + 31.0, foot * 7.0 ) * belt;
        x -= 0.55 * smoothstep( 0.52, 0.60, spot ) + 0.35 * smoothstep( 0.60, 0.66, spot );
        x *= 0.34 + 0.66 * pow( z, 0.55 ); // the limb is darker
        col = mix( col, heat( clamp( x, 0.0, 1.0 ) ) * ( 0.76 + 0.28 * audioSwell + 0.08 * audioKick ), disc );
    }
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
        vec3  l = star(), tone = heat( 0.75 );
        float graze = pow( 1.0 - max( dot( k.n, v ), 0.0 ), 3.0 );
        col = k.base * tone * 0.10 * ( 0.35 + 1.4 * k.shade ) * ( 0.6 + 0.4 * k.n.y );
        col += lit( k, v, normalize( l + vec3( 0.0, 0.42, -0.42 ) ), tone * 1.5 )
               + lit( k, v, normalize( l + vec3( -0.55, 0.0, -0.45 ) ), tone * 1.2 );
        col += k.base * tone * graze * 1.7 * ( 0.7 + 0.5 * audioSwell ); // the light that comes round the edges
        float run = onSheet( vec4( 2688.0, 2560.0, 384.0, 384.0 ) ),
              drive = onSheet( vec4( 2304.0, 2560.0, 384.0, 384.0 ) );
        col += k.lamps * ( 1.5 + 0.5 * audioSwell + run * ( 0.9 + 0.7 * audioKick ) + drive );
        col += tone * 0.035 * ( 0.7 + 0.5 * audioSwell ); // the glass scatters a little
    }
    fragColor = vec4( max( col, 0.0 ), 1.0 );
}
