#version 330 core
/*****************************************************************************\
 *                               RainPort.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  RAIN PORT: a landing field on a wet world at night, ships coming down through the rain.
 *
 *  Floodlights on tall masts, each with its halo; the concrete a mirror that draws every lamp out into a long streak.
 * One ship stands on her pad under the service arm, one comes down on her light, one goes up, a town glimmers along the
 *  horizon.
 *
 *    sceneTime     -> the ships' ways, the rain, the camera's slow walk
 *    audioSpectrum -> the terminal's windows and the town, block by block (light only)
 *    audioSwell    -> floodlights and halos (light only)
 *    audioKick     -> the running lights, a little of the wet ground's shine (light only)
 *
 *  Per entry: viewP the camera (0 across the field, 1 near the ship on her pad, 2 from the terminal's roof), tintP the
 *  floodlights' hue, wetP how much stands on the ground.  Models: Tools/shipyard/sites.py, rain_port (1000 metres are
 * one unit) and a shuttle, drawn as often as the entry has instances.
 *
 *  @author René Weller
 */

out vec4 fragColor; ///< The pixel's colour (output).

uniform float          time;                   ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float          sceneTime;              ///< Seconds since this activation (starts at 0).
uniform float          audioKick;              ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float          audioSwell;             ///< Slow loudness envelope, 0..1 (seconds).
uniform float          audioSpectrum[32];      ///< Spectrum bands, 0..1.
uniform float          audioSpectrumSlow[32];  ///< The spectrum over half a second.
uniform sampler2DArray texMeshMaterial; ///< The model's material (base colour, roughness and own light, normals).
uniform sampler2DArray texMeshMaterial2;       ///< The second model's material.
uniform int            texMeshMaterialLayers;  ///< Number of layers in texMeshMaterial.
uniform int            texMeshMaterialLayers2; ///< Number of layers in texMeshMaterial2.

uniform float tintP; ///< Hue of the nebula or the light, radians.
uniform float wetP;  ///< How much water stands on the ground, 0..1.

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

/// The floodlight masts: their places on the field in metres (Tools/shipyard/sites.py; the files are
/// mirrored in x).
const vec2 Masts[8] = vec2[8]( vec2( 170.0, -20.0 ), vec2( 150.0, 150.0 ), vec2( 20.0, 10.0 ), vec2( 40.0, 225.0 ),
                               vec2( -110.0, 90.0 ), vec2( -110.0, 235.0 ), vec2( -250.0, 90.0 ),
                               vec2( -235.0, -60.0 ) );

/**  Where a ship of the field is now (the .vert's own function).
 *
 * @param i  Which: 0 stands, 1 comes down, 2 goes up, others pass far out. (in)
 *
 * @return
 *   Its place in metres over the field.
 **/
vec3 ship( int i )
{
    float t = sceneTime;
    if ( i == 0 )
        return vec3( 95.0, 12.0, 60.0 );
    if ( i == 1 )
        return vec3( -40.0, 12.0 + 150.0 * exp( -t / 42.0 ), 150.0 + 90.0 * exp( -t / 38.0 ) );
    if ( i == 2 )
        return vec3( -165.0 - 0.0040 * t * t, 13.0 + 0.40 * t + 0.0085 * t * t, 20.0 + 0.0062 * t * t );
    float k = float( i );
    return vec3( 420.0 - 190.0 * ( k - 3.0 ) - ( 7.0 + 2.0 * k ) * t, 170.0 + 55.0 * k, 560.0 + 80.0 * k );
}

/**  A lamp of the field: the eight floodlights, then the lights under the two ships that move.
 *
 * @param i  Which, 0..9. (in)
 * @param c  Its colour and strength. (out)
 *
 * @return
 *   Its place in metres.
 **/
vec3 lamp( int i, out vec3 c )
{
    if ( i < 8 )
    {
        c = mix( vec3( 1.0, 0.93, 0.82 ), hsv2rgb( vec3( tintP / 6.2831853, 0.65, 1.0 ) ),
                 mod( float( i ), 3.0 ) < 0.5 ? 0.85 : 0.35 )
            * ( 1.25 + 0.46 * audioSwell + 0.30 * audioKick );
        return vec3( Masts[i].x, 46.0, Masts[i].y );
    }
    vec3 p = ship( i - 7 );
    c = vec3( 0.62, 0.80, 1.0 ) * ( 1.0 + 0.25 * audioSwell ) * smoothstep( 12.0, 26.0, p.y );
    return p - vec3( 0.0, 9.0, 0.0 );
}

/**  The night over the field: low cloud lit from below, a town along the horizon, haze.
 *
 * @param d      View direction (unit). (in)
 * @param px     Width of a pixel in radians. (in)
 * @param built  1 with the town's blocks, 0 with their glow alone (in the wet ground). (in)
 *
 * @return
 *   Its light.
 **/
