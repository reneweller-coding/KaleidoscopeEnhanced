#version 330 core
/*****************************************************************************\
 *                              HoopRimFalls.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  HOOP RIM FALLS: where the wall of a ring land has a gap, a sea runs over the edge and falls into space.
 *
 *  Nothing holds the water back out here, so it flies out in a bow, tears into threads, and freezes to a glittering
 * haze; in the haze stands a bow of colours.  Behind the wall the sea lies still, climbs, and turns to land far off;
 * the wall climbs with it.  A ship has come to look, and is small before it.
 *
 *    sceneTime     -> the falling, our way, the ship's
 *    audioSpectrum -> the threads of the fall: along the gap lies the spectrum, a loud band sends more water over
 *    audioSwell    -> the haze and the bow in it
 *    audioKick     -> the ship's lamps (light only)
 *
 *  Per entry: viewP 0 along the wall, 1 from over the edge down, 2 from below; tintP the hue of the sky; sizeP the
 * ship. Models: Tools/shipyard/glide.py, the smooth ships.
 *
 *  @author René Weller
 */

out vec4 fragColor; ///< The pixel's colour (output).

uniform float          time;                  ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float          sceneTime;             ///< Seconds since this activation (starts at 0).
uniform float          audioKick;             ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float          audioSwell;            ///< Slow loudness envelope, 0..1 (seconds).
uniform float          audioSpectrumSlow[32]; ///< The spectrum over half a second.
uniform sampler2DArray texMeshMaterial;       ///< The model's material (base colour, roughness and own light, normals).
uniform int            texMeshMaterialLayers; ///< Number of layers in texMeshMaterial.

uniform float viewP; ///< Which of the scene's camera places (see the file description of the .frag).
uniform float tintP; ///< Hue of the nebula or the light, radians.

in vec2  vUV;     ///< Material texture coordinate.
in vec3  vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
in vec3  vPos;    ///< Position relative to the camera, along the world's axes.
in vec3  vWorld;  ///< Position in the scene, tens of metres.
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

/**  Smooth 2D value noise, 0..1.
 *
 * @param x  The position. (in)
 *
 * @return
 *   The noise.
 **/
