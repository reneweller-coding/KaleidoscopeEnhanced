#version 330 core
/*****************************************************************************\
 *                            AuroraCrossing.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  AURORA CROSSING: a ship crossing the night side at the height where the aurora stands.
 *
 *  Curtains three hundred kilometres high, green at their feet and red where they thin out, fold and unfold on both
 * sides; the ship's hull takes their colours.  Below, clouds and the lights of towns; ahead, along the edge of the
 * world, a line of morning.
 *
 *  The curtains are marched: a sheet stands where a drifting pattern over the ground crosses nought, and the ray goes
 * ahead by as much as it is away from the next sheet, so thin ones are not missed.
 *
 *    sceneTime     -> the flight (a constant pace), the curtains' folding
 *    audioSpectrum -> the rays in the curtains: along each sheet every stretch follows one band (light only)
 *    audioSwell    -> the curtains (light only)
 *    audioKick     -> their lower hems (light only)
 *    audioChromaHue-> their colours a little, through hueP
 *
 *  Per entry: viewP 0 behind the ship, 1 beside it, 2 from high above; tintP the green's turn towards blue or yellow.
 *  Model: a ship (Tools/shipyard).
 *
 *  @author René Weller
 */

out vec4 fragColor; ///< The pixel's colour (output).

uniform float          time;                  ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float          sceneTime;             ///< Seconds since this activation (starts at 0).
uniform float          audioKick;             ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float          audioSwell;            ///< Slow loudness envelope, 0..1 (seconds).
uniform float          audioSpectrum[32];     ///< Spectrum bands, 0..1.
uniform float          audioSpectrumSlow[32]; ///< The spectrum over half a second.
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

const float World = 900.0;                       ///< Radius of the world, in units of ten kilometres.
const float Fold = 0.064; ///< How close the curtains hang: units of the pattern for one of the world's.
const vec3  Dawn = vec3( 0.240, -0.140, 0.961 ); ///< Direction to the sun behind the edge of the world (unit).

/**  The camera's height over the ground.
 *
 * @return
 *   The height, in units of ten kilometres.
 **/
float height()
{
    return viewP > 1.5 ? 74.0 : 25.0;
}

/**  The pattern over the ground whose noughts are the curtains.
 *
 * @param q  Place over the ground, in hundreds of kilometres. (in)
 *
 * @return
 *   Its value and its slope along both axes.
 **/
vec3 sheets( vec2 q )
{
    float t = 0.055 * time;
    // A few waves across each other: smooth, never repeating, the slope written down with it.
    float a = 0.55 * q.y + 1.3 * t, b = 0.23 * q.y - 0.31 * q.x - 0.8 * t, c = 1.27 * q.y + 0.42 * q.x + 2.1 * t;
    float f = 0.62 * q.x + 1.15 * sin( a ) + 0.90 * sin( b ) + 0.26 * sin( c );
    vec2  g = vec2( 0.62 - 0.90 * 0.31 * cos( b ) + 0.26 * 0.42 * cos( c ),
                    1.15 * 0.55 * cos( a ) + 0.90 * 0.23 * cos( b ) + 0.26 * 1.27 * cos( c ) );
    return vec3( f, g );
}

/**  The aurora along a ray.
 *
 * @param d     The ray's direction (unit). (in)
 * @param dist  How far it goes. (in)
 * @param px    Width of a pixel in radians. (in)
 *
 * @return
 *   Its light.
 **/
