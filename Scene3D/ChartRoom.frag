#version 330 core
/*****************************************************************************\
 *                               ChartRoom.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CHART ROOM: where the lanes between the stars are charted, all of them in one ball of light.
 *
 *  A round room of two storeys with tall windows on the night.  In the middle hangs the chart: suns, the lanes between
 * them, small lights that travel along the lanes.  Round it three steps of desks, people at them, people on the
 * gallery; the chart's light is on all of them.
 *
 *  The chart is worked out for every ray, sun by sun and lane by lane, as far as the ray goes before it meets
 * something, so it stands in the room among the people.
 *
 *    sceneTime     -> the chart's turning, the lights on the lanes, the camera's round
 *    audioSpectrum -> every sun of the chart follows one band, and its lanes with it (light only)
 *    audioSwell    -> the chart's light in the room (light only)
 *    audioKick     -> the travelling lights (light only)
 *    audioChromaHue-> its colour, through hueP
 *
 *  Per entry: viewP 0 from the gallery, 1 over the desks, 2 up from the plinth; hueP the chart's colour, tintP the
 * sky's. Model: Tools/shipyard/places.py, chart_room, metres.
 *
 *  @author René Weller
 */

out vec4 fragColor; ///< The pixel's colour (output).

uniform float          time;                  ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float          audioKick;             ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float          audioSwell;            ///< Slow loudness envelope, 0..1 (seconds).
uniform float          audioSpectrum[32];     ///< Spectrum bands, 0..1.
uniform float          audioSpectrumSlow[32]; ///< The spectrum over half a second.
uniform sampler2DArray texMeshMaterial;       ///< The model's material (base colour, roughness and own light, normals).
uniform int            texMeshMaterialLayers; ///< Number of layers in texMeshMaterial.

uniform float tintP; ///< Hue of the nebula or the light, radians.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

const vec3  Mid = vec3( 0.0, 5.40, 0.0 ); ///< The chart's middle.
const float Ball = 5.6;                   ///< Its radius, metres.
const int   Suns = 24;                    ///< How many suns it shows.

/**  Where a sun of the chart stands.
 *
 * @param i  Which. (in)
 *
 * @return
 *   Its place from the chart's middle; the whole chart turns once in some two minutes.
 **/
vec3 sun( int i )
{
    float n = float( i ), z = 1.0 - 2.0 * ( n + 0.5 ) / float( Suns ), a = 2.399963 * n + 0.05 * time;
    float r = Ball * ( 0.48 + 0.44 * hash13( vec3( n, 2.0, 5.0 ) ) ), s = sqrt( 1.0 - z * z );
    return vec3( s * cos( a ), 0.72 * z, s * sin( a ) ) * r;
}

/**  A sun's band of the spectrum.
 *
 * @param i  Which sun. (in)
 *
 * @return
 *   How loud it is, 0..1.
 **/
float loud( int i )
{
    int b = 1 + int( mod( float( i ) * 7.0, 24.0 ) );
    return clamp( 1.6 * ( 0.8 * audioSpectrumSlow[b] + 0.2 * audioSpectrum[b] ), 0.0, 1.0 );
}

/**  The chart along a ray.
 *
 * @param o     The ray's start. (in)
 * @param d     Its direction (unit). (in)
 * @param dist  How far it goes. (in)
 * @param px    Width of a pixel in radians. (in)
 *
 * @return
 *   Its light.
 **/