vec3 night( vec3 d, float px, float built )
{
    float e = max( d.y, 0.0 );
    vec3  town = mix( vec3( 1.0, 0.58, 0.28 ), hsv2rgb( vec3( tintP / 6.2831853, 0.55, 1.0 ) ), 0.35 );
    vec2  q = d.xz / ( e + 0.10 );
    float n = fbm( vec3( q * 0.55 + vec2( 0.012, 0.004 ) * time, 3.0 ), px * 0.55 / ( e + 0.10 ) );
    float m = fbm( vec3( q * 1.6 + 2.0 * n + vec2( 0.018, 0.0 ) * time, 9.0 ), px * 1.6 / ( e + 0.10 ) );
    float dens = smoothstep( 0.28, 0.78, 0.6 * n + 0.4 * m );
    vec3  col = mix( vec3( 0.032, 0.042, 0.072 ), town * 0.42 + vec3( 0.03, 0.05, 0.09 ), dens * exp( -1.9 * e ) );
    col += town * 0.32 * exp( -9.0 * e );
    // the town: blocks of lit windows, each block with a band of its own
    float a = atan( d.x, d.z ) * 34.059158, block = mod( floor( a ), 214.0 ), f = fract( a ); // 214 of them all round
    vec3  h = vec3( hash13( vec3( block, 1.0, 5.0 ) ), hash13( vec3( block, 2.0, 5.0 ) ),
                    hash13( vec3( block, 3.0, 5.0 ) ) );
    float tall = 0.008 + 0.034 * h.x * h.x,
          wall = smoothstep( 0.0, 0.05, f ) * ( 1.0 - smoothstep( 0.55 + 0.4 * h.y, 0.62 + 0.4 * h.y, f ) );
    float body = wall * ( 1.0 - smoothstep( tall - px, tall + px, d.y ) );
    vec2  c = vec2( f * 6.0, d.y * 190.0 );
    float win = step( 0.45, hash13( vec3( floor( c ), block ) ) )
                * smoothstep( 0.0, 0.2, 0.42 - abs( fract( c.x ) - 0.5 ) )
                * smoothstep( 0.0, 0.2, 0.38 - abs( fract( c.y ) - 0.5 ) );
    win = mix( win, 0.20, smoothstep( 0.3, 0.8, px * 190.0 ) );
    float hear = clamp( 1.6 * audioSpectrumSlow[int( h.z * 23.0 )], 0.0, 1.0 );
    vec3  glow = mix( vec3( 1.0, 0.72, 0.40 ), vec3( 0.65, 0.80, 1.0 ), step( 0.7, h.y ) );
    col = mix( col, col * 0.35 + glow * win * ( 0.45 + 0.90 * hear ), body * built * step( -0.01, d.y ) );
    return col;
}

/**  The wet field at a place: what the lamps light and what the water mirrors.
 *
 * @param p     The place in metres. (in)
 * @param d     View direction (unit). (in)
 * @param base  The ground's own colour. (in)
 * @param foot  Width of a pixel there in metres. (in)
 * @param px    Width of a pixel in radians. (in)
 *
 * @return
 *   The light that comes from it.
 **/
vec3 field( vec3 p, vec3 d, vec3 base, float foot, float px )
{
    float pool = smoothstep( 0.62 - 0.30 * wetP, 0.72 - 0.22 * wetP, fbm( vec3( p.xz * 0.035, 1.0 ), foot * 0.035 ) );
    vec3  r = vec3( d.x, abs( d.y ), d.z ); // the mirrored ray
    float graze = pow( 1.0 - max( -d.y, 0.0 ), 4.0 ), shine = ( 0.10 + 0.90 * graze ) * mix( 0.45, 1.0, pool );
    vec3  col = night( r, px * 2.0, 0.0 ) * shine * 0.85;
    vec2  flat_ = normalize( d.xz + 1e-5 );
    for ( int i = 0; i < 10; ++i )
    {
        vec3  c, l = lamp( i, c ) - p;
        float r2 = dot( l, l ), high = max( l.y, 0.0 ) / sqrt( r2 );
        col += base * c * high * 5200.0 / ( r2 + 1500.0 );
        // its mirror image, drawn out towards us by the ruffled water
        float along = dot( l.xz, flat_ ), across = dot( l.xz, vec2( -flat_.y, flat_.x ) );
        float want = atan( l.y, max( along, 1.0 ) ), have = asin( clamp( r.y, 0.0, 1.0 ) );
        float side = across / max( along, 8.0 ), tight = mix( 0.050, 0.020, pool ) + 1.5 * px,
              tall = mix( 0.30, 0.16, pool );
        float streak = exp( -side * side / ( tight * tight ) ) * exp( -pow( ( have - want ) / tall, 2.0 ) )
                       * smoothstep( 0.0, 20.0, along );
        col += c * streak * shine * 0.85 * ( 1.0 + 0.18 * audioKick );
    }
    return col;
}

