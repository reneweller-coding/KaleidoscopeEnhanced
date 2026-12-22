#version 330 core
/*****************************************************************************\
 *                               DarkMass.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  DARK MASS: a star that has burnt out, and ships that need its weight to stop at.
 *
 *  Nothing lives here and nothing shines.  Between two suns lies a dead one, just warm enough to be seen; its crust has
 * torn and in the cracks there is still some red, slowly on its way.  Freighters come out of nowhere beside it, throw
 * their speed away in sheets of cold light, and creep round it to line up for the next one.
 *
 *    sceneTime     -> the ships' way round it, slower and slower; the crust's turning
 *    sceneProgress -> the camera's way
 *    audioSwell    -> the glow in the cracks (light only)
 *    audioKick     -> the cracks, the light the ships trail (light only)
 *    audioSpectrum -> every ship's trail and vanes follow one band (light only)
 *
 *  Per entry: viewP 0 behind them, 1 from the side, the dark star below, 2 low over its crust; tintP the hue of the
 * sky, hueP the trails'.  Model: a ship, as often as the entry's instances.
 *
 *  @author René Weller
 */

out vec4 fragColor; ///< The pixel's colour (output).

uniform float          time;                  ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float          sceneTime;             ///< Seconds since this activation (starts at 0).
uniform float          sceneProgress;         ///< Progress through this scene's solo time, 0..1.
uniform float          audioKick;             ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float          audioSwell;            ///< Slow loudness envelope, 0..1 (seconds).
uniform float          audioSpectrum[32];     ///< Spectrum bands, 0..1.
uniform float          audioSpectrumSlow[32]; ///< The spectrum over half a second.
uniform int            meshInstances;         ///< Number of instances the scene draws (the entry's instances).
uniform sampler2DArray texMeshMaterial;       ///< The model's material (base colour, roughness and own light, normals).
uniform int            texMeshMaterialLayers; ///< Number of layers in texMeshMaterial.

uniform float tintP; ///< Hue of the nebula or the light, radians.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
uniform float viewP; ///< Which of the scene's camera places (see the file description of the .frag).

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

const float Big = 430.0;                          ///< The dark star's radius, world units.
const vec3  Mass = vec3( -250.0, -170.0, 760.0 ); ///< Its middle.

/**  Where the camera stands and where it looks.
 *
 * @param eye   Its place. (out)
 * @param look  Its direction (unit). (out)
 * @param up    What is up for it. (out)
 **/
void stage( out vec3 eye, out vec3 look, out vec3 up )
{
    float p = sceneProgress - 0.5, t = sceneTime;
    up = normalize( vec3( 0.10 + 0.04 * sin( 0.03 * time ), 1.0, 0.0 ) );
    if ( viewP > 1.5 ) // low over it, the ships above the horizon
    {
        float a = 0.30 + 0.05 * p + 0.0034 * t;
        vec3  o = normalize( vec3( 0.30, 0.90, -0.20 ) ), f = normalize( cross( vec3( 1.0, 0.0, 0.25 ), o ) );
        eye = Mass + ( o * cos( a ) + f * sin( a ) ) * ( Big + 9.0 );
        up = normalize( eye - Mass );
        look = normalize( f * cos( a ) - o * sin( a ) - 0.12 * up );
    }
    else if ( viewP > 0.5 ) // from the side: they go by before it
    {
        eye = vec3( 172.0 + 26.0 * p, 30.0, 96.0 + 1.10 * t );
        look = normalize( vec3( -152.0, -45.0, 122.0 ) );
    }
    else // behind them
    {
        eye = vec3( 26.0 + 4.0 * sin( 0.05 * time ), 13.0, -34.0 + 14.0 * p + 0.75 * t );
        look = normalize( vec3( -0.17 + 0.03 * sin( 0.037 * time ), -0.05, 1.0 ) );
    }
}

/**  Where a ship is now and which way it goes.
 *
 * @param i     Which. (in)
 * @param nose  The way its nose points (unit). (out)
 *
 * @return
 *   Its place.
 **/
vec3 ship( float i, out vec3 nose )
{
    float t = sceneTime, h = fract( 0.618 * i + 0.13 ), g = fract( 0.755 * i + 0.41 ),
          s = 30.0 + 86.0 * i + 1.3 * t + 34.0 * ( 1.0 - exp( -t / 22.0 ) );
    if ( viewP > 1.5 )
    {
        vec3 eye, look, up;
        stage( eye, look, up );
        vec3 side = normalize( cross( up, look ) );
        nose = normalize( look * 0.80 + side * 0.60 );
        return Mass
               + normalize( eye - Mass + look * ( 105.0 + 52.0 * i )
                            + side * ( -58.0 + 0.8 * t + 110.0 * ( h - 0.5 ) ) )
                     * ( Big + 24.0 + 16.0 * g + 9.0 * i );
    }
    // Round the dark star: a bend that gets sharper the nearer they are.
    vec3 q = vec3( 44.0 - 0.00062 * s * s, 6.0 - 0.00010 * s * s, s ), e = vec3( -0.00124 * s, -0.00020 * s, 1.0 );
    nose = normalize( e );
    return q + vec3( 34.0 * ( h - 0.5 ), 26.0 * ( g - 0.5 ), 0.0 );
}

