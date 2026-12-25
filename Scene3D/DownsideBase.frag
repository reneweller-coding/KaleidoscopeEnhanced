#version 330 core
/*****************************************************************************\
 *                             DownsideBase.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  DOWNSIDE BASE: houses of cloth in the mud, trees a hundred metres high, and rain, always rain.
 *
 *  The ones who live up there on the station call it the bottom.  Tubes lead from house to house, planks over the mud,
 * lamps stand on poles, somebody in a rain coat goes to look at the pumps.  Over it stand trees on roots that a truck
 * could drive under, and on their trunks sits something that shines.
 *
 *    sceneTime     -> the rain, the camera's way, the leaves
 *    sceneProgress -> the camera's way
 *    audioSpectrum -> the shining shelves on the trunks, tree by tree one band; the lamps (light only)
 *    audioSwell    -> the dusk between the trees (light only)
 *    audioKick     -> the lamps on their poles (light only)
 *    audioChromaHue-> the shelves' colour, through hueP
 *
 *  Per entry: viewP 0 along the planks, 1 from under the roots, 2 from among the branches; hueP what shines on the
 * trunks, tintP the hue of the dusk.  Model: Tools/shipyard/dark.py, mud_base, metres.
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
uniform float viewP; ///< Which of the scene's camera places (see the file description of the .frag).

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

const int  Poles = 7;  ///< How many lamps stand on poles.
const int  Trees = 10; ///< How many of the trees shine.
const vec3 Tree[Trees] = vec3[Trees](
    vec3( 58.0, 46.0, 1.25 ), vec3( -64.0, 78.0, 1.40 ), vec3( 96.0, 128.0, 1.30 ), vec3( -22.0, 150.0, 1.50 ),
    vec3( -118.0, -4.0, 1.20 ), vec3( 128.0, -26.0, 1.35 ), vec3( 30.0, -96.0, 1.10 ), vec3( -84.0, -92.0, 1.25 ),
    vec3( 86.0, -118.0, 1.40 ), vec3( -150.0, 96.0, 1.40 ) ); ///< Where they stand
                                                              ///< and how large they
                                                              ///< are (TREES in
                                                              ///< Tools/shipyard/dark.py,
                                                              ///< mirrored in x).

/**  What a tree's shelves shine with.
 *
 * @param i  Which tree. (in)
 *
 * @return
 *   The light.
 **/
vec3 shine( int i )
{
    float h = fract( 0.618 * float( i ) + 0.2 );
    int   band = 1 + ( i * 7 ) % 22;
    float e = clamp( 1.6 * ( 0.8 * audioSpectrumSlow[band] + 0.2 * audioSpectrum[band] ), 0.0, 1.0 );
    return hsv2rgb( vec3( hueP / 6.2831853 + 0.16 * ( h - 0.5 ), 0.62, 1.0 ) ) * ( 0.30 + 1.10 * e + 0.22 * audioKick );
}

/**  A lamp on its pole (POLES in Tools/shipyard/dark.py; the file is mirrored in x).
 *
 * @param i  Which. (in)
 * @param c  Its light. (out)
 *
 * @return
 *   Its place, metres.
 **/
vec3 lamp( int i, out vec3 c )
{
    vec2  at[Poles] = vec2[Poles]( vec2( 8.0, 2.0 ), vec2( -24.0, -16.0 ), vec2( 34.0, -24.0 ), vec2( -52.0, 34.0 ),
                                   vec2( 6.0, 62.0 ), vec2( 62.0, 22.0 ), vec2( -30.0, 78.0 ) );
    float e = clamp( 1.5 * audioSpectrumSlow[2 + 3 * i], 0.0, 1.0 );
    c = vec3( 1.0, 0.70, 0.38 ) * ( 0.62 + 0.40 * e + 0.42 * audioKick )
        * ( 1.0 + 0.05 * sin( ( 1.0 + 0.2 * float( i ) ) * time ) );
    return vec3( at[i].x, 8.3, at[i].y );
}

/**  The colours of the dusk.
 *
 * @param low   Near the ground. (out)
 * @param high  Up between the crowns. (out)
 **/
void dusk( out vec3 low, out vec3 high )
{
    float swell = 0.72 + 0.50 * audioSwell + 0.16 * audioKick;
    if ( viewP > 1.5 ) // from above there is more mist between the eye and the ground
        swell *= 1.45;
    low = hsv2rgb( vec3( tintP / 6.2831853, 0.40, 0.250 ) ) * swell;
    high = hsv2rgb( vec3( tintP / 6.2831853 + 0.07, 0.48, 0.430 ) ) * swell;
}

/**  What is to be seen where nothing stands: mist, and trunks behind trunks in it.
 *
 * @param d   View direction (unit). (in)
 * @param px  Width of a pixel in radians. (in)
 *
 * @return
 *   The light.
 **/