float bump( vec2 x )
{
    ivec2 i = ivec2( floor( x ) );
    vec2  f = fract( x );
    f = f * f * ( 3.0 - 2.0 * f );
    float a = hash13( vec3( i, 5 ) ), b = hash13( vec3( i + ivec2( 1, 0 ), 5 ) );
    float c = hash13( vec3( i + ivec2( 0, 1 ), 5 ) ), d = hash13( vec3( i + ivec2( 1, 1 ), 5 ) );
    return mix( mix( a, b, f.x ), mix( c, d, f.x ), f.y );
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

/**  The slope of a sea's waves: ripples, waves and a long swell.
 *
 * @param at    The place on the water, tens of metres. (in)
 * @param foot  Width of a pixel there; ripples finer than it are left out. (in)
 * @param go    How far the wind has driven them. (in)
 *
 * @return
 *   The slope in x and z, about -0.7 .. 0.7.
 **/
vec2 waves( vec2 at, float foot, vec2 go )
{
    vec2 fine = vec2( bump( at * 0.35 + go ) - bump( at.yx * 0.31 - go ),
                      bump( at * 0.9 - go ) - bump( at.yx * 0.83 + go ) );
    return fine * exp( -foot * 0.5 ) + 0.5 * vec2( bump( at * 0.05 + 0.2 * go ) - 0.5, bump( at.yx * 0.06 ) - 0.5 );
}

const float Gap = 112.0;    ///< Half the width of the gap in the wall, tens of metres.
const float Middle = 120.0; ///< Where the middle of the gap lies along the wall.
const float Tall = 620.0;   ///< How far the wall reaches down from the water's edge.
const float Round = 9000.0; ///< The ring land's radius.
const float Wide = 0.12;    ///< Half its width, in radii.

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float dist = length( vPos );
    vec3  dir = vPos / max( dist, 1e-4 ), v = -dir;
    float px = clamp( length( fwidth( dir ) ), 1e-4, 0.01 );
    vec3 cold, warm = skyColours( tintP, cold ), col, eye = vWorld - vPos, Sun = normalize( vec3( 0.42, 0.74, -0.52 ) );
    float end = vPart < 0.5 ? 1e6 : dist, t;
    if ( vPart < 0.5 )
    {
        col = calmed( nebula( dir, warm, cold, px ) * 0.55 );
        // The ring land itself.  Its rim is x = 0 here, its middle Round over the water's edge.
        float high = eye.y / Round;
        vec4  land = hoop( vec3( Wide + eye.x / Round, high - 1.0, 0.0 ), high * high - 2.0 * high, dir, Wide,
                           0.003 * sceneTime + 0.6 + viewP, 0.95, 1.0, px, t );
        t *= Round;
        if ( land.a > 0.0 && eye.y > 0.0 && dir.y < 0.05 && t < 4000.0 )
        {
            // The sea by the edge.  It runs towards the gap and grows smooth and dark there.
            vec3  p = eye + dir * t;
            float f = px * t / max( abs( dir.y - p.z / Round ), 1e-3 );
            vec2  tilt = waves( p.xz * 0.6, f * 0.6, vec2( -0.9, 0.1 ) * sceneTime );
            vec3  nor = normalize( vec3( 0.06 * tilt.x, 1.0, 0.06 * tilt.y ) );
            float fres = 0.04 + 0.96 * pow( 1.0 - max( dot( nor, v ), 0.0 ), 5.0 );
            vec3  sea = mix( vec3( 0.014, 0.085, 0.115 ), vec3( 0.34, 0.50, 0.68 ), clamp( fres, 0.0, 1.0 ) );
            sea += vec3( 1.0, 0.95, 0.85 ) * 0.7 * pow( max( dot( reflect( dir, nor ), Sun ), 0.0 ), 140.0 );
            land.rgb = mix( sea, land.rgb, smoothstep( 900.0, 3400.0, t ) );
        }
        col = col * ( 1.0 - land.a ) + land.rgb;
        // The wall: it bends up with the land, so far off it narrows to a line and goes over us as an arch.
        float s = -eye.x / ( dir.x > -1e-5 ? -1e-5 : dir.x ), z = dir.z * s, y = eye.y + dir.y * s;
        float deep = ( z * z - 2.0 * Round * y + y * y )
                     / ( sqrt( z * z + ( Round - y ) * ( Round - y ) ) + Round ); // under the water's edge
        if ( dir.x < 0.0 && s < 0.9 * Round && deep > -5.0 && deep < Tall )
        {
            float f = px * s / max( abs( dir.x ), 2e-3 ), along = Round * atan( z, Round - y ), soft = px * s;
            float gap = smoothstep( Gap + 3.0, Gap, abs( along - Middle ) );
            // Bays, buttresses, galleries: big, middling, small, each fading out before it is finer than a pixel.
            float rib = smoothstep( 0.43, 0.45, abs( fract( along / 58.0 ) - 0.5 ) ) * exp( -f * 0.10 ),
                  bay = abs( fract( along / 14.5 ) - 0.5 );
            float row = abs( fract( deep / 29.0 ) - 0.5 ), step_ = smoothstep( 0.47, 0.485, row ) * exp( -f * 0.25 );
            float worn = fbm( vec3( along * 0.02, deep * 0.02, 1.0 ), f * 0.02 ),
                  rust = fbm( vec3( along * 0.30, deep * 0.020, 5.0 ), f * 0.30 );
            vec3  plate = mix( vec3( 0.20, 0.205, 0.215 ), vec3( 0.13, 0.115, 0.105 ), smoothstep( 0.40, 0.62, rust ) )
                          * ( 0.55 + 0.9 * worn );
            plate *= ( 1.0 + 0.55 * rib ) * ( 1.0 - 0.45 * step_ )
                     * ( 1.0 - 0.25 * smoothstep( 0.47, 0.49, bay ) * exp( -f * 0.5 ) );
            float ice = smoothstep( 0.50, 0.66,
                                    fbm( vec3( along * 0.55, deep * 0.035, 8.0 ), f * 0.55 )
                                        + 0.34 * exp( -deep / 26.0 ) + 0.10 * gap );
            plate = mix( plate, vec3( 0.62, 0.72, 0.80 ), 0.85 * ice );
            plate = mix( plate, vec3( 0.40, 0.43, 0.47 ),
                         smoothstep( 5.0, 3.0, abs( deep + 1.0 ) + soft ) * ( 1.0 - gap ) ); // the parapet
            vec3  face = plate * ( 0.20 + 1.35 * Sun.x + 0.55 * rib );
            vec2  c = vec2( floor( along / 2.4 ), floor( deep / 7.25 ) );
            float lamp = smoothstep( 0.32, 0.24, abs( fract( along / 2.4 ) - 0.5 ) )
                         * smoothstep( 0.20, 0.12, abs( fract( deep / 7.25 ) - 0.5 ) );
            lamp = mix( 0.12, lamp, exp( -f * 1.1 ) )
                   * step( 0.40, fbm( vec3( along * 0.045, deep * 0.05, 12.0 ), f * 0.05 ) )
                   * step( 0.35, hash13( vec3( c, 3.0 ) ) );
            face += vec3( 1.0, 0.76, 0.48 ) * lamp * 0.62 * ( 1.0 - gap ) * ( 1.0 - 0.8 * ice );
            face = mix( face, vec3( 0.16, 0.22, 0.33 ), 0.75 * ( 1.0 - exp( -s / 4200.0 ) ) );
            float cover = smoothstep( Tall, Tall - 2.0 - soft, deep )
                          * smoothstep( -5.0, -5.0 + 0.5 + soft, deep + 5.0 * gap );
            col = mix( col, face, cover );
            if ( cover > 0.5 )
                end = s;
        }
    }
    else
    {
        Skin k = skin( texMeshMaterial, texMeshMaterialLayers );
        col = k.base * ( cold * 0.20 + vec3( 0.07, 0.09, 0.12 ) ) * ( 0.3 + 1.2 * k.shade );
        col += lit( k, v, Sun, vec3( 1.0, 0.95, 0.87 ) * 2.4 );
        col += lit( k, v, normalize( vec3( -0.8, 0.1, 0.2 ) ), vec3( 0.55, 0.68, 0.80 ) * 0.9 );
        col += k.lamps * ( 1.0 + 0.5 * audioKick );
    }
    // The fall: water that left the edge at one pace and drops freely lies on x * x = -Throw * y; faster water lies
    // further out.  Three such sheets, each hit twice, the far side first.
    float haze = 0.0;
    for ( int i = 5; i >= 0; --i )
    {
        float w = float( i % 3 ), Throw = 58.0 - 13.0 * w; // the slow water hangs nearest to the wall
        float a = dir.x * dir.x, b = 2.0 * eye.x * dir.x + Throw * dir.y, c = eye.x * eye.x + Throw * eye.y,
              h = b * b - 4.0 * a * c;
        if ( h <= 0.0 )
            continue;
        float s = ( -b + ( i < 3 ? -sqrt( h ) : sqrt( h ) ) ) / ( 2.0 * max( a, 1e-6 ) );
        vec3  p = eye + dir * s;
        if ( s <= 0.0 || s > end || p.x < 0.0 || p.y > 0.0 )
            continue;
        float u = ( p.z - Middle ) / Gap, way = sqrt( -p.y ),
              slope = abs( dot( dir, normalize( vec3( 2.0 * p.x, Throw, 0.0 ) ) ) ), f = px * s / max( slope, 0.10 );
        float much = bandAt( abs( u ) ); // the lows in the middle of the gap, the highs at its sides
        // It falls evenly in the root of the depth: threads drawn long, longer the deeper.  Bent a little, or it is a
        // comb.
        float lean = 5.0 * ( fbm( vec3( p.z * 0.035, way * 0.30 - 0.36 * sceneTime, 20.0 + w ), f * 0.035 ) - 0.5 )
                     * way * 0.25;
        float z = p.z + lean, side = smoothstep( 1.0, 0.95, abs( z - Middle ) / Gap );
        float n1 = fbm( vec3( z * 0.055, way * 0.55 - 0.66 * sceneTime, 8.0 + w ), f * 0.055 );
        float n2 = fbm( vec3( z * 0.26, way * 0.95 - 1.15 * sceneTime, 2.0 + w ), f * 0.26 );
        float n3 = fbm( vec3( z * 1.10, way * 1.60 - 1.95 * sceneTime, 5.0 + w ), f * 1.10 );
        float torn = smoothstep( 1.0, 15.0, way ), n = 0.40 * n1 + 0.38 * n2 + 0.22 * n3 + 0.16 * ( much - 0.3 );
        float body = smoothstep( mix( 0.18, 0.44, torn ), mix( 0.36, 0.64, torn ), n )
                     * ( 1.0 - smoothstep( 16.0, 26.0, way ) );
        float foam = smoothstep( mix( 0.50, 0.36, torn ), mix( 0.66, 0.58, torn ),
                                 0.45 * n2 + 0.55 * n3 + 0.10 * torn );
        vec3  water = mix( vec3( 0.030, 0.150, 0.190 ), vec3( 0.86, 0.93, 0.98 ), foam ) * ( 0.55 + 0.75 * n2 );
        water *= 0.42
                 + 0.85 * max( dot( normalize( vec3( 2.0 * p.x, Throw, 8.0 * ( n1 - 0.5 ) * Throw ) ), Sun ), 0.0 );
        col = mix( col, water, clamp( side * body * ( 0.80 + 0.20 * slope ), 0.0, 0.95 ) );
        haze += 0.33 * side * smoothstep( 5.0, 20.0, way ) * ( 1.0 - smoothstep( 22.0, 36.0, way ) )
                * ( 0.35 + 0.8 * n1 );
    }
    // What is left of it hangs as ice dust, and forty-two degrees round the point opposite the sun stands the bow.
    float s = max( ( 60.0 - eye.x ) / ( abs( dir.x ) < 0.05 ? 0.05 * ( dir.x < 0.0 ? -1.0 : 1.0 ) : dir.x ), 0.0 );
    vec3  m = eye + dir * min( s, 700.0 );
    float dust = exp( -pow( ( m.z - Middle ) / ( 1.5 * Gap ), 2.0 ) ) * smoothstep( 20.0, -300.0, m.y )
                 * smoothstep( 0.0, 120.0, min( s, end ) );
    dust = clamp( 0.45 * haze + 0.75 * dust, 0.0, 1.0 ) * ( 0.55 + 0.7 * audioSwell );
    col = mix( col, vec3( 0.46, 0.56, 0.68 ), 0.42 * dust );
    float arc = ( acos( clamp( dot( dir, -Sun ), -1.0, 1.0 ) ) - 0.733 ) / 0.030;
    col += dust * 0.65
           * ( vec3( 1.0, 0.25, 0.18 ) * exp( -pow( arc - 0.9, 2.0 ) ) + vec3( 0.30, 0.95, 0.30 ) * exp( -arc * arc )
               + vec3( 0.25, 0.40, 1.0 ) * exp( -pow( arc + 0.9, 2.0 ) ) );
    fragColor = vec4( max( col, 0.0 ), 1.0 );
}