/**  How near a ray comes to a line between two points.
 *
 * @param d  The ray's direction (unit); it starts at the origin. (in)
 * @param a  One end. (in)
 * @param b  The other. (in)
 * @param t  How far along the ray that is. (out)
 * @param m  How far along the line, 0 at a, 1 at b. (out)
 *
 * @return
 *   The distance.
 **/
float nearest( vec3 d, vec3 a, vec3 b, out float t, out float m )
{
    vec3  u = b - a;
    float uu = dot( u, u ), ud = dot( u, d ), ad = dot( a, d ), au = dot( a, u );
    m = clamp( ( ud * ad - au ) / max( uu - ud * ud, 1e-3 ), 0.0, 1.0 );
    t = max( ad + m * ud, 0.0 );
    return length( a + u * m - d * t );
}

/**  How loud a ship's band is.
 *
 * @param i  Which ship. (in)
 *
 * @return
 *   0..1.
 **/
float loud( float i )
{
    int b = 1 + int( mod( 5.0 * i + 1.0, 22.0 ) );
    return clamp( 1.6 * ( 0.8 * audioSpectrumSlow[b] + 0.2 * audioSpectrum[b] ), 0.0, 1.0 );
}

/**  The colour of embers by their heat.
 *
 * @param h  Heat, 0..1. (in)
 *
 * @return
 *   The light.
 **/
vec3 ember( float h )
{
    return vec3( 1.0, 0.0, 0.0 ) * h * 0.85 + vec3( 0.55, 0.26, 0.05 ) * h * h + vec3( 0.5, 0.6, 0.35 ) * h * h * h * h;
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
    vec3  col = stars( d, px ) * 0.75;
    float haze = fbm( d * 2.2 + 5.0, px * 2.2 );
    col += mix( cold, warm, haze ) * 0.12 * smoothstep( 0.38, 0.80, haze );
    vec3  c = Mass - vEye;
    float b = dot( c, d ), off = length( c - d * max( b, 0.0 ) ), far = length( c ), edge = px * far;
    float beat = 0.62 + 0.45 * audioSwell + 0.42 * audioKick;
    col += ember( 0.42 ) * beat
           * ( 0.30 * exp( -max( off - Big, 0.0 ) / 26.0 ) + 0.06 * exp( -max( off - Big, 0.0 ) / 130.0 ) )
           * step( Big, off );
    float cover = ( 1.0 - smoothstep( Big - edge, Big + edge, off ) ) * step( 0.0, b );
    if ( cover > 0.0 )
    {
        float t = b - sqrt( max( Big * Big - off * off, 0.0 ) );
        vec3  n = ( d * t - c ) / Big;
        float face = max( -dot( n, d ), 0.02 ), f = px * t / ( Big * face ), a = 0.026 * time, ca = cos( a ),
              sa = sin( a );
        vec3  g = vec3( ca * n.x + sa * n.z, n.y, ca * n.z - sa * n.x );
        vec3 wob = vec3( fbm( g * 5.0, f * 5.0 ), fbm( g * 5.0 + 7.0, f * 5.0 ), fbm( g * 5.0 + 13.0, f * 5.0 ) ) - 0.5;
        float heat = smoothstep( 0.44, 0.74, fbm( g * 2.6 + 0.045 * time, f * 2.6 ) );
        float crack = 1.0 - abs( 2.0 * fbm( g * 13.0 + 1.1 * wob, f * 13.0 ) - 1.0 ),
              fine = 1.0 - abs( 2.0 * fbm( g * 47.0 + 2.0 * wob, f * 47.0 ) - 1.0 );
        float veins = smoothstep( 0.90 - 0.05 * heat, 1.0, crack ) * ( 0.16 + 0.84 * heat )
                      + 0.45 * smoothstep( 0.90, 1.0, fine ) * ( 0.15 + heat )
                            * ( 1.0 - smoothstep( 0.010, 0.030, f ) );
        float plate = fbm( g * 23.0 - 2.0 * wob, f * 23.0 ), broad = fbm( g * 6.0 + wob, f * 6.0 ),
              close = 1.0 - smoothstep( 0.0015, 0.006, f );
        if ( close > 0.0 ) // from low above it: smaller cracks between the large ones, clods
        {
            float small = 1.0 - abs( 2.0 * fbm( g * 150.0 + 4.0 * wob, f * 150.0 ) - 1.0 );
            veins += close * ( 0.55 * smoothstep( 0.86, 1.0, small ) * ( 0.10 + heat ) );
            plate *= 1.0 + close * 1.3 * ( fbm( g * 260.0, f * 260.0 ) - 0.45 );
        }
        vec3 body = vec3( 0.040, 0.027, 0.024 ) * ( 0.25 + 1.5 * plate * broad )
                    + ember( 0.12 + 0.40 * heat * plate ) * 0.52 * beat;
        body += ember( clamp( veins, 0.0, 1.0 ) * ( 0.52 + 0.34 * audioSwell ) ) * 1.30 * beat;
        body *= 0.30 + 0.70 * pow( face, 0.6 );
        body += ember( 0.35 ) * 0.22 * beat * pow( 1.0 - face, 4.0 );
        col = mix( col, body, cover );
    }
    return col;
}

