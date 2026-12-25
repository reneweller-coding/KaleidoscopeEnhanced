#version 330 core
/*****************************************************************************\
 *                              BrokenWheel.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  BROKEN WHEEL: a station with a piece torn out of it, and the ships that have nowhere else to go.
 *
 *  A fifth of the wheel is gone.  Where it ends the decks lie open like a cut cake, and what air is left comes out as
 * frost. Half of the rest is dark but for red lamps; in the other half they have light, and there the ships crowd,
 * thirty of them, old ones, nose to the wheel, waiting for a berth.
 *
 *    sceneTime     -> the camera's way, the ships' creeping, the frost that blows out
 *    sceneProgress -> how near it goes
 *    audioSpectrum -> the lit sections: each follows one band (light only)
 *    audioSwell    -> the light of the inhabited half on everything near it (light only)
 *    audioKick     -> its floodlights, the light on the ships (light only)
 *
 *  Per entry: viewP 0 the whole wheel, 1 in the gap, before the open decks, 2 among the waiting ships; tintP the hue of
 * the sky. Models: a kit of eight ships as often as the entry's instances, and the station (Tools/shipyard/dark.py).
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
in float vKey;    ///< Which ship this is.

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

/**  Three pseudo-random numbers 0..1 from one.
 *
 * @param n  The number. (in)
 *
 * @return
 *   The three.
 **/
vec3 dice( float n )
{
    vec3 p = fract( vec3( n ) * vec3( 0.1031, 0.1030, 0.0973 ) );
    p += dot( p, p.yzx + 33.33 );
    return fract( ( p.xxy + p.yzz ) * p.zyx );
}

const vec3 Sun = vec3( -0.560, 0.330, -0.760 ); ///< Direction to a small far sun (unit).

/**  How much power there is on the wheel here.
 *
 * @param p  Place on the wheel, its middle at the origin. (in)
 *
 * @return
 *   1 in the half that has light, 0 in the dead one, section by section something between at the borders.
 **/
float power( vec3 p )
{
    float a = mod( atan( -p.z, -p.x ), 6.2831853 ); // the angle of Tools/shipyard/dark.py
    if ( length( p.xz ) < 34.0 )
        return 0.75;
    float cell = floor( a / 0.1309 ), h = hash13( vec3( cell, 4.0, 2.0 ) );
    float in_ = smoothstep( 0.95, 1.55, a ) * ( 1.0 - smoothstep( 3.65, 4.05, a ) );
    return smoothstep( 0.30 * h, 0.30 * h + 0.55, in_ ) * ( h < 0.12 ? 0.25 : 1.0 );
}

/**  The frost that blows out of the open decks.
 *
 * @param d     View direction (unit). (in)
 * @param dist  How far the ray goes. (in)
 * @param px    Width of a pixel in radians. (in)
 *
 * @return
 *   How bright it is.
 **/
