#version 330 core
/*****************************************************************************\
 *                             GoldenMirror.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  GOLDEN MIRROR: a telescope with sixty golden mirrors, and the whole sky in them.
 *
 *  It stands on its shade of foil, five sheets of it, with the sun beneath and the cold above.  The mirrors are
 * mirrors: what one sees in them is the sky behind one's back, broken at every joint, for the segments are being trued
 * -- each leans a hair to and fro, one after the other, and the picture runs through them like wind through leaves.
 *
 *    sceneTime     -> the camera's round, the truing of the mirrors, the tender's way
 *    audioSpectrum -> the lit edge of every segment follows one band (light only)
 *    audioSwell    -> the sky, in and out of the mirror (light only)
 *    audioKick     -> the sun on the foil, the running lights (light only)
 *
 *  Per entry: viewP 0 before it, 1 close over the mirror, 2 from the sunlit side; tintP the sky's hue; sizeP the
 * tender's size.  Models: Tools/shipyard/wonders.py, telescope, and a small ship.
 *
 *  @author René Weller
 */

out vec4 fragColor; ///< The pixel's colour (output).

uniform float          time;                   ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float          audioKick;              ///< Kick-drum envelope, 0..1 (fast attack, short decay).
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

const vec3 Sun = vec3( 0.300, -0.905, -0.302 ); ///< Direction to the sun (unit): under the shade.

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
    vec3 col = nebula( d, warm, cold, px ) * 1.35 + mix( cold, warm, 0.5 + 0.5 * d.x ) * 0.055;
    // A spiral seen aslant, large, in the direction the mirror looks away from: it stands in the mirror.
    vec3  c = normalize( vec3( 0.35, 0.30, 0.90 ) ), e1 = normalize( cross( vec3( 0.2, 1.0, 0.0 ), c ) ),
          e2 = cross( c, e1 );
    vec2  q = vec2( dot( d, e1 ), dot( d, e2 ) * 1.7 ) / 0.74;
    float r = length( q ), front = smoothstep( 0.3, 0.7, dot( d, c ) );
    if ( r < 2.6 && front > 0.0 )
    {
        float a = atan( q.y, q.x ), arm = 0.5 + 0.5 * cos( 2.0 * a - 5.2 * log( r + 0.10 ) );
        float grain = fbm( vec3( q * 7.0, 3.0 ), px * 7.0 / 0.74 );
        float disc = exp( -r * 1.9 ) * ( 0.25 + 1.5 * arm * arm ) * ( 0.45 + 1.1 * grain );
        col += front
               * ( mix( cold * 1.3 + 0.2, vec3( 1.0, 0.90, 0.74 ), exp( -r * 2.4 ) ) * disc * 2.4
                   + vec3( 1.0, 0.86, 0.66 ) * exp( -r * r * 26.0 ) * 1.3 )
               * ( 1.0 - smoothstep( 1.9, 2.6, r ) );
    }
    float a = max( dot( d, Sun ), 0.0 );
    col += vec3( 1.0, 0.93, 0.82 ) * ( 9.0 * pow( a, 5000.0 ) + 0.8 * pow( a, 80.0 ) + 0.25 * pow( a, 8.0 ) );
    return col * ( 0.60 + 0.36 * audioSwell + 0.18 * audioKick );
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
        float gold = onSheet( vec4( 2304.0, 2048.0, 768.0, 512.0 ) ),
              foil = onSheet( vec4( 1536.0, 0.0, 768.0, 384.0 ) );
        vec3  fill = warm * 0.22 + cold * 0.34 + 0.12;
        if ( vPart < 1.5 && gold > 0.5 )
        {
            // Which segment: the nearest middle of a raster of hexagons, 7.4 metres across the flats.
            vec2 h = vec2( vLocal.x / ( 7.4 * 0.8660254 ), 0.0 );
            h.y = vLocal.y / 7.4 - 0.5 * h.x;
            vec3 c = vec3( h.x, h.y, -h.x - h.y ), r = floor( c + 0.5 ), e = abs( r - c );
            if ( e.x > e.y && e.x > e.z )
                r.x = -r.y - r.z;
            else if ( e.y > e.z )
                r.y = -r.x - r.z;
            float key = hash13( vec3( r.xy, 5.0 ) );
            float w = 0.045 * time + 6.2831853 * key;
            vec3  n = normalize( normalize( vNormal )
                                 + 0.060 * vec3( sin( 5.0 * w + 0.5 * r.x ), cos( 4.0 * w + 0.6 * r.y ), 0.0 ) );
            vec3  back = backdrop( reflect( dir, n ), 0.004 );
            vec2  m = vLocal.xy - vec2( r.x * 7.4 * 0.8660254, ( r.y + 0.5 * r.x ) * 7.4 );
            float rim = max( abs( m.y ),
                             max( abs( dot( m, vec2( 0.8660254, 0.5 ) ) ), abs( dot( m, vec2( 0.8660254, -0.5 ) ) ) ) )
                        / 3.7;
            int   band = int( key * 24.0 );
            float loud = clamp( 1.5 * audioSpectrumSlow[band], 0.0, 1.0 );
            vec3  tone = vec3( 1.0, 0.77, 0.36 );
            col = back * tone * 2.0 + tone * ( 0.17 + 0.10 * key ) * ( 0.8 + 0.5 * audioSwell + 0.15 * audioKick );
            col += tone * smoothstep( 0.86, 0.97, rim ) * ( 0.10 + 0.75 * loud + 0.12 * audioKick );
        }
        else if ( vPart < 1.5 && foil > 0.5 )
        {
            vec3  n = dot( k.n, v ) < 0.0 ? -k.n : k.n;
            vec3  back = backdrop( reflect( dir, n ), 0.03 );
            float under = max( dot( n, Sun ), 0.0 );
            col = back * vec3( 0.80, 0.72, 0.92 ) * 1.5 + k.base * fill * ( 0.9 + 1.6 * k.shade );
            col += vec3( 1.0, 0.86, 0.72 )
                   * ( 0.85 * under + 0.9 * pow( max( dot( reflect( dir, n ), Sun ), 0.0 ), 12.0 ) )
                   * smoothstep( 0.05, 0.6, k.shade ) * ( 0.85 + 0.30 * audioKick );
        }
        else
        {
            col = k.base * fill * ( 0.35 + 1.4 * k.shade ) + lit( k, v, Sun, vec3( 3.6, 3.3, 2.9 ) );
            col += lit( k, v, normalize( vec3( 0.35, 0.30, 0.90 ) ), cold * 1.4 + 1.0 );
            col += k.lamps
                   * ( 1.5 + 0.4 * audioSwell
                       + onSheet( vec4( 2688.0, 2560.0, 384.0, 384.0 ) ) * ( 0.8 + 0.7 * audioKick ) );
        }
    }

    col -= 0.62 * max( col - 0.68, 0.0 ) * step( vPart, 0.5 );
    fragColor = vec4( max( col, 0.0 ), 1.0 );
}
