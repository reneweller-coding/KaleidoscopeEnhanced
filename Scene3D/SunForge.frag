#version 330 core
/*****************************************************************************\
 *                               SunForge.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SUN FORGE: ten mirrors, a drop of molten iron, and six beams drawn out of it.
 *
 *  The mirrors stand on a ring seven hundred metres across and throw the sun on the drop that hangs in the middle, held
 * by coils.  Rolls draw beams from it: white at the root, then yellow, red, and dark where the cold has them.
 *
 *    sceneTime     -> the camera's round, the boiling, the beams' slow way outwards
 *    sceneProgress -> how near it goes
 *    audioSpectrum -> the ten rays of light, each its band; the lit decks (light only)
 *    audioSwell    -> the drop's glow and what it lights (light only)
 *    audioKick     -> the drop, the lamps on the ring (light only)
 *
 *  Per entry: viewP 0 from outside, 1 near the rolls, 2 from behind a mirror; tintP the sky's hue.  Models:
 *  Tools/shipyard/places.py, forge, and a ship that has come for its cargo.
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

const vec3 Sun = vec3( 0.0, 0.0, 1.0 ); ///< Direction to the sun (unit): along the ring's axis.

/**  What iron looks like at a temperature.
 *
 * @param h  0 cold, 0.3 dark red, 0.6 orange, 1 white. (in)
 *
 * @return
 *   Its own light.
 **/
vec3 hot( float h )
{
    return vec3( smoothstep( 0.05, 0.55, h ), 0.85 * smoothstep( 0.28, 0.95, h ), 0.70 * smoothstep( 0.62, 1.15, h ) )
           * ( 0.25 + 1.15 * h );
}

/**  The ten rays from the mirrors to the drop, seen in the dust.
 *
 * @param d     The ray of view (unit). (in)
 * @param dist  How far it goes. (in)
 *
 * @return
 *   Their light.
 **/