float frost( vec3 d, float dist, float px )
{
    float sum = 0.0;
    vec3  at[2] = vec3[2]( vec3( -33.0, 0.0, 78.0 ), vec3( -86.0, 0.0, 12.0 ) ),
          way[2] = vec3[2]( vec3( -0.90, 0.10, -0.10 ), vec3( -0.12, -0.08, 0.95 ) );
    for ( int k = 0; k < 2; ++k )
        for ( int i = 0; i < 9; ++i ) // puffs in a row, wider and thinner as they go
        {
            float f = ( float( i ) + 0.5 ) / 9.0;
            vec3  c = at[k] + way[k] * 62.0 * f - vEye;
            float t = max( dot( c, d ), 0.0 ), r = 4.0 + 20.0 * f, off = length( c - d * t );
            if ( off < 2.2 * r )
            {
                vec3  q = vEye + d * t;
                float n = fbm( q * 0.085 - way[k] * 0.16 * time + float( k ) * 9.0, px * t * 0.085 );
                sum += exp( -off * off / ( 0.55 * r * r ) ) * smoothstep( 0.36, 0.74, n ) * ( 1.0 - f )
                       * smoothstep( -6.0, 10.0, dist - t ) * smoothstep( 4.0, 26.0, t );
            }
        }
    return sum;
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
    vec3  warm = hsv2rgb( vec3( tintP / 6.2831853, 0.62, 1.0 ) ),
          cold = hsv2rgb( vec3( tintP / 6.2831853 + 0.42, 0.55, 0.55 ) );
    float a = max( dot( d, Sun ), 0.0 );
    return nebula( d, mix( warm, vec3( dot( warm, vec3( 0.33 ) ) ), 0.45 ), cold, px ) * ( 0.42 + 0.20 * audioSwell )
           + vec3( 0.85, 0.92, 1.0 ) * ( 5.0 * pow( a, 9000.0 ) + 0.30 * pow( a, 140.0 ) );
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
        vec3  warm = hsv2rgb( vec3( tintP / 6.2831853, 0.62, 1.0 ) ),
              cold = hsv2rgb( vec3( tintP / 6.2831853 + 0.42, 0.55, 0.55 ) );
        vec3  P = vEye + vPos, amber = vec3( 1.0, 0.72, 0.42 );
        float run = onSheet( vec4( 2688.0, 2560.0, 384.0, 384.0 ) ),
              pulse = 0.60 + 0.45 * audioSwell + 0.55 * audioKick;
        col = k.base * ( cold * 0.30 + 0.030 ) * ( 0.30 + 1.4 * k.shade ) + lit( k, v, Sun, vec3( 1.9, 2.05, 2.3 ) );
        if ( vPart > 1.5 )
        {
            float on = power( P ), a = atan( P.z, P.x );
            int band = 1
                       + int( hash13( vec3( mod( floor( ( a + 3.2 ) / 0.26179939 ), 24.0 ), floor( P.y / 14.0 ), 1.0 ) )
                              * 21.0 );
            float e = clamp( 1.6 * ( 0.8 * audioSpectrumSlow[band] + 0.2 * audioSpectrum[band] ), 0.0, 1.0 );
            col += k.base * amber * 1.25 * on * pulse * ( 0.25 + 0.9 * k.shade ); // its own light, thrown back by the
                                                                                  // ships
            // Dead sections keep a window here and there, and the red lamps, which breathe.
            float alone = step( 0.985, hash13( floor( vLocal * 260.0 ) + 0.5 ) ),
                  red = ( 0.40 + 0.30 * sin( 0.8 * time + 9.0 * hash13( floor( vLocal * 9.0 ) ) ) )
                        * ( 1.0 + 0.6 * audioKick );
            vec3  glow = mix( k.lamps, amber * dot( k.lamps, vec3( 0.36 ) ), 0.35 );
            col += glow * ( on * ( 1.80 + 2.20 * e + 1.00 * audioKick ) + ( 1.0 - on ) * ( 0.02 + 0.5 * alone ) )
                   * ( 1.0 - run );
            col += run
                   * ( on * k.lamps * 1.5
                       + ( 1.0 - on ) * vec3( 1.0, 0.12, 0.05 ) * dot( k.lamps, vec3( 0.40 ) ) * red );
        }
        else
        {
            // The light of the living half falls on whoever is near it.
            vec3  c = vec3( 62.0, 0.0, -52.0 ) - P;
            float r2 = dot( c, c ), key = 11000.0 / ( r2 + 7000.0 );
            col += lit( k, v, c / sqrt( r2 ), amber * 3.4 * key * pulse )
                   + k.base * amber * 0.34 * key * pulse * ( 0.3 + k.shade );
            vec3 h = dice( vKey + 11.3 );
            col += k.lamps * ( 1.0 - run ) * ( h.x < 0.35 ? 0.10 : 0.70 ) * organ( vLocal + vKey, 5.0 )
                   + k.lamps * run * 1.3;
        }
    }
    vec3 ice = vec3( 0.62, 0.76, 1.0 ) * 0.30 + vec3( 1.0, 0.72, 0.42 ) * 0.16;
    col += ice * frost( dir, vPart < 0.5 ? 1e5 : dist, px ) * ( 0.55 + 0.35 * audioSwell + 0.30 * audioKick );

    col -= 0.62 * max( col - 0.68, 0.0 ) * step( vPart, 0.5 );
    fragColor = vec4( max( col, 0.0 ), 1.0 );
}
