#version 330 core
/*****************************************************************************\
 *                              HoopEclipse.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  HOOP ECLIPSE: seen from outside, a ring land's sun goes down behind the wall that holds its air.
 *
 *  The near side of the ring lies across the picture like a dark bank, its bare floor with a few lights turned to us.
 * The sun sinks towards its edge; the air along the wall catches fire, first a point, then a line from one side of the
 *  picture to the other, and when the sun is gone the line goes on glowing.  Far behind lies the sunlit land.
 *
 *    sceneTime     -> the camera's way down (the sun sets at an even pace), the land's turning, the ship's way
 *    audioSpectrum -> the line of fire: each stretch of it one part of the spectrum (light only)
 *    audioSwell    -> the corona
 *    audioKick     -> the ship's lights (light only)
 *
 *  Per entry: viewP 0 level, 1 from close by, 2 aslant; tintP the hue of the sky; sizeP the ship.  Models:
 *  Tools/shipyard/glide.py.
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

uniform float viewP; ///< Which of the scene's camera places (see the file description of the .frag).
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

/**  The two colours of a scene's sky.
 *
 * @param hue   Its hue in radians. (in)
 * @param cold  The colour of the thin parts. (out)
 *
 * @return
 *   The colour of the dense parts.
 **/
vec3 skyColours( float hue, out vec3 cold )
{
    cold = hsv2rgb( vec3( hue / 6.2831853 + 0.42, 0.55, 0.55 ) );
    return hsv2rgb( vec3( hue / 6.2831853, 0.62, 1.0 ) );
}

/**  What the picture's brightest parts of the sky are held down to, so that lamps stay brighter than clouds.
 *
 * @param c  The light of the sky. (in)
 *
 * @return
 *   The same, its peaks softened.
 **/
vec3 calmed( vec3 c )
{
    return c - 0.62 * max( c - 0.68, 0.0 );
}

/**  How loud the music is at a place along a row that holds the whole spectrum, from the lows to the highs.
 *
 * @param u  The place, 0..1. (in)
 *
 * @return
 *   The slowed level there, 0..1, smooth from band to band.
 **/
float bandAt( float u )
{
    float x = clamp( u, 0.0, 0.999 ) * 25.0;
    int   i = int( x );
    return clamp( 1.5 * mix( audioSpectrumSlow[i], audioSpectrumSlow[i + 1], fract( x ) ), 0.0, 1.0 );
}

/**  A ring land seen from space or from its own shore: a band turned round its sun, land and sea on its inside.
 *
 * @param p      The camera, the ring's axis is x, its radius 1, its sun the origin. (in)
 * @param c      dot( p, p ) of y and z less one, given by itself: near the ground the difference is too fine. (in)
 * @param d      View direction (unit). (in)
 * @param w      Half its width. (in)
 * @param turn   How far it has turned, radians. (in)
 * @param dusk   How far the shades that make its nights have run, radians. (in)
 * @param grain  How much finer its lands are than those one sees from its shore. (in)
 * @param px     Width of a pixel in radians. (in)
 * @param t      How far away it is. (out)
 *
 * @return
 *   Its light (rgb) and how much of the sky it covers (a).
 **/