vec3 mist( vec3 d, float px )
{
    vec3 low, high;
    dusk( low, high );
    vec3  col = mix( low, high, smoothstep( -0.05, 0.55, d.y ) );
    float a = atan( d.x, d.z );
    for ( int i = 0; i < 3; ++i )
    {
        // (a whole number of trees all round)
        float trees = i == 0 ? 113.0 : i == 1 ? 82.0
                                              : 50.0,
              k = trees / 6.2831853, x = a * k + 0.10 * k * d.y * sin( 3.0 * a + float( i ) ) + 13.0 * float( i ),
              cell = floor( x );
        float h = hash13( vec3( mod( cell, trees ), float( i ), 3.0 ) ),
              wide = 0.07 + 0.16 * hash13( vec3( mod( cell, trees ), float( i ), 8.0 ) ),
              off = abs( x - cell - 0.5 - 0.3 * ( h - 0.5 ) );
        wide *= 1.0 + 0.9 * exp( -max( d.y, 0.0 ) / 0.045 ); // they stand on roots
        float trunk = 1.0 - smoothstep( wide - 1.5 * px * k, wide + 0.06 + 1.5 * px * k, off );
        col = mix( col, col * 0.50 + low * 0.12, trunk * step( h, 0.44 ) * ( 0.42 + 0.20 * float( i ) ) );
    }
    return col;
}

/**  Mud and water: ground where nothing else is.
 *
 * @param p     The place, metres. (in)
 * @param n     The ground's normal. (in)
 * @param d     The ray's direction (unit). (in)
 * @param foot  Width of a pixel there, metres. (in)
 * @param open  Share of the sky it sees. (in)
 * @param px    Width of a pixel in radians. (in)
 *
 * @return
 *   Its light.
 **/
vec3 mud( vec3 p, vec3 n, vec3 d, float foot, float open, float px )
{
    float rut = fbm( vec3( p.xz * 0.45, 1.0 ), foot * 0.45 ), broad = fbm( vec3( p.xz * 0.075, 5.0 ), foot * 0.075 );
    float pool = smoothstep( 0.50, 0.58, broad + 0.20 * ( 0.5 - rut ) - 0.10 * max( p.y, 0.0 ) );
    vec3  base = mix( vec3( 0.085, 0.062, 0.042 ), vec3( 0.155, 0.118, 0.080 ), rut ), low, high;
    dusk( low, high );
    vec2  e = vec2( 0.45, 0.0 );
    float hx = fbm( vec3( ( p.xz + e.xy ) * 0.45, 1.0 ), foot * 0.45 ),
          hz = fbm( vec3( ( p.xz + e.yx ) * 0.45, 1.0 ), foot * 0.45 );
    vec3  m = normalize( mix( n + vec3( ( rut - hx ) * 1.6, 0.0, ( rut - hz ) * 1.6 ), vec3( 0.0, 1.0, 0.0 ), pool ) ),
          r = reflect( d, m );
    r.y = abs( r.y );
    float graze = pow( 1.0 - max( dot( -d, m ), 0.0 ), 4.0 ), shine = ( 0.06 + 0.80 * graze ) * mix( 0.22, 1.0, pool );
    vec3  col = base * ( low + high ) * 2.2 * ( 0.35 + 0.9 * open ) + mist( normalize( r ), px * 3.0 ) * shine;
    vec2  flat_ = normalize( d.xz + 1e-5 );
    for ( int i = 0; i < Poles; ++i )
    {
        vec3  c, l = lamp( i, c ) - p;
        float r2 = dot( l, l );
        col += base * c * max( dot( normalize( l ), m ), 0.0 ) * 260.0 / ( r2 + 80.0 );
        float along = dot( l.xz, flat_ ), across = dot( l.xz, vec2( -flat_.y, flat_.x ) );
        float want = atan( l.y, max( along, 0.5 ) ), have = asin( clamp( r.y, 0.0, 1.0 ) ),
              side = across / max( along, 3.0 );
        float tight = mix( 0.10, 0.035, pool ) + 1.5 * px, tall = mix( 0.34, 0.20, pool );
        col += c * exp( -side * side / ( tight * tight ) ) * exp( -pow( ( have - want ) / tall, 2.0 ) )
               * smoothstep( 0.0, 5.0, along ) * shine * 0.85;
    }
    return col;
}

/**  The rain and the halos the lamps have in it.
 *
 * @param d     View direction (unit). (in)
 * @param px    Width of a pixel in radians. (in)
 * @param dist  Where the ray ends, metres. (in)
 *
 * @return
 *   Their light.
 **/
