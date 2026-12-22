#version 330 core
/*****************************************************************************\
 *                            NavigationLight.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  NAVIGATION LIGHT: a lighthouse where three lanes cross in a bank of dust.
 *
 *  Two beams go round, slowly, and where they pass the dust lights up, and the ships in it, one after the other, and
 * are gone again.  The keepers' windows, the lens with its ribs, a long mast with stores and aerials, and the reactor's
 * fins far below.
 *
 *  The beams are worked out for every ray: how near it passes the beam's middle line, and how thick the dust stands
 * there.
 *
 *    sceneTime     -> the light's turning (one round in some thirty seconds), the ships' way, the camera's
 *    audioSpectrum -> the windows; grain by grain the dust in the beams (light only)
 *    audioSwell    -> the beams, the dust bank (light only)
 *    audioKick     -> the lens (light only)
 *
 *  Per entry: viewP 0 the tower against the bank, 1 up from its foot, 2 from the gallery's height; tintP the bank's
 * hue; sizeP the ships' size.  Models: Tools/shipyard/wonders.py, beacon, and a ship as often as the entry's instances.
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

const vec3 Lens = vec3( 0.0, 49.0, 0.0 ); ///< The light's place in the world (LENS in Tools/shipyard/wonders.py, at 160
                                          ///< units to the frame).

/**  The direction of the first beam; the second goes the other way.
 *
 * @return
 *   The direction (unit).
 **/
vec3 beam()
{
    float a = 0.21 * time;
    return vec3( cos( a ), 0.0, sin( a ) );
}

/**  The light of the two beams in the dust along a ray.
 *
 * @param d     The ray's direction (unit). (in)
 * @param dist  How far it goes before it meets something. (in)
 * @param px    Width of a pixel in radians. (in)
 *
 * @return
 *   How much light comes from them.
 **/
float beams( vec3 d, float dist, float px )
{
    vec3  b = beam(), o = vEye - Lens;
    float c = dot( d, b ), sq = max( 1.0 - c * c, 1e-4 ), dd = dot( d, o ), e = dot( b, o );
    float sum = 0.0;
    float s = clamp( ( c * e - dd ) / sq, 0.0, dist ); // the ray's place nearest to the beams' line
    vec3  q = o + d * s;
    float u = dot( q, b ), off = length( q - b * u );
    float w = 1.6 + 0.052 * abs( u ); // a beam widens as it goes
    float core = exp( -off * off / ( w * w ) ) + 0.22 * exp( -off * off / ( 9.0 * w * w ) );
    float dust = 0.35
                 + 1.3
                       * smoothstep( 0.28, 0.75,
                                     fbm( ( q + Lens ) * 0.030 + vec3( 0.0, 0.0, 0.02 * time ),
                                          px * s * 0.030 / max( sq, 0.02 ) ) );
    float near = smoothstep( 2.0, 9.0, abs( u ) );
    return core * dust * near * 3.4 / ( w * sqrt( sq + 0.05 ) ) * smoothstep( 0.0, 0.05, sq ) * exp( -abs( u ) / 210.0 )
           * 1.4;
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
    vec3 warm = hsv2rgb( vec3( tintP / 6.2831853, 0.62, 1.0 ) ),
         cold = hsv2rgb( vec3( tintP / 6.2831853 + 0.42, 0.55, 0.55 ) );
    // A bank of dust: thick low down and to one side, stars over it.
    float low = exp( -pow( ( d.y + 0.10 ) / 0.42, 2.0 ) ),
          n = fbm( d * vec3( 2.6, 4.2, 2.6 ) + vec3( 0.004 * time, 0.0, 0.0 ), px * 4.2 );
    vec3  bank = mix( cold * 0.42, warm * 0.55, smoothstep( 0.36, 0.70, n ) ) * smoothstep( 0.18, 0.75, n ) * low;
    return ( nebula( d, warm, cold, px ) * 0.55 + bank * 1.5 ) * ( 0.70 + 0.38 * audioSwell + 0.22 * audioKick );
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
        vec3  warm = hsv2rgb( vec3( tintP / 6.2831853, 0.62, 1.0 ) ),
              cold = hsv2rgb( vec3( tintP / 6.2831853 + 0.42, 0.55, 0.55 ) );
        vec3  P = vEye + vPos, l = P - Lens, b = beam();
        float r = length( l );
        vec3  L = -l / max( r, 1e-3 );
        // Caught by a beam: bright when its middle passes, and dark again.
        float hit = max( exp( ( dot( -L, b ) - 1.0 ) * 190.0 ), exp( ( dot( -L, -b ) - 1.0 ) * 190.0 ) );
        vec3  lamp = vec3( 1.0, 0.90, 0.70 );
        col = k.base * ( warm * 0.24 + cold * 0.34 + 0.09 ) * ( 0.35 + 1.4 * k.shade )
              + lit( k, v, normalize( vec3( -0.65, 0.35, -0.55 ) ), warm * 1.3 + cold * 0.8 + 1.5 );
        float run = onSheet( vec4( 2688.0, 2560.0, 384.0, 384.0 ) ),
              glass = onSheet( vec4( 2304.0, 2560.0, 384.0, 384.0 ) );
        if ( vPart > 1.5 )
        {
            col += lit( k, v, L, lamp * 9.0 * hit * exp( -r / 420.0 ) * ( 0.85 + 0.3 * audioSwell ) );
            col += k.lamps * ( 1.5 + run * ( 0.8 + 0.6 * audioKick ) );
        }
        else
        {
            col += k.lamps * ( 1.5 + 0.4 * audioSwell + run * ( 0.8 + 0.6 * audioKick ) ) * ( 1.0 - glass );
            float to = max( dot( normalize( vec3( k.n.x, 0.0, k.n.z ) + 1e-4 ), b ),
                            dot( normalize( vec3( k.n.x, 0.0, k.n.z ) + 1e-4 ), -b ) );
            if ( glass > 0.5 && r < 12.0 ) // the lens: bright where the light goes out
                col = lamp * ( 0.30 + 1.5 * exp( ( to - 1.0 ) * 9.0 ) + 0.35 * pow( 1.0 - abs( dot( k.n, v ) ), 2.0 ) )
                      * ( 0.80 + 0.25 * audioSwell + 0.30 * audioKick );
            col += k.base * lamp * 0.9 * exp( -r / 13.0 ) * max( dot( k.n, L ), 0.0 );
        }
    }
    vec3  lampAir = vec3( 1.0, 0.88, 0.66 ) * beams( dir, vPart < 0.5 ? 900.0 : dist, px )
                    * ( 0.80 + 0.35 * audioSwell + 0.22 * audioKick );
    vec3  toLens = normalize( Lens - vEye );
    float halo = max( dot( dir, toLens ), 0.0 ),
          before = smoothstep( -14.0, 0.0, dist - length( Lens - vEye ) + ( vPart < 0.5 ? 900.0 : 0.0 ) );
    lampAir += vec3( 1.0, 0.84, 0.58 ) * ( 0.22 * pow( halo, 900.0 ) + 0.10 * pow( halo, 60.0 ) ) * before
               * ( 0.8 + 0.5 * audioKick );
    col += lampAir - 0.45 * max( lampAir - 0.8, 0.0 );
    fragColor = vec4( max( col, 0.0 ), 1.0 );
}
