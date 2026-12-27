#version 330 core
/*****************************************************************************\
 *                              MinderDance.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MINDER DANCE: seventy-two of the machine folk hold a dance over a lake at night, under the arch of a ring land.
 *
 *  They are no longer than an arm, each made after its own taste, and each wears its mood as an aura.  Four rounds go
 * one over the other, every one against the next, never faster and never slower; what the music changes is how far the
 * auras reach.  The lake shows them a second time.
 *
 *    sceneTime     -> the four rounds, each machine's turning, the waves
 *    audioSpectrum -> the auras: every machine one band of the spectrum, its reach and its light
 *    audioSwell    -> the waves on the lake
 *    audioKick     -> the bands of light on their bodies (light only)
 *
 *  Per entry: viewP 0 from the shore, 1 low over the water, 2 in the midst; tintP the hue of the first round, the
 * others follow it round the circle of colours.  Model: Tools/shipyard/glide.py, machine_folk (a kit of 27, three
 * instances).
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

in vec2      vUV;     ///< Material texture coordinate.
in vec3      vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
in vec3      vPos;    ///< Position relative to the camera, along the world's axes.
in float     vPart;   ///< 0 the sky, 1 the first model, 2 the second.
in float     vLamp;   ///< Factor for the piece's own lamps.
flat in vec3 vAura;   ///< The colour of this machine's aura.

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

const int Many = 72; ///< How many of them fly (see the vertex stage).

/**  Where a machine is on its round; the same as in the vertex stage.
 *
 * @param i  Which one. (in)
 *
 * @return
 *   The place, metres; the lake lies at 0.
 **/
vec3 minder( int i )
{
    int   ring = i % 4;
    float f = float( ring ), k = float( i / 4 ) / 18.0, way = ring % 2 == 0 ? 1.0 : -1.0;
    float a = 6.2831853 * k + way * ( 0.15 - 0.02 * f ) * sceneTime + 0.4 * f;
    float r = 5.2 + 2.6 * f + 0.9 * sin( 3.0 * a + 0.21 * sceneTime + f );
    return vec3( r * sin( a ), 2.6 + 1.55 * f + 0.8 * sin( 2.0 * a - 0.27 * sceneTime + 1.7 * f ),
                 19.0 + r * cos( a ) );
}

/**  How strong a machine's aura is: its band's slowed level.
 *
 * @param i  Which one. (in)
 *
 * @return
 *   0.25 in silence, up to 1.25.
 **/
float mood( int i )
{
    return 0.25 + clamp( 1.7 * audioSpectrumSlow[( i * 7 ) % 24], 0.0, 1.0 );
}

/**  The auras along a ray.
 *
 * @param ro   Where it starts. (in)
 * @param d    Its direction (unit). (in)
 * @param end  Where it ends. (in)
 *
 * @return
 *   Their light.
 **/
vec3 auras( vec3 ro, vec3 d, float end )
{
    vec3 sum = vec3( 0.0 );
    for ( int i = 0; i < Many; ++i )
    {
        vec3  u = minder( i ) - ro;
        float s = dot( u, d ), e = mood( i ), off2 = max( dot( u, u ) - s * s, 0.0 );
        float reach = 0.12 + 0.26 * e * e;
        float hue = tintP / 6.2831853 + 0.11 * float( i % 4 ) + 0.10 * fract( float( i ) * 0.61803 );
        vec3  c = mix( vec3( 0.80 ), 0.5 + 0.5 * cos( 6.2831853 * ( hue + vec3( 0.0, 0.33, 0.67 ) ) ), 0.72 );
        sum += c * e * smoothstep( -0.3, 0.6, s ) * smoothstep( -0.5, 0.3, end - s )
               * ( 0.26 * exp( -off2 / reach ) + 0.16 * exp( -pow( ( sqrt( off2 / reach ) - 1.25 ) / 0.16, 2.0 ) )
                   + 0.022 / ( 1.0 + off2 * 5.0 ) );
    }
    return sum;
}