vec3 rain( vec3 d, float px, float dist )
{
    vec3 sum = vec3( 0.0 );
    for ( int i = 0; i < Poles; ++i )
    {
        vec3  c, l = lamp( i, c ) - vEye;
        float t = dot( l, d ), off = length( l - d * t ), far = length( l );
        float seen = smoothstep( -1.6, 3.0, dist - t ) * smoothstep( 0.0, 4.0, t );
        sum += c * seen * exp( -far / 120.0 )
               * ( 0.50 * exp( -off * off / ( 0.35 + 9.0 * px * px * far * far ) ) + 0.17 * exp( -off / 1.7 )
                   + 0.060 * exp( -off / 7.0 ) );
    }
    for ( int i = 0; i < Trees; ++i ) // the mist round the trees that shine
    {
        float t, m, h = Tree[i].z,
                    off = nearest( d, vec3( Tree[i].x, 6.0 * h, Tree[i].y ) - vEye,
                                   vec3( Tree[i].x, 42.0 * h, Tree[i].y ) - vEye, t, m );
        sum += shine( i ) * exp( -t / 90.0 ) * ( 0.10 * exp( -off / 5.0 ) + 0.05 * exp( -off / 16.0 ) )
               * smoothstep( -4.0, 8.0, dist - t ) * smoothstep( 2.0, 14.0, t );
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
    return sum + drops * ( 0.030 + 0.40 * min( sum, vec3( 0.8 ) ) );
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
    if ( d.y > -0.004 )
        return mist( d, px );
    float t = vEye.y / -d.y; // the mud goes on beyond the model
    vec3  p = vEye + d * t;
    return mix( mud( vec3( p.x, 0.0, p.z ), vec3( 0.0, 1.0, 0.0 ), d, px * t / max( -d.y, 0.02 ), 0.6, px ),
                mist( vec3( d.x, 0.0, d.z ), px ), 1.0 - exp( -t / 105.0 ) );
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
        vec3  P = vLocal, low, high, tree;
        float ground = onSheet( vec4( 1536.0, 1536.0, 1536.0, 512.0 ) ),
              leaf = onSheet( vec4( 2304.0, 2944.0, 768.0, 128.0 ) ),
              shelf = onSheet( vec4( 2304.0, 2560.0, 384.0, 384.0 ) ),
              run = onSheet( vec4( 2688.0, 2560.0, 384.0, 384.0 ) );
        dusk( low, high );
        if ( ground > 0.5 )
            col = mud( P, normalize( vNormal ), dir, px * dist / max( -dir.y, 0.03 ), k.shade, px );
        else
        {
            k.rough *= 0.62; // everything is wet
            if ( leaf > 0.5 )
                k.base = dot( k.base, vec3( 0.33 ) )
                         * mix( vec3( 0.70, 1.05, 0.95 ), vec3( 1.10, 0.95, 1.05 ), valueNoise3( P * 0.16 ) );
            col = k.base * mix( low, high, 0.5 + 0.5 * k.n.y ) * 3.4 * ( 0.25 + 1.2 * k.shade );
            for ( int i = 0; i < Poles; ++i )
            {
                vec3  c, l = lamp( i, c ) - P;
                float r2 = dot( l, l );
                col += lit( k, v, l / sqrt( r2 + 0.2 ), c * 1050.0 / ( r2 + 170.0 ) );
            }
            int   mine = 0; // the tree this belongs to
            float best = 1e9;
            for ( int i = 0; i < Trees; ++i )
            {
                vec2  o = P.xz - Tree[i].xy;
                float r2 = dot( o, o );
                if ( r2 < best )
                {
                    best = r2;
                    mine = i;
                }
            }
            tree = shine( mine );
            if ( shelf > 0.5 )
            {
                // Brightest at the rim, gills under it, some of them dimmer than others.
                float gills = 0.72 + 0.28 * valueNoise3( vec3( P.x * 9.0, P.y * 1.5, P.z * 9.0 ) ),
                      face = abs( dot( k.n, v ) );
                col = mix( tree, vec3( dot( tree, vec3( 0.4 ) ) ), 0.25 * ( 1.0 - face ) ) * gills
                      * ( 0.40 + 0.55 * valueNoise3( P * 0.9 ) + 0.45 * ( 1.0 - face ) );
            }
            else
            {
                float r = sqrt( best );
                col += k.base * tree * 1.7 * exp( -max( r - 5.0, 0.0 ) / 9.0 ) * smoothstep( 1.0, 16.0, P.y + 6.0 )
                       * ( 0.3 + k.shade );
                col += k.lamps * ( 0.90 + run * ( 0.5 + 0.5 * audioKick ) );
            }
        }
        col = mix( col, mist( vec3( dir.x, max( dir.y, 0.0 ), dir.z ), px ), 1.0 - exp( -dist / 105.0 ) );
    }
    col += rain( dir, px, vPart < 0.5 ? ( dir.y < -0.004 ? vEye.y / -dir.y : 1e4 ) : dist );

    col -= 0.62 * max( col - 0.68, 0.0 ) * step( vPart, 0.5 );
    fragColor = vec4( max( col, 0.0 ), 1.0 );
}
