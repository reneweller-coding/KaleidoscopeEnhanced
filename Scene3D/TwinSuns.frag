#version 330 core
/*****************************************************************************\
 *                               TwinSuns.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TWIN SUNS: a station between two lights -- a swollen red star that is losing itself to a small white one.
 *
 *  The great star is drawn out to a point, and from the point a stream of fire bends over to the small one and winds
 * into a disc round it.  Everything here has two shadows: the station's hull is warm on one side and cold on the other.
 *
 *    sceneTime     -> the pair's slow round, the stream, the station's turning
 *    audioSpectrum -> the station's lit decks (light only)
 *    audioSwell    -> both suns, the stream (light only)
 *    audioKick     -> the small star's disc, the running lights (light only)
 *
 *  Per entry: tintP the great star's hue, viewP 0 the pair high behind the station, 1 low beside it; sizeP the
 * station's size.  Models: a station and a ship (Tools/shipyard).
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

/**  Where the pair stands: the middle between the two, and their line.
 *
 * @param line  The direction from the great one to the small one, across the sky (unit). (out)
 *
 * @return
 *   The direction to the middle (unit).
 **/
vec3 pair( out vec3 line )
{
    vec3  m = normalize( viewP > 0.5 ? vec3( -0.30, 0.10, 1.0 ) : vec3( 0.10, 0.30, 1.0 ) );
    float a = -0.28 + 0.10 * sin( 0.021 * time );
    vec3  side = normalize( cross( vec3( 0.0, 1.0, 0.0 ), m ) ), top = cross( m, side );
    line = side * cos( a ) + top * sin( a );
    return m;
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
    vec3  line, m = pair( line ), top = cross( m, line );
    vec2  q = vec2( dot( d, line ), dot( d, top ) ) / max( dot( d, m ), 0.05 ); // the sky round the pair, flat
    float front = smoothstep( 0.05, 0.25, dot( d, m ) );
    float hue = tintP / 6.2831853, f = px, swell = 0.72 + 0.32 * audioSwell + 0.15 * audioKick;
    vec3  red = hsv2rgb( vec3( hue + 0.015, 0.86, 1.0 ) ), gold = hsv2rgb( vec3( hue + 0.075, 0.55, 1.0 ) ),
          ice = vec3( 0.72, 0.86, 1.0 );
    vec3  col = stars( d, px );
    vec2  A = vec2( -0.17, 0.0 ), B = vec2( 0.31, 0.0 );
    // The great one: round on the far side, drawn to a point towards the other.
    vec2  a = q - A;
    float nose = smoothstep( 0.0, 0.27, a.x ) * exp( -a.y * a.y / 0.006 );
    float rad = 0.185 + 0.115 * nose, r = length( a ), edge = r / rad;
    float body = ( 1.0 - smoothstep( 1.0 - 2.0 * f / rad, 1.0 + 2.0 * f / rad, edge ) );
    float ray = fbm( vec3( a / max( r, 1e-3 ) * 3.0, 0.02 * time ), 0.0 );
    vec3  glow = red
                 * ( 0.55 * exp( -max( edge - 1.0, 0.0 ) * ( 4.6 - 3.0 * ray ) )
                     + 0.12 * exp( -max( edge - 1.0, 0.0 ) * 0.9 ) )
                 * swell;
    float z = sqrt( max( 1.0 - edge * edge, 0.0 ) );
    vec3  n = vec3( a / rad, z );
    float grain = fbm( n * 6.0 + vec3( 0.02 * time, 0.0, 0.03 * time ), f * 6.0 / rad ),
          cells = fbm( n * 22.0 + vec3( 0.0, 0.06 * time, 4.0 ), f * 22.0 / rad );
    vec3  fire = mix( red * 0.55, gold * 1.30, smoothstep( 0.25, 0.80, 0.55 * grain + 0.45 * cells + 0.22 * z ) )
                 * ( 0.42 + 0.68 * z );
    col = mix( col + glow * front, fire * swell * 1.12, body * front );
    // The small one, its disc seen from a little above.
    vec2  b = q - B;
    vec2  e = vec2( b.x, b.y * 3.1 );
    float s = length( e ), ang = atan( e.y, e.x );
    // The stream: from the point over to the disc's rim, bent by the pair's turning.
    float u = clamp( ( q.x - 0.115 ) / 0.150, 0.0, 1.0 );
    float path = 0.052 * sin( 3.1415927 * u ) * ( 0.6 + 0.4 * u ), wide = mix( 0.020, 0.010, u ) + 0.8 * f;
    float run = fbm( vec3( 26.0 * q.x - 0.55 * time, 34.0 * ( q.y - path ), 2.0 ), f * 34.0 );
    float span = smoothstep( 0.075, 0.125, q.x ) * ( 1.0 - smoothstep( 0.235, 0.285, q.x ) );
    float off = ( q.y - path ) / wide;
    col += mix( gold, ice, u * 0.6 ) * exp( -off * off ) * span * ( 0.45 + 1.1 * run ) * 1.15 * swell * front;
    float arm = 0.5 + 0.5 * sin( 2.0 * ang + 5.0 * log( max( s, 0.01 ) / 0.03 ) + 0.55 * time );
    float dust = fbm( vec3( 10.0 * s, 2.0 * cos( ang + 0.25 * time ), 2.0 * sin( ang + 0.25 * time ) ), f * 30.0 );
    float plate = smoothstep( 0.012, 0.020, s ) * ( 1.0 - smoothstep( 0.075, 0.115, s ) );
    vec3  tone = mix( ice, gold, smoothstep( 0.025, 0.095, s ) );
    col += tone * plate * ( 0.25 + 0.55 * arm + 0.55 * dust ) * pow( 0.030 / max( s, 0.012 ), 0.65 )
           * ( 0.95 + 0.30 * audioKick ) * swell * front;
    float far = length( b );
    col += ice
           * ( 2.2 * exp( -pow( far / ( 0.0085 + f ), 2.0 ) ) + 0.40 * exp( -far * 22.0 ) + 0.10 * exp( -far * 5.0 ) )
           * swell * front;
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
        vec3  line, m = pair( line ), red = hsv2rgb( vec3( tintP / 6.2831853 + 0.03, 0.70, 1.0 ) ),
                    ice = vec3( 0.62, 0.80, 1.0 );
        vec3  l1 = normalize( m - 0.95 * line + vec3( 0.0, 0.10, -0.75 ) ),
              l2 = normalize( m + 1.15 * line + vec3( 0.0, 0.30, -0.70 ) );
        float graze = pow( 1.0 - max( dot( k.n, v ), 0.0 ), 3.0 ) * max( dot( -v, m ), 0.0 );
        col = k.base * ( red * 0.10 + ice * 0.11 + 0.03 ) * ( 0.35 + 1.4 * k.shade );
        col += lit( k, v, l1, red * 3.8 * ( 0.85 + 0.25 * audioSwell ) ) + lit( k, v, l2, ice * 3.6 );
        col += k.base * ( red + 0.3 * ice ) * graze * 0.8;
        float run = onSheet( vec4( 2688.0, 2560.0, 384.0, 384.0 ) ),
              drive = onSheet( vec4( 2304.0, 2560.0, 384.0, 384.0 ) );
        col += k.lamps * ( 1.4 + 0.4 * audioSwell + run * ( 0.8 + 0.6 * audioKick ) + drive );
    }
    fragColor = vec4( max( col, 0.0 ), 1.0 );
}