/**  The night over the lake: stars and the arch of the land, half in daylight far away.
 *
 * @param d   View direction (unit). (in)
 * @param px  Width of a pixel in radians. (in)
 *
 * @return
 *   The light.
 **/
vec3 night( vec3 d, float px )
{
    float t;
    vec4  land = hoop( vec3( 0.02, -0.9992, 0.0 ), 0.9992 * 0.9992 - 1.0, d, 0.13, 0.004 * sceneTime + 2.0,
                       0.92 + 0.002 * sceneTime, 1.0, px, t );
    vec3  col = stars( d, px ) * ( 1.0 - land.a ) + land.rgb * 0.55;
    // The far shore's woods stand black against it.
    float wood = 0.004 + 0.014 * fbm( vec3( atan( d.x, d.z ) * 9.0, 3.0, 1.0 ), px * 9.0 )
                 + 0.010 * fbm( vec3( atan( d.x, d.z ) * 60.0, 7.0, 1.0 ), px * 60.0 );
    return mix( vec3( 0.010, 0.016, 0.018 ), col, smoothstep( wood - px, wood + px, d.y ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float dist = length( vPos );
    vec3  dir = vPos / max( dist, 1e-4 ), v = -dir, col;
    float px = clamp( length( fwidth( dir ) ), 1e-4, 0.01 );
    vec3  eye = viewP > 1.5   ? vec3( -2.0 + 0.05 * sceneTime, 4.6, 11.0 )
                : viewP > 0.5 ? vec3( -4.5 + 0.10 * sceneTime, 0.7, 2.0 )
                              : vec3( -2.5 + 0.08 * sceneTime, 1.7, 0.0 );
    if ( vPart < 0.5 )
    {
        float down = max( -dir.y, 1e-4 ), far_ = eye.y / down, foot = px * far_ / down;
        vec2  at = eye.xz + dir.xz * far_, go = vec2( 0.16, 0.24 ) * sceneTime;
        vec2  tilt = ( vec2( bump( at * 1.1 + go ), bump( at.yx * 1.2 - go ) ) - 0.5
                       + 0.5 * vec2( bump( at * 3.1 - go ), bump( at.yx * 3.3 + go ) ) - 0.25 )
                     * exp( -foot * 1.2 ) * ( 0.030 + 0.050 * audioSwell );
        vec3  nor = normalize( vec3( tilt.x, 1.0, tilt.y ) ), r = reflect( dir, nor );
        r.y = abs( r.y ) + 0.002;
        bool  up = dir.y > 0.0;
        float fres = 0.05 + 0.95 * pow( 1.0 - max( dot( nor, v ), 0.0 ), 5.0 );
        col = night( up ? dir : normalize( r ), up ? px : max( px, 0.004 ) );
        col += auras( up ? eye : vec3( at.x, 0.0, at.y ), up ? dir : normalize( r ), 1e6 );
        if ( !up )
        {
            col = col * clamp( 0.20 + fres, 0.0, 1.0 ) + vec3( 0.002, 0.007, 0.010 );
            col += auras( eye, dir, far_ );
        }
    }
    else
    {
        Skin  k = skin( texMeshMaterial, texMeshMaterialLayers );
        int   who = int( vLamp + 0.5 );
        float e = mood( who );
        col = k.base * ( vec3( 0.05, 0.06, 0.09 ) + vAura * 0.30 * e ) * ( 0.35 + k.shade );
        col += lit( k, v, normalize( vec3( 0.3, 0.8, 0.3 ) ), vec3( 0.62, 0.70, 0.84 ) );
        col += lit( k, v, normalize( vec3( -0.5, 0.35, -0.8 ) ), mix( vec3( 0.75 ), vAura, 0.45 ) * 0.95 );
        col += k.lamps * ( 0.6 + 0.8 * e + 0.25 * audioKick ) + vAura * e * 0.03;
    }
    fragColor = vec4( max( col, 0.0 ), 1.0 );
}