/**  The light the ships throw off as they brake: sheets of it that stay behind.
 *
 * @param d     View direction (unit). (in)
 * @param dist  How far the ray goes. (in)
 *
 * @return
 *   The light.
 **/
vec3 wakes( vec3 d, float dist )
{
    vec3 sum = vec3( 0.0 ), tone = hsv2rgb( vec3( 0.60 + 0.10 * sin( hueP ), 0.62, 1.0 ) ),
         late = hsv2rgb( vec3( 0.78 + 0.10 * sin( hueP ), 0.70, 1.0 ) );
    for ( int i = 0; i < 7; ++i )
    {
        if ( i >= meshInstances )
            break;
        vec3  nose, at = ship( float( i ), nose ) - vEye;
        float t, m, off = nearest( d, at + nose * 6.0, at - nose * 120.0, t, m );
        float wide = mix( 5.0, 15.0, m ), e = loud( float( i ) ), near = smoothstep( 8.0, 60.0, t );
        float seen = smoothstep( -10.0, 14.0, dist - t ) * near;
        float brake = 0.30 + 0.70 * exp( -sceneTime / 40.0 );
        float light = ( exp( -off * off / ( wide * wide ) ) * ( 1.0 - m )
                        + 0.22 * exp( -off / ( 1.8 * wide ) ) * ( 1.0 - m ) )
                      * exp( -2.2 * m );
        sum += mix( tone, late, smoothstep( 0.0, 0.7, m ) ) * light * seen * brake
               * ( 0.45 + 0.80 * e + 0.50 * audioKick );
    }
    return sum;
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
        vec3  warm = hsv2rgb( vec3( tintP / 6.2831853, 0.62, 1.0 ) ),
              cold = hsv2rgb( vec3( tintP / 6.2831853 + 0.42, 0.55, 0.55 ) );
        vec3  P = vEye + vPos, m = Mass - P, tone = hsv2rgb( vec3( 0.60 + 0.10 * sin( hueP ), 0.60, 1.0 ) );
        float r = length( m );
        float beat = 0.62 + 0.45 * audioSwell + 0.42 * audioKick, e = loud( vKey ),
              run = onSheet( vec4( 2688.0, 2560.0, 384.0, 384.0 ) ),
              vane = onSheet( vec4( 1536.0, 384.0, 768.0, 384.0 ) );
        m /= r;
        // Half of what one sees is the dead star's red, from below, spread over a wide angle.
        float sees = 0.5 + 0.5 * dot( k.n, m );
        col = k.base * ( ember( 0.42 ) * 1.5 * beat * sees * sees + cold * 0.13 + 0.012 ) * ( 0.30 + 1.4 * k.shade );
        col += lit( k, v, normalize( vec3( 0.55, 0.62, -0.56 ) ), vec3( 0.62, 0.72, 0.95 ) );
        col += tone * vane * ( 0.10 + 0.75 * e + 0.40 * audioKick ) * ( 0.35 + 0.65 * fract( 3.0 * k.base.g + 0.2 ) )
               * ( 0.35 + 0.65 * exp( -sceneTime / 40.0 ) );
        col += k.lamps * organ( vLocal, 14.0 ) * ( 1.0 + run * 0.7 );
    }
    col += wakes( dir, vPart < 0.5 ? 1e5 : dist );

    col -= 0.62 * max( col - 0.68, 0.0 ) * step( vPart, 0.5 );
    fragColor = vec4( max( col, 0.0 ), 1.0 );
}