vec4 hoop( vec3 p, float c, vec3 d, float w, float turn, float dusk, float grain, float px, out float t )
{
    float a = max( dot( d.yz, d.yz ), 1e-9 ), b = dot( p.yz, d.yz ), h = b * b - a * c;
    t = 1e6;
    if ( h <= 0.0 )
        return vec4( 0.0 );
    float s = sqrt( h ), t0 = c / ( -b + s ), t1 = ( -b + s ) / a; // c / q: the near root keeps its digits
    vec4  sum = vec4( 0.0 );
    if ( b >= 0.0 || c < 0.0 )
        t0 = -1.0;
    for ( int i = 0; i < 2; ++i )
    {
        t = i == 0 ? t0 : t1;
        if ( t <= 0.0 )
            continue;
        vec3  q = p + d * t;
        float soft = px * t + 1e-6, cover = 1.0 - smoothstep( w - soft, w + soft, abs( q.x ) );
        if ( cover <= 0.0 )
            continue;
        float face = max( abs( dot( d.yz, q.yz ) ), 0.004 ), f = px * t / face;
        float ang = atan( q.z, q.y ), u = ang + turn;
        vec3  g = vec3( q.x, cos( u ), sin( u ) ) * 9.0 * grain;
        f *= grain;
        vec3 col;
        if ( i == 0 ) // from outside: the bare floor with its ribs, a few lights
        {
            float rib = smoothstep( 0.90, 0.97, cos( 90.0 * u ) ) * ( 1.0 - smoothstep( 0.006, 0.02, f ) );
            float hall = smoothstep( 0.66, 0.74, fbm( g * 7.0, f * 63.0 ) );
            col = vec3( 0.030, 0.036, 0.050 ) * ( 0.75 + 0.5 * fbm( g * 2.0, f * 18.0 ) ) * ( 1.0 + 1.3 * rib )
                  + vec3( 0.16, 0.105, 0.05 ) * hall;
        }
        else
        {
            // Coasts and mountains: noise bent by noise, a coarse one for the lands, finer ones for their edges.
            vec3  bend = vec3( fbm( g * 1.2 + 11.0, f * 10.8 ), fbm( g * 1.2 + 23.0, f * 10.8 ),
                               fbm( g * 1.2 + 37.0, f * 10.8 ) )
                         - 0.5;
            vec3  h3 = g + 1.7 * bend;
            float n = fbm( h3 * 0.72 + 2.0, f * 6.5 ), m = fbm( h3 * 3.4, f * 31.0 ), o = fbm( h3 * 14.0, f * 126.0 );
            float level = n + 0.24 * ( m - 0.5 ) + 0.11 * ( o - 0.5 ),
                  land = smoothstep( 0.492, 0.500 + 0.10 * min( f * 9.0, 0.3 ), level );
            float slope = m - fbm( h3 * 3.4 + vec3( 0.16, 0.10, 0.0 ), f * 31.0 ),
                  dry = fbm( g * 0.55 + 51.0, f * 5.0 );
            vec3  soil = mix( vec3( 0.075, 0.150, 0.060 ), vec3( 0.36, 0.285, 0.175 ),
                              smoothstep( 0.44, 0.60, dry + 0.25 * ( m - 0.5 ) ) );
            soil = mix( soil, vec3( 0.25, 0.235, 0.22 ), smoothstep( 0.545, 0.60, level ) );
            soil = mix( soil, vec3( 0.80, 0.84, 0.90 ), smoothstep( 0.600, 0.640, level ) ) * ( 1.0 + 5.0 * slope );
            vec3  sea = mix( vec3( 0.010, 0.042, 0.095 ), vec3( 0.045, 0.230, 0.270 ),
                             smoothstep( 0.452, 0.494, level ) );
            float c1 = fbm( g * vec3( 3.0, 1.5, 1.5 ) + 2.6 * bend.yzx + vec3( 0.0, 5.0, 0.02 * time ), f * 27.0 );
            float c2 = fbm( g * 9.0 + 4.0 * bend.zxy + vec3( 0.0, 0.03 * time, 9.0 ), f * 81.0 );
            float cloud = smoothstep( 0.47, 0.76, c1 + 0.42 * ( c2 - 0.5 ) );
            float day = smoothstep( -0.42, 0.42, sin( 5.0 * ( ang + dusk ) ) );
            col = mix( sea, max( soil, 0.0 ), land );
            col = mix( col, vec3( 0.90, 0.92, 0.95 ) * ( 0.72 + 0.56 * c2 ), 0.88 * cloud );
            // Where the shades' edge goes over it the light is red; at night the rest of the ring shines down, blue.
            float eve = 4.0 * day * ( 1.0 - day );
            vec3  night_ = col * vec3( 0.100, 0.135, 0.210 );
            float people = smoothstep( 0.47, 0.64, fbm( h3 * 4.6 + 7.0, f * 41.0 ) ),
                  street = smoothstep( 0.44, 0.66, fbm( h3 * 26.0, f * 234.0 ) );
            night_ += vec3( 1.0, 0.66, 0.32 ) * people * ( 0.16 + 0.95 * street ) * land * ( 1.0 - 0.75 * cloud )
                      * 0.55;
            col = mix( night_, col * 1.25 * mix( vec3( 1.0 ), vec3( 1.0, 0.60, 0.40 ), 0.75 * eve ), day );
            float rim = smoothstep( 0.93, 0.97, abs( q.x ) / w ); // the walls that hold the air
            col = mix( col, vec3( 0.42, 0.46, 0.52 ) * ( 0.05 + 0.9 * day ), 0.80 * rim );
            float air = 1.0 - exp( -0.0011 / ( face + 0.0005 ) ); // the air above it, seen aslant
            col = mix( col,
                       mix( vec3( 0.30, 0.54, 0.95 ), vec3( 0.95, 0.52, 0.32 ), 0.55 * eve ) * ( 0.035 + 0.85 * day ),
                       clamp( 0.05 + air, 0.0, 0.93 ) );
        }
        sum.rgb += ( 1.0 - sum.a ) * cover * col;
        sum.a += ( 1.0 - sum.a ) * cover;
        if ( sum.a > 0.99 )
            break;
    }
    return sum;
}