/**  The rain and the halos the lamps have in it.
 *
 * @param d     View direction (unit). (in)
 * @param px    Width of a pixel in radians. (in)
 * @param dist  Where the ray ends, in metres. (in)
 *
 * @return
 *   Their light.
 **/
vec3 rain( vec3 d, float px, float dist )
{
    vec3 sum = vec3( 0.0 ), eye = vEye * 5.0;
    for ( int i = 0; i < 10; ++i )
    {
        vec3  c, l = lamp( i, c ) - eye;
        float t = dot( l, d ), off = length( l - d * t ), far = length( l );
        float seen = smoothstep( -8.0, 25.0, dist - t ) * smoothstep( 0.0, 10.0, t );
        sum += c * seen
               * ( 0.55 * exp( -off * off / ( 6.0 + 9.0 * px * px * far * far ) ) + 0.17 * exp( -off / 9.0 )
                   + 0.060 * exp( -off / 34.0 ) );
    }
    vec3  drops = vec3( 0.0 );
    float a = atan( d.x, d.z ) + 0.05 * d.y;
    for ( int i = 0; i < 3; ++i ) // three curtains: long threads, each on a line of its own
    {
        // (a whole number of lines all round, or a curtain is cut where the angle starts over)
        float lines = 289.0 + 239.0 * float( i ), k = lines / 6.2831853, x = a * k + 5.0 * float( i ), col = floor( x ),
              own = mod( col, lines );
        float h = hash13( vec3( own, float( i ), 2.0 ) ), h2 = hash13( vec3( own, float( i ), 9.0 ) );
        float y = d.y / sqrt( max( 1.0 - d.y * d.y, 0.05 ) ) * ( 1.1 + 0.5 * float( i ) ) + ( 1.15 + 0.35 * h ) * time
                  + 7.0 * h2;
        float s = fract( y ), thread = smoothstep( 0.0, 0.30, s ) * ( 1.0 - smoothstep( 0.30, 0.52, s ) );
        float off = ( x - col - 0.5 - 0.5 * ( h2 - 0.5 ) ) / max( 0.055, 1.1 * px * k );
        drops += vec3( thread * exp( -off * off ) * min( 1.0, 0.055 / ( 1.1 * px * k ) ) * ( 1.0 - 0.2 * float( i ) ) );
    }
    return sum + drops * ( 0.050 + 0.42 * min( sum, vec3( 0.8 ) ) );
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
    if ( d.y > -0.002 )
        return night( d, px, 1.0 );
    float t = -vEye.y * 5.0 / d.y; // the field goes on beyond the model
    vec3  p = vEye * 5.0 + d * t;
    vec3  col = field( vec3( p.x, 0.0, p.z ), d, vec3( 0.105, 0.105, 0.110 ), px * t / max( -d.y, 0.02 ), px );
    return mix( col, night( vec3( d.x, 0.004, d.z ), px, 0.0 ), 1.0 - exp( -t / 900.0 ) );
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
        vec3  p = ( vPos + vEye ) * 5.0; // metres
        float ground = ( 1.0 - step( 1.5, vPart ) ) * ( 1.0 - smoothstep( 0.6, 1.4, p.y ) )
                       * smoothstep( 0.7, 0.9, k.n.y );
        vec3  amb = vec3( 0.12, 0.125, 0.16 ) + 0.07 * hsv2rgb( vec3( tintP / 6.2831853, 0.5, 1.0 ) );
        col = k.base * amb * ( 0.35 + 1.4 * k.shade ) * ( 0.8 + 0.4 * audioSwell );
        if ( ground > 0.5 )
            col = field( vec3( p.x, 0.0, p.z ), dir, k.base * 0.75, px * dist * 5.0 / max( -dir.y, 0.02 ), px );
        else
        {
            k.rough *= 0.65; // everything is wet
            for ( int i = 0; i < 10; ++i )
            {
                vec3  c, l = lamp( i, c ) - p;
                float r2 = dot( l, l );
                col += lit( k, v, l / sqrt( r2 + 1.0 ), c * 6200.0 / ( r2 + 1900.0 ) );
            }
        }
        float run = onSheet( vec4( 2688.0, 2560.0, 384.0, 384.0 ) ),
              drive = onSheet( vec4( 2304.0, 2560.0, 384.0, 384.0 ) );
        col += k.lamps * organ( vLocal, vPart > 1.5 ? 12.0 : 0.045 )
               * ( 1.5 + 0.4 * audioSwell + run * ( 0.6 + 0.6 * audioKick ) + 1.2 * drive );
        col = mix( col, night( vec3( dir.x, max( dir.y, 0.004 ), dir.z ), px, 0.0 ), 1.0 - exp( -dist * 5.0 / 900.0 ) );
    }
    col += rain( dir, px, vPart < 0.5 ? ( dir.y < -0.002 ? -vEye.y * 5.0 / dir.y : 1e5 ) : dist * 5.0 );
    fragColor = vec4( max( col, 0.0 ), 1.0 );
}