float rays( vec3 d, float dist )
{
    float sum = 0.0, turn = 0.010 * time;
    for ( int i = 0; i < 10; ++i )
    {
        float a = 0.62831853 * float( i ) + turn; // the file is mirrored in x: all round, that is the same ring
        vec3  m = vec3( 106.5 * cos( a ), 106.5 * sin( a ), -26.0 ), u = -m, r = vEye - m;
        float uu = dot( u, u ), ud = dot( u, d ), ur = dot( u, r ), dr = dot( d, r ), q = uu - ud * ud;
        float f = clamp( ( ur - ud * dr ) / max( q, 1e-2 ), 0.0, 0.88 ), s = clamp( f * ud - dr, 0.0, dist );
        float off = length( r + d * s - u * f ), w = mix( 16.0, 5.0, f );
        int   b = 1 + 2 * i;
        float e = clamp( 1.5 * audioSpectrumSlow[b], 0.0, 1.0 );
        sum += exp( -1.6 * off * off / ( w * w ) ) * ( 0.35 + 0.65 * f ) * ( 0.50 + 0.85 * e )
               * min( sqrt( uu / max( q, 1.0 ) ), 2.5 ) * smoothstep( 0.0, 0.06, f );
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
    return ( nebula( d, warm, cold, px ) * 0.95
             + vec3( 1.0, 0.93, 0.80 ) * ( 9.0 * pow( a, 5000.0 ) + 0.8 * pow( a, 120.0 ) + 0.25 * pow( a, 9.0 ) ) )
           * ( 0.76 + 0.32 * audioSwell + 0.14 * audioKick );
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
        vec3  P = ( vEye + vPos ) * 4.0; // metres
        float r = length( P ), core = onSheet( vec4( 2304.0, 2560.0, 384.0, 384.0 ) ),
              iron = onSheet( vec4( 1536.0, 384.0, 768.0, 384.0 ) ),
              glass = onSheet( vec4( 1536.0, 0.0, 768.0, 384.0 ) ),
              run = onSheet( vec4( 2688.0, 2560.0, 384.0, 384.0 ) );
        float full = 0.78 + 0.34 * audioSwell + 0.24 * audioKick;
        vec3  l = -P / max( r, 1.0 ), fire = vec3( 1.0, 0.56, 0.20 );
        if ( vPart < 1.5 && core > 0.5 && r < 70.0 ) // the drop: bright cells, dark skin that drifts and tears
        {
            vec3  q = vLocal / 62.0;
            float n = fbm( q * 2.6 + vec3( 0.0, 0.05 * time, 0.03 * time ), px * dist * 0.17 ),
                  m = fbm( q * 7.0 - vec3( 0.06 * time, 0.0, 0.0 ) + 2.0 * n, px * dist * 0.45 );
            float skin_ = smoothstep( 0.46, 0.64, n ) * smoothstep( 0.35, 0.6, m );
            float face = max( dot( k.n, v ), 0.0 );
            col = hot( mix( 1.02, 0.44, skin_ ) + 0.10 * ( m - 0.5 ) - 0.20 * ( 1.0 - face ) ) * full * 1.12;
        }
        else
        {
            vec3 fill = warm * 0.15 + cold * 0.22 + 0.06;
            col = k.base * fill * ( 0.35 + 1.4 * k.shade ) + lit( k, v, Sun, vec3( 3.3, 3.1, 2.8 ) );
            // The drop's light.
            col += k.base * fire * ( 0.35 + 3.8 * max( dot( k.n, l ), 0.0 ) ) * full
                   * min( pow( 150.0 / max( r, 70.0 ), 1.6 ), 2.5 );
            if ( vPart < 1.5 && iron > 0.5 ) // a beam: it cools as it goes
            {
                float g = fbm( vec3( vLocal * 0.06 ), px * dist * 0.24 ),
                      h = 1.12 * exp( -max( r - 58.0, 0.0 ) / 105.0 ) + 0.10 * ( g - 0.5 );
                col = vec3( 0.20, 0.19, 0.19 ) * ( 0.6 + 0.8 * g )
                          * ( fill + 1.9 * max( dot( k.n, Sun ), 0.0 ) + fire * 0.7 * max( dot( k.n, l ), 0.0 ) )
                      + hot( h ) * full * 1.05;
            }
            else if ( vPart < 1.5 && glass > 0.5 ) // a mirror
            {
                vec3  back = reflect( dir, normalize( vNormal ) );
                float at = max( dot( back, normalize( -P ) ), 0.0 );
                col = backdrop( back, 0.006 ) * vec3( 0.92, 0.96, 1.0 ) + 0.05 + fire * 1.4 * pow( at, 90.0 ) * full;
            }
            else
            {
                int   band = 1 + int( hash13( floor( vLocal * ( vPart > 1.5 ? 12.0 : 0.016 ) + 0.37 ) + 3.5 ) * 20.0 );
                float e = clamp( 1.5 * ( 0.8 * audioSpectrumSlow[band] + 0.2 * audioSpectrum[band] ), 0.0, 1.0 );
                col += k.lamps * ( ( 1.0 - run ) * ( 0.9 + 1.1 * e ) + run * ( 1.4 + 0.8 * audioKick ) );
            }
        }
    }
    float beam = rays( dir, dist > 0.0 && vPart > 0.5 ? dist : 2000.0 );
    col += vec3( 1.0, 0.88, 0.62 ) * beam * 0.26 * ( 0.80 + 0.35 * audioSwell );
    float near = length( vEye + dir * max( -dot( vEye, dir ), 0.0 ) ) / 15.5,
          before = step( -dot( vEye, dir ) - 15.5, vPart > 0.5 ? dist : 2000.0 );
    col += vec3( 1.0, 0.52, 0.18 ) * 0.42 * exp( -max( near - 1.0, 0.0 ) * 1.7 ) * before * step( 1.0, near + 0.001 )
           * ( 0.75 + 0.40 * audioSwell + 0.20 * audioKick );
    col -= 0.50 * max( col - 0.80, 0.0 );
    fragColor = vec4( max( col, 0.0 ), 1.0 );
}