/**  A sun as a small disc with its corona.
 *
 * @param d     View direction (unit). (in)
 * @param s     Direction to the sun (unit). (in)
 * @param size  Its angular radius, radians. (in)
 * @param c     Its colour. (in)
 *
 * @return
 *   The light.
 **/
vec3 sunDisc( vec3 d, vec3 s, float size, vec3 c )
{
    float a = acos( clamp( dot( d, s ), -1.0, 1.0 ) ) / size;
    return c
           * ( 1.6 * smoothstep( 1.08, 0.92, a ) + 0.75 * exp( -0.9 * max( a - 1.0, 0.0 ) )
               + 0.10 / ( 1.0 + 0.05 * a * a ) );
}

/**  The five shades that run between a ring land and its sun and make its nights: panes on a ring of their own.
 *
 * @param p     The camera, in the frame of hoop(). (in)
 * @param d     View direction (unit). (in)
 * @param w     Half the land's width. (in)
 * @param dusk  How far they have run, radians, as for hoop(). (in)
 * @param end   Where the ray ends. (in)
 * @param px    Width of a pixel in radians. (in)
 *
 * @return
 *   Their light (rgb) and how much they hide (a).
 **/
vec4 shades( vec3 p, vec3 d, float w, float dusk, float end, float px )
{
    const float Track = 0.4; // their ring's radius
    float       a = max( dot( d.yz, d.yz ), 1e-9 ), b = dot( p.yz, d.yz ),
                h = b * b - a * ( dot( p.yz, p.yz ) - Track * Track );
    vec4        sum = vec4( 0.0 );
    if ( h <= 0.0 )
        return sum;
    for ( int i = 0; i < 2; ++i )
    {
        float s = ( -b + ( i == 0 ? -sqrt( h ) : sqrt( h ) ) ) / a;
        if ( s <= 0.0 || s > end )
            continue;
        vec3  g = p + d * s;
        float e = px * s + 1e-5, slope = max( abs( dot( g.yz, d.yz ) ) / Track, 0.05 );
        float u = ( fract( ( atan( g.z, g.y ) + dusk ) / 1.2566371 ) - 0.75 ) * 1.2566371 * Track;
        float cover = smoothstep( e / slope, -e / slope, abs( u ) - 0.115 )
                      * smoothstep( e, -e, abs( g.x ) - 0.85 * w );
        bool  lee = dot( g.yz, d.yz ) < 0.0; // we see the side that looks away from the sun
        vec3  pane = lee ? vec3( 0.012, 0.015, 0.024 ) : vec3( 0.034, 0.036, 0.048 );
        float frame_ = smoothstep( 0.44, 0.48, abs( fract( u * 26.0 ) - 0.5 ) )
                       + smoothstep( 0.44, 0.48, abs( fract( g.x * 26.0 ) - 0.5 ) );
        pane *= 1.0 + 0.9 * min( frame_, 1.0 ) * smoothstep( 0.006, 0.002, e );
        pane += ( lee ? 0.05 : 0.22 ) * vec3( 1.0, 0.82, 0.58 )
                * smoothstep( 0.105, 0.113, max( abs( u ), abs( g.x ) - 0.85 * w + 0.115 ) );
        sum.rgb += ( 1.0 - sum.a ) * cover * pane;
        sum.a += ( 1.0 - sum.a ) * cover;
    }
    return sum;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float dist = length( vPos );
    vec3  dir = vPos / max( dist, 1e-4 ), v = -dir;
    float px = clamp( length( fwidth( dir ) ), 1e-4, 0.01 );
    vec3  cold, warm = skyColours( tintP, cold ), col;
    // The ring's axis; the camera stands outside, a little over the ring's plane, and sinks.
    float far_ = viewP > 1.5 ? 1.50 : viewP > 0.5 ? 1.22
                                                  : 1.38,
          w = viewP > 0.5 && viewP < 1.5 ? 0.085 : 0.105;
    vec3  X = normalize( viewP > 1.5 ? vec3( 0.62, 0.78, 0.05 ) : viewP > 0.5 ? vec3( -0.16, 0.98, 0.10 )
                                                                              : vec3( 0.10, 0.99, 0.08 ) );
    float size = 0.026 / far_, gap = far_ - 1.0;
    float high = ( 1.35 - 0.055 * sceneTime ) * size; // the sun's middle over the wall's edge, radians
    vec3  p = vec3( ( w + high * gap ) * far_, 0.0, -far_ );
    vec3  Z = normalize( vec3( 0.0, 0.0, 1.0 ) - X * X.z ), Y = cross( Z, X );
    vec3  q = vec3( dot( dir, X ), dot( dir, Y ), dot( dir, Z ) );
    vec3  s = normalize( -p ), Sun = X * s.x + Y * s.y + Z * s.z;
    float down = smoothstep( -1.6, 1.3, high / size ); // 1 while it is up
    if ( vPart < 0.5 )
    {
        float dusk = 0.36 + 0.0105 * sceneTime, t; // the sun stands in a gap between two shades all the while
        vec4  land = hoop( p, dot( p.yz, p.yz ) - 1.0, q, w, 0.006 * sceneTime, dusk, 1.9, px, t );
        float before = t < length( p.yz ) ? land.a : 0.0;
        vec4  shade = shades( p, q, w, dusk, before > 0.5 ? t : 1e6, px );
        col = calmed( nebula( dir, warm, cold, px ) * 0.36 ) * ( 1.0 - land.a ) + land.rgb * vec3( 0.40, 0.42, 0.47 );
        col = col * ( 1.0 - shade.a * ( 1.0 - before ) ) + shade.rgb * ( 1.0 - before );
        col += sunDisc( dir, Sun, size, vec3( 1.0, 0.88, 0.70 ) ) * ( 0.85 + 0.30 * audioSwell ) * ( 1.0 - before )
               * ( 1.0 - 0.9 * shade.a );
        // The near wall's edge: how high this ray passes over it, and how far from the sun along it.
        float a = max( dot( q.yz, q.yz ), 1e-9 ), b = dot( p.yz, q.yz ), h = b * b - a * ( dot( p.yz, p.yz ) - 1.0 );
        if ( h > 0.0 && b < 0.0 )
        {
            float near_ = ( -b - sqrt( h ) ) / a, over = ( p.x + q.x * near_ - w ) / near_;
            float along = acos( clamp( dot( normalize( q.yz ), normalize( -p.yz ) ), -1.0, 1.0 ) ), side = sign( q.y );
            float line = exp( -max( over, 0.0 ) / 0.0035 ) * exp( min( over, 0.0 ) / 0.0010 )
                         + 0.22 * exp( -max( over, 0.0 ) / 0.020 ) * exp( min( over, 0.0 ) / 0.0010 );
            float reach = 0.16 + 0.30 * ( 1.0 - down ), e = bandAt( clamp( 0.5 + 0.9 * side * along, 0.0, 1.0 ) );
            vec3  fire = mix( vec3( 1.0, 0.80, 0.52 ), vec3( 1.0, 0.36, 0.14 ), clamp( along * 2.6, 0.0, 1.0 ) );
            fire = mix( fire, vec3( 0.30, 0.55, 1.0 ), 0.55 * smoothstep( 0.002, 0.014, over ) );
            col += fire * line * ( 0.30 + 2.6 * exp( -along / reach ) ) * ( 0.60 + 1.5 * e );
        }
    }
    else
    {
        Skin  k = skin( texMeshMaterial, texMeshMaterialLayers );
        float band = onSheet( vec4( 1536.0, 384.0, 768.0, 384.0 ) );
        col = k.base * ( cold * 0.20 + warm * 0.08 + 0.05 ) * ( 0.3 + 1.2 * k.shade );
        col += lit( k, v, Sun, mix( vec3( 1.0, 0.34, 0.12 ) * 0.7, vec3( 1.0, 0.86, 0.66 ) * 2.6, down ) );
        col += lit( k, v, normalize( vec3( -0.3, 0.6, -0.8 ) ), vec3( 0.46, 0.55, 0.72 ) * 1.7 );
        col += k.lamps * organ( vLocal.zxy, 9.0 ) * ( 1.0 + 0.25 * audioKick ) * ( 1.0 - 0.45 * band );
    }
    fragColor = vec4( max( col, 0.0 ), 1.0 );
}
