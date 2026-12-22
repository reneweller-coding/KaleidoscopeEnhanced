#version 330 core
/*****************************************************************************\
 *                             CometHarvest.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  COMET HARVEST: rigs on a comet's back, a carrier taking on water, and the ice going up in fans of light.
 *
 *  Three kilometres of dirty ice near its sun.  Where the light falls it boils off in jets that lean the way the
 * nucleus turns; the tail streams away behind.  On the dark side the rigs work under their lamps, and a carrier lies
 * over them.
 *
 *    sceneTime     -> the nucleus' turning, the jets' drift, the camera's slow way past
 *    audioSpectrum -> the rigs' lamps and the carrier's decks; each jet follows a band of its own (light only)
 *    audioSwell    -> jets and tail (light only)
 *    audioKick     -> the running lights (light only)
 *
 *  Per entry: viewP 0 the whole comet, 1 low over the rigs; tintP the gas' hue.  Models: Tools/shipyard/works.py, comet
 *  (3200 metres are one unit) and a carrier.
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

in vec2  vUV;     ///< Material texture coordinate.
in vec3  vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
in vec3  vPos;    ///< Position relative to the camera, along the world's axes.
in vec3  vLocal;  ///< Position in the model's own frame.
in float vPart;   ///< 0 the sky, 1 the first model, 2 the second.
in vec3  vEye;    ///< The camera's place in the world.
in float vTurn;   ///< How far the nucleus has turned (radians).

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

const vec3 Sun = vec3( -0.780, 0.300, 0.550 ); ///< Direction to the sun (unit).

/**  Roughens the nucleus: lumps, scarps and pits where the model has only its large shapes.
 *
 * @param n     The surface's normal, turned with the nucleus. (in,out)
 * @param q     Position in the nucleus' own frame. (in)
 * @param foot  Width of a pixel in that frame. (in)
 *
 * @return
 *   How bright its ground is there: dark dust in the hollows, paler ice on the edges.
 **/
float rough( inout vec3 n, vec3 q, float foot )
{
    float ca = cos( vTurn ), sa = sin( vTurn );
    n = normalize( vNormal );
    vec3        m = vec3( ca * n.x - sa * n.z, n.y, ca * n.z + sa * n.x );
    const float K = 26.0, E = 0.0035;
    float       h = fbm( q * K, foot * K );
    vec3 g = vec3( fbm( ( q + vec3( E, 0.0, 0.0 ) ) * K, foot * K ), fbm( ( q + vec3( 0.0, E, 0.0 ) ) * K, foot * K ),
                   fbm( ( q + vec3( 0.0, 0.0, E ) ) * K, foot * K ) )
             - h;
    m = normalize( m - ( g - m * dot( g, m ) ) * 9.0 );
    n = vec3( ca * m.x + sa * m.z, m.y, ca * m.z - sa * m.x );
    return 0.45 + 1.25 * smoothstep( 0.30, 0.72, h );
}

/**  The gas along a ray: seven jets off the lit side and the thin shell round the nucleus.
 *
 * @param d     View direction (unit). (in)
 * @param px    Width of a pixel in radians. (in)
 * @param dist  Where the ray ends. (in)
 *
 * @return
 *   Its light.
 **/