vec3 aurora( vec3 d, float dist, float px )
{
    float H = height(), way = 5.5 * sceneTime;
    vec3  o = vec3( 0.0, World + H, 0.0 );
    float b = dot( o, d ), top = World + 58.0, low = World + 9.0;
    float k = b * b - dot( o, o ) + top * top;
    if ( k <= 0.0 )
        return vec3( 0.0 );
    k = sqrt( k );
    float t0 = max( -b - k, 0.0 ), t1 = -b + k;
    float g = b * b - dot( o, o ) + low * low;
    if ( g > 0.0 && b < 0.0 )
        t1 = min( t1, -b - sqrt( g ) );
    t1 = min( min( t1, dist ), 460.0 );
    if ( t1 <= t0 )
        return vec3( 0.0 );
    float t = t0 + 0.3;
    vec3  sum = vec3( 0.0 );
    vec3  foot = hsv2rgb( vec3( 0.385 + 0.10 * sin( tintP ), 0.80, 1.0 ) ),
          crown = hsv2rgb( vec3( 0.93 + 0.05 * sin( hueP ), 0.78, 1.0 ) );
    for ( int i = 0; i < 84; ++i )
    {
        if ( t >= t1 )
            break;
        vec3  q = o + d * t;
        float r = length( q ), h = r - World; // height over the ground, units of ten kilometres
        vec2  s = ( q.xz + vec2( 0.0, way ) ) * Fold;
        vec3  f = sheets( s );
        float x = f.x - 3.14159265 * floor( f.x / 3.14159265 + 0.5 ); // how far from the nearest nought
        float slope = max( length( f.yz ), 0.25 ) * Fold;
        float off = abs( x ) / slope; // about the distance to the sheet, in units
        float thick = 0.55 + 0.0035 * t;
        float flat_ = max( length( d.xz ), 0.12 );
        float go = max( 0.70 * thick, 0.62 * off ) / flat_;
        go = min( go, 9.0 + 0.05 * t );
        // Where a sheet is born the pattern is flat: it grows there.  Close to the camera it thins to a veil: one flies
        // through them, and a bright one would sweep across the picture within a few frames.
        float dens = exp( -off * off / ( thick * thick ) ) * smoothstep( 0.12, 0.50, length( f.yz ) )
                     * smoothstep( 1.0, 20.0, t );
        if ( dens > 0.004 )
        {
            // Along the sheet: rays, each stretch with a band of its own; upwards green, then red, thinning.
            float along = dot( s, normalize( vec2( -f.z, f.y ) + 1e-4 ) ), line = s.y * 1.0 + 0.35 * s.x;
            float ray = valueNoise3( vec3( line * 14.0, floor( f.x / 3.14159265 + 0.5 ) * 7.0, 0.22 * time ) );
            ray = mix( 0.6, ray, 1.0 - smoothstep( 0.2, 0.9, px * t * Fold * 14.0 ) );
            float u = 15.0 + 15.0 * sin( line * 1.7 + 0.10 * time + floor( f.x / 3.14159265 + 0.5 ) * 2.3 );
            int   m = int( clamp( u, 0.0, 30.0 ) );
            float e = mix( audioSpectrumSlow[m], audioSpectrumSlow[min( m + 1, 31 )], fract( clamp( u, 0.0, 30.0 ) ) );
            float tall = 12.0 + 21.0 * ray + 9.0 * clamp( e, 0.0, 1.0 );
            float y = ( h - 10.0 ) / tall;
            float shape = smoothstep( -0.08, 0.05, y ) * exp( -1.9 * max( y, 0.0 ) );
            float hem = exp( -pow( ( y - 0.05 ) / 0.10, 2.0 ) );
            vec3  tone = mix( foot, crown, smoothstep( 0.35, 1.5, y ) );
            float bright = ( 0.35 + 0.9 * ray ) * ( 0.55 + 0.9 * clamp( 1.3 * e, 0.0, 1.0 ) );
            sum += tone * dens * ( shape * bright + hem * ( 0.30 + 0.35 * audioKick ) * ray )
                   * min( go, 2.0 * thick / flat_ ) * exp( -t / 300.0 );
        }
        t += go;
    }
    sum *= 0.66 * ( 0.66 + 0.46 * audioSwell + 0.34 * audioKick );
    return sum / ( 1.0 + 0.42 * max( sum.r, max( sum.g, sum.b ) ) );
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
    vec3  o = vec3( 0.0, World + height(), 0.0 );
    float b = dot( o, d ), k = b * b - dot( o, o ) + World * World;
    float rim = sqrt( max( dot( o, o ) - b * b, 0.0 ) ) - World; // how high over the ground the ray passes
    float glow = pow( max( dot( normalize( vec3( d.x, 0.0, d.z ) ), normalize( vec3( Dawn.x, 0.0, Dawn.z ) ) ), 0.0 ),
                      3.0 );
    vec3  col = stars( d, px ) * smoothstep( 0.0, 9.0, rim );
    // The air along the edge of the world: a thin green line of its own, and the morning under it.
    float air = b < 0.0 ? 1.0 : 0.0;
    col += air
           * ( vec3( 0.05, 0.13, 0.09 ) * exp( -pow( ( rim - 9.5 ) / 1.6, 2.0 ) )
               + vec3( 0.05, 0.10, 0.20 ) * exp( -max( rim, 0.0 ) / 4.0 ) );
    col += air * glow
           * ( vec3( 1.0, 0.46, 0.16 ) * exp( -max( rim, 0.0 ) / 1.6 )
               + vec3( 0.20, 0.34, 0.70 ) * exp( -max( rim, 0.0 ) / 6.0 ) )
           * ( 0.85 + 0.25 * audioSwell );
    if ( k > 0.0 && b < 0.0 )
    {
        float t = -b - sqrt( k ), face = max( -dot( normalize( o + d * t ), d ), 0.02 ), f = px * t / face;
        vec2  s = ( o + d * t ).xz + vec2( 0.0, 5.5 * sceneTime );
        float cloud = smoothstep( 0.42, 0.74, fbm( vec3( s * 0.018, 0.01 * time ), f * 0.018 ) );
        float land = smoothstep( 0.47, 0.53, fbm( vec3( s * 0.006 + 31.0, 4.0 ), f * 0.006 ) );
        float town = smoothstep( 0.63, 0.86, fbm( vec3( s * 0.22, 9.0 ), f * 0.22 ) )
                     * smoothstep( 0.45, 0.66, fbm( vec3( s * 0.030 + 7.0, 2.0 ), f * 0.030 ) );
        // The curtains' light on the clouds under them.
        vec3  q = sheets( s * Fold );
        float over = exp( -abs( q.x - 3.14159265 * floor( q.x / 3.14159265 + 0.5 ) ) * 1.6 );
        col = mix( vec3( 0.006, 0.012, 0.024 ), vec3( 0.020, 0.026, 0.030 ), land )
              + cloud * vec3( 0.045, 0.055, 0.075 );
        col += ( 0.25 + cloud ) * hsv2rgb( vec3( 0.385 + 0.10 * sin( tintP ), 0.75, 1.0 ) ) * over * 0.14
               * ( 0.7 + 0.6 * audioSwell );
        col += vec3( 1.0, 0.70, 0.36 ) * town * land * ( 1.0 - 0.8 * cloud ) * 0.9;
        float haze = exp( -face * 7.0 );
        col = mix( col, vec3( 0.045, 0.085, 0.13 ) + glow * vec3( 0.85, 0.42, 0.18 ) * haze, haze );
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
        Skin k = skin( texMeshMaterial, texMeshMaterialLayers );
        k.lamps *= organ( vLocal, 14.0 );
        // Four places round the hull tell what the curtains throw on it.
        vec3  foot = hsv2rgb( vec3( 0.385 + 0.10 * sin( tintP ), 0.72, 1.0 ) ),
              crown = hsv2rgb( vec3( 0.93 + 0.05 * sin( hueP ), 0.70, 1.0 ) );
        float way = 5.5 * sceneTime * Fold;
        vec3  f = sheets( vec2( 0.0, way + 0.8 ) );
        float near = exp( -1.2 * abs( sin( f.x ) ) ); // both without a step half way between two sheets
        vec3  l = normalize( vec3( -f.y / sqrt( f.y * f.y + 0.08 ) * sin( 2.0 * f.x ), 0.25, 0.3 ) );
        vec3  dawn = normalize( vec3( Dawn.x, 0.10, Dawn.z ) );
        col = k.base
              * ( vec3( 0.24, 0.27, 0.36 ) + foot * ( 0.40 + 0.80 * near ) * ( 0.7 + 0.5 * k.n.y * -1.0 )
                  + crown * 0.14 * max( k.n.y, 0.0 ) )
              * ( 0.35 + 1.4 * k.shade ) * ( 0.75 + 0.45 * audioSwell );
        col += lit( k, v, l, ( foot * ( 1.8 + 3.2 * near ) + 0.5 ) * ( 0.7 + 0.5 * audioSwell + 0.35 * audioKick ) );
        col += lit( k, v, dawn, vec3( 3.4, 2.0, 1.15 ) );
        col += k.lamps
               * ( 1.5 + 0.4 * audioSwell
                   + onSheet( vec4( 2688.0, 2560.0, 384.0, 384.0 ) ) * ( 0.8 + 0.6 * audioKick ) );
    }
    col += aurora( dir, vPart < 0.5 ? 1e4 : dist, px );
    fragColor = vec4( max( col, 0.0 ), 1.0 );
}