vec3 chart( vec3 o, vec3 d, float dist, float px )
{
    o -= Mid;
    float b = dot( o, d ), c = b * b - dot( o, o ) + 1.21 * Ball * Ball;
    if ( c <= 0.0 )
        return vec3( 0.0 );
    vec3  tone = hsv2rgb( vec3( hueP / 6.2831853, 0.62, 1.0 ) ),
          other = hsv2rgb( vec3( hueP / 6.2831853 + 0.45, 0.55, 1.0 ) ), sum = vec3( 0.0 );
    vec3  at[Suns];
    float e[Suns];
    for ( int i = 0; i < Suns; ++i )
    {
        at[i] = sun( i );
        e[i] = loud( i );
        float s = dot( at[i] - o, d );
        if ( s > 0.0 && s < dist )
        {
            float off = length( o + d * s - at[i] ), w = max( 0.095 + 0.06 * e[i], 1.2 * px * s );
            vec3  ink = hash13( vec3( float( i ), 9.0, 1.0 ) ) < 0.3 ? other : tone;
            sum += ( mix( ink, vec3( 1.0 ), 0.65 ) * exp( -off * off / ( w * w ) ) * 1.5
                     + ink * 0.32 * exp( -off / 0.26 ) )
                   * ( 0.45 + 1.0 * e[i] );
        }
    }
    for ( int i = 0; i < 2 * Suns; ++i ) // the lanes: to the next sun but two and to one further off
    {
        int   j = i % Suns, k = ( j + ( i < Suns ? 3 : 5 ) ) % Suns;
        vec3  u = at[k] - at[j], r = o - at[j];
        float uu = dot( u, u ), ud = dot( u, d ), ur = dot( u, r ), dr = dot( d, r ), q = uu - ud * ud;
        float m = clamp( ( ur - ud * dr ) / max( q, 1e-3 ), 0.0, 1.0 ), s = clamp( m * ud - dr, 0.0, dist );
        float off = length( r + d * s - u * m ), w = max( 0.016, 0.8 * px * s );
        float line = exp( -off * off / ( w * w ) ) * min( 1.0, 0.024 / w );
        float go = fract( 0.055 * time * ( 0.6 + 0.8 * hash13( vec3( float( i ), 4.0, 4.0 ) ) )
                          + hash13( vec3( float( i ), 6.0, 2.0 ) ) );
        float dot_ = exp( -pow( ( m - go ) * sqrt( uu ) / 0.16, 2.0 ) ) * smoothstep( 0.0, 0.08, go )
                     * ( 1.0 - smoothstep( 0.92, 1.0, go ) );
        sum += tone * line * ( 0.30 + 0.55 * mix( e[j], e[k], m ) )
               + mix( tone, vec3( 1.0 ), 0.7 ) * dot_ * exp( -off * off / 0.0035 ) * ( 0.8 + 0.7 * audioKick );
    }
    // The ball itself: a net of circles, thin, and a haze.
    float near = length( o + d * max( -b, 0.0 ) ) / Ball;
    float t = -b - sqrt( max( b * b - dot( o, o ) + Ball * Ball, 0.0 ) );
    if ( near < 1.0 )
    {
        sum += tone * 0.050 * ( 0.4 + 0.8 * smoothstep( 0.35, 1.0, near ) );
        for ( int i = 0; i < 2; ++i )
        {
            float s = i == 0 ? t : -2.0 * b - t;
            if ( s > 0.0 && s < dist )
            {
                vec3  q = ( o + d * s ) / Ball;
                float a = atan( q.z, q.x ) - 0.05 * time, f = px * s / Ball / max( abs( dot( q, d ) ), 0.08 ),
                      ring = asin( clamp( q.y, -1.0, 1.0 ) );
                float g1 = abs( fract( ring / 0.5235988 + 0.5 ) - 0.5 ) * 0.5235988,
                      g2 = abs( fract( a / 0.5235988 + 0.5 ) - 0.5 ) * 0.5235988 * length( q.xz );
                sum += tone * 0.17 * exp( -pow( min( g1, g2 ) / max( 0.0035, 0.9 * f ), 2.0 ) )
                       * min( 1.0, 0.0040 / max( 0.9 * f, 0.0035 ) );
            }
        }
    }
    return sum * ( 1.20 + 0.50 * audioSwell );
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
    return nebula( d, warm, cold, px ) * ( 1.05 + 0.35 * audioSwell );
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
        Skin  k = skin( texMeshMaterial, texMeshMaterialLayers );
        vec3  P = vLocal, l = Mid - P, tone = hsv2rgb( vec3( hueP / 6.2831853, 0.50, 1.0 ) );
        float r = length( l ), pane = onSheet( vec4( 2304.0, 2560.0, 384.0, 384.0 ) ),
              run = onSheet( vec4( 2688.0, 2560.0, 384.0, 384.0 ) );
        l /= max( r, 0.1 );
        if ( pane > 0.5 )
        {
            vec3  back = reflect( dir, k.n ); // the night, and the chart again in the glass
            float face = max( dot( k.n, v ), 0.0 );
            col = backdrop( dir, px )
                  + chart( vEye + vPos, back, 60.0, 0.004 ) * ( 0.10 + 0.5 * pow( 1.0 - face, 3.0 ) );
        }
        else
        {
            float swell = 0.78 + 0.45 * audioSwell + 0.18 * audioKick;
            col = k.base * vec3( 0.16, 0.17, 0.20 ) * ( 0.30 + 1.3 * k.shade ) * ( 0.8 + 0.3 * audioSwell );
            col += k.base * tone * 0.46 * ( 0.25 + 1.0 * k.shade ) * swell;
            col += lit( k, v, l, tone * 78.0 * swell / ( 6.0 + r * r * 0.42 ) );
            col += lit( k, v, normalize( vec3( -P.x * 0.3, 14.9 - P.y, -P.z * 0.3 ) ),
                        vec3( 0.85, 0.78, 0.66 ) ); // the ring under the ceiling
            // Polished floor: the chart stands in it, blurred.
            if ( k.n.y > 0.9 && onSheet( vec4( 1536.0, 1536.0, 1536.0, 512.0 ) ) > 0.5 )
            {
                vec3 back = reflect( dir, normalize( vec3( 0.0, 1.0, 0.0 ) ) );
                col += chart( vEye + vPos, back, 60.0, 0.012 ) * ( 0.10 + 0.55 * pow( 1.0 - max( v.y, 0.0 ), 3.0 ) );
            }
            int   band = 1 + int( mod( floor( ( atan( P.z, P.x ) + 3.1416 ) * 3.82 ) + 2.0 * floor( r / 5.0 ), 22.0 ) );
            float e = clamp( 1.5 * ( 0.8 * audioSpectrumSlow[band] + 0.2 * audioSpectrum[band] ), 0.0, 1.0 );
            col += k.lamps * ( ( 1.0 - run ) * ( 0.55 + 0.9 * e ) + run * ( 0.75 + 0.25 * audioKick ) );
        }
    }
    col += chart( vEye, dir, dist, px );
    col -= 0.45 * max( col - 0.85, 0.0 );
    fragColor = vec4( max( col, 0.0 ), 1.0 );
}