vec3 gas( vec3 d, float px, float dist )
{
    vec3  sum = vec3( 0.0 ), s = normalize( Sun );
    float hue = tintP / 6.2831853;
    for ( int i = 0; i < 7; ++i )
    {
        float k = float( i );
        vec3 o = normalize( s + 0.75 * vec3( sin( 2.4 * k + 1.0 ), cos( 1.7 * k ), sin( 3.1 * k + 0.5 ) ) ); // where it
                                                                                                             // stands
        float ca = cos( vTurn ), sa = sin( vTurn );
        vec3  body = vec3( ca * o.x - sa * o.z, o.y, ca * o.z + sa * o.x ) / vec3( 42.0, 25.0, 26.0 ); // out of the
                                                                                                       // nucleus' long
                                                                                                       // body
        vec3 foot = o * ( 0.93 / length( body ) );
        vec3 ax = normalize(
            o + 0.22 * vec3( cos( 0.05 * time + k ), 0.25 * sin( 0.07 * time + 2.0 * k ), sin( 0.05 * time + k ) ) );
        // the nearest approach of the ray and the jet's axis
        vec3  a = foot - vEye;
        float de = dot( d, ax ), da = dot( d, a ), ea = dot( ax, a );
        float u = clamp( ( de * da - ea ) / max( 1.0 - de * de, 1e-3 ), 0.0, 78.0 );
        vec3  c = a + ax * u;
        float z = dot( c, d ), off = length( c - d * z ), wide = 1.6 + 0.26 * u;
        float seen = smoothstep( 0.0, 12.0, z ) * smoothstep( -6.0, 6.0, dist - z );
        float thread = fbm( 0.16 * ( c - d * z ) + 3.0 * k + ax * ( 0.10 * u - 0.32 * time ), 0.0 );
        float band = clamp( 1.6 * audioSpectrumSlow[2 + 3 * i], 0.0, 1.0 );
        float g = exp( -off * off / ( wide * wide ) ) * exp( -u / 26.0 ) * smoothstep( 0.0, 3.0, u )
                  * ( 0.35 + 1.3 * thread );
        sum += mix( vec3( 1.0, 0.95, 0.88 ), hsv2rgb( vec3( hue, 0.55, 1.0 ) ), smoothstep( 0.0, 40.0, u ) ) * g * seen
               * ( 0.32 + 0.50 * band + 0.24 * audioSwell + 0.24 * audioKick );
    }
    float b = dot( -vEye, d ), r = length( -vEye - d * b ); // the coma: the nearer the nucleus the denser
    float veil = 0.25 * exp( -r / 38.0 ) * mix( 0.45, 1.0, smoothstep( -30.0, 60.0, dist - b ) );
    return sum + hsv2rgb( vec3( hue, 0.50, 1.0 ) ) * veil * ( 0.50 + 0.42 * audioSwell + 0.24 * audioKick );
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
    vec3  s = normalize( Sun ), away = -s;
    float hue = tintP / 6.2831853, a = max( dot( d, s ), 0.0 );
    vec3  col = stars( d, px );
    // The tails: from the nucleus away from the sun, the straight one of gas, the broad bent one of dust.
    vec3  c = normalize( -vEye ), side = normalize( away - c * dot( away, c ) ), across = cross( c, side );
    vec2  q = vec2( dot( d, side ), dot( d, across ) ) / max( dot( d, c ), 0.08 );
    float x = max( q.x, 0.0 ), front = smoothstep( 0.08, 0.3, dot( d, c ) ) * smoothstep( -0.10, 0.12, q.x );
    float ray = fbm( vec3( 1.6 * x - 0.03 * time, 13.0 * q.y / ( 0.25 + x ), 1.0 ), 0.0 );
    float ion = exp( -pow( q.y / ( 0.07 + 0.13 * x ), 2.0 ) ) * ( 0.35 + 1.1 * ray );
    float bent = q.y + 0.22 * x * x;
    float dust = exp( -pow( bent / ( 0.12 + 0.36 * x ), 2.0 ) )
                 * ( 0.6 + 0.7 * fbm( vec3( 2.2 * x - 0.012 * time, 5.0 * bent, 7.0 ), 0.0 ) );
    col += ( hsv2rgb( vec3( hue, 0.62, 1.0 ) ) * ion * 0.55 * exp( -0.55 * x )
             + vec3( 1.0, 0.86, 0.66 ) * dust * 0.30 * exp( -0.8 * x ) )
           * front * ( 0.65 + 0.42 * audioSwell + 0.24 * audioKick );
    return col + vec3( 1.0, 0.94, 0.84 ) * ( 7.0 * pow( a, 7000.0 ) + 0.55 * pow( a, 90.0 ) + 0.16 * pow( a, 8.0 ) );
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
        Skin  k = vPart > 1.5 ? skin( texMeshMaterial2, texMeshMaterialLayers2 )
                              : skin( texMeshMaterial, texMeshMaterialLayers );
        vec3  s = normalize( Sun ), gasLight = hsv2rgb( vec3( tintP / 6.2831853, 0.40, 1.0 ) );
        float ground = vPart > 1.5 ? 0.0 : onSheet( vec4( 2304.0, 2944.0, 768.0, 128.0 ) );
        if ( ground > 0.5 )
            k.base *= rough( k.n, vLocal, px * dist / 120.0 );
        col = k.base * ( vec3( 0.10, 0.11, 0.14 ) + gasLight * 0.16 * ( 0.7 + 0.6 * audioSwell ) )
              * ( 0.35 + 1.4 * k.shade );
        col += lit( k, v, s, vec3( 3.6, 3.4, 3.1 ) )
               + lit( k, v, normalize( vec3( 0.55, 0.45, -0.70 ) ), gasLight * 1.0 );
        float run = onSheet( vec4( 2688.0, 2560.0, 384.0, 384.0 ) ),
              drive = onSheet( vec4( 2304.0, 2560.0, 384.0, 384.0 ) );
        if ( vPart > 1.5 )
            col += k.lamps * organ( vLocal, 14.0 )
                   * ( 1.5 + 0.4 * audioSwell + run * ( 0.8 + 0.6 * audioKick ) + drive );
        else
        {
            float frost = smoothstep( 0.46, 0.66, fbm( vLocal * 22.0, 22.0 * px * dist / 120.0 ) ) * ground; // clean
                                                                                                             // ice in
                                                                                                             // the dirt
            col += frost * lit( k, v, s, vec3( 2.6, 2.9, 3.2 ) );
            col += k.lamps * organ( vLocal, 9.0 ) * ( 2.0 + 0.5 * audioSwell + 0.6 * run * audioKick );
        }
    }
    col += gas( dir, px, vPart < 0.5 ? 1e4 : dist );
    fragColor = vec4( max( col, 0.0 ), 1.0 );
}
