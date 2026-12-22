#version 330 core
/*****************************************************************************\
 *                             OvergrownHall.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  OVERGROWN HALL: a dock nobody has used for two hundred years, and what has moved in.
 *
 *  Trees have lifted the plates of the floor, creepers hang from the ribs, ferns grow on the boxes that were left
 * behind. The roof has holes; the light falls through them in shafts that lie aslant in the damp air, and stands again
 * in the water on the floor.  Small lights drift about.
 *
 *    sceneProgress -> the way through the hall (steady; a residual drift goes on under the crossfade)
 *    sceneTime     -> the leaves' stirring, the mist in the shafts, the drifting lights
 *    audioSpectrum -> the drifting lights, each its band; the flowers (light only)
 *    audioSwell    -> the shafts of light (light only)
 *    audioKick     -> the shafts, a little (light only)
 *    audioChromaHue-> the drifting lights' colour, through hueP
 *
 *  Per entry: viewP 0 along the floor, 1 from the gallery, 2 up into the crowns; dirP which way; hueP the small lights'
 *  colour, tintP the hue of the light outside.  Model: Tools/shipyard/places.py, overgrown, metres.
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

/**  Grains of light hanging in the room the camera passes through: they sit on shells round its line of travel, so
 * near ones go by fast and far ones slowly.
 *
 * @param d     View direction (unit), the line of travel along z. (in)
 * @param gone  How far the camera has come. (in)
 * @param dist  How far one can see here. (in)
 * @param px    Width of a pixel in radians. (in)
 *
 * @return
 *   Their light (r) and a number 0..1 of the brightest one's own (g).
 **/
vec2 motes( vec3 d, float gone, float dist, float px )
{
    float s = max( length( d.xy ), 1e-3 ), a = atan( d.y, d.x ), sum = 0.0, key = 0.0, best = 0.0;
    float R = 5.0;
    for ( int i = 0; i < 8; ++i )
    {
        float t = R / s, n = 13.0 + 2.0 * float( i ), size = 6.2831853 * R / n; // cells round the shell, their edge
        if ( t < dist * 1.2 )
        {
            vec2  q = vec2( ( a / 6.2831853 + 0.5 ) * n, ( d.z * t + gone ) / size ), id = floor( q );
            vec3  c = vec3( id, float( i ) * 7.0 );
            float h1 = hash13( c + 1.3 ), h2 = hash13( c + 9.1 ), h3 = hash13( c + 17.7 );
            float w = ( ( id.x + 0.5 + 0.6 * ( h1 - 0.5 ) ) / n - 0.5 ) * 6.2831853;
            vec3  p = vec3( cos( w ) * R, sin( w ) * R, ( id.y + 0.5 + 0.6 * ( h2 - 0.5 ) ) * size - gone );
            float far = length( p ), wide = 0.012 + 0.050 * h3 * h3 * h3; // its radius, units
            float r = max( wide / far, 1.1 * px ), off = length( d - p / far );
            float cell = 0.20 * size * s / far; // stays inside its own cell
            float g = exp( -off * off / ( r * r ) ) * ( 1.0 - smoothstep( 0.5 * cell, cell, off ) );
            g *= min( 1.0, pow( wide / ( far * r ), 1.4 ) * 2.2 ) * step( far, dist ) * smoothstep( 1.0, 4.0, far )
                 * step( 0.55, h1 );
            sum += g;
            if ( g > best )
            {
                best = g;
                key = h2;
            }
        }
        R *= 1.62;
    }
    return vec2( sum, key );
}

const vec3 Sun = vec3( 0.330, 0.890, 0.315 ); ///< Direction the light comes from (unit).
/// The holes in the roof: x, z, radius in metres (HOLES in Tools/shipyard/places.py; the file is mirrored in x).
const vec3 Holes[8] = vec3[8]( vec3( 7.0, -84.0, 7.5 ), vec3( -6.0, -58.0, 6.0 ), vec3( 4.0, -30.0, 8.5 ),
                               vec3( -9.0, -8.0, 5.0 ), vec3( 9.0, 14.0, 7.0 ), vec3( -3.0, 38.0, 9.0 ),
                               vec3( 10.0, 62.0, 6.0 ), vec3( -8.0, 82.0, 7.5 ) );

/**  How much light comes to a place through the holes.
 *
 * @param q     The place. (in)
 * @param l     The direction it is looked for in (unit, upwards). (in)
 * @param soft  How blurred the holes' edges are, metres. (in)
 *
 * @return
 *   0 in the dark, 1 in a shaft.
 **/
float open_( vec3 q, vec3 l, float soft )
{
    float t = ( 25.5 - q.y ) / max( l.y, 0.05 ), sum = 0.0;
    vec2  m = q.xz + l.xz * t;
    for ( int i = 0; i < 8; ++i )
    {
        vec2  e = m - Holes[i].xy;
        float a = atan( e.y, e.x ),
              r = Holes[i].z * ( 0.93 + 0.10 * sin( 3.0 * a + float( i ) ) + 0.06 * sin( 7.0 * a + 2.0 * float( i ) ) );
        sum += 1.0 - smoothstep( r - soft, r + soft, length( e ) );
    }
    return min( sum, 1.0 );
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
    float a = max( dot( d, Sun ), 0.0 );
    return nebula( d, warm, cold, px ) * 1.1
           + ( warm * 0.35 + 0.65 ) * ( 0.30 + 0.9 * pow( a, 24.0 ) + 0.35 * pow( a, 4.0 ) )
                 * ( 0.85 + 0.30 * audioSwell );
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
        vec3  P = vLocal,
              day = ( warm * 0.35 + vec3( 0.80, 0.78, 0.68 ) ) * ( 0.80 + 0.40 * audioSwell + 0.14 * audioKick );
        float leaf = onSheet( vec4( 2304.0, 2944.0, 768.0, 128.0 ) ),
              floor_ = onSheet( vec4( 1536.0, 1536.0, 1536.0, 512.0 ) ), foot = px * dist, shaft = open_( P, Sun, 0.7 );
        vec3  damp = mix( cold, vec3( 0.42, 0.52, 0.44 ), 0.65 );
        // Moss on all that lies flat, thinner on what stands.
        float moss = smoothstep( 0.50, 0.66, fbm( P * 0.33, foot * 0.33 ) + 0.09 * max( k.n.y, 0.0 ) )
                     * ( 0.25 + 0.75 * max( k.n.y, 0.0 ) ) * ( 1.0 - leaf );
        vec3  green = mix( vec3( 0.080, 0.112, 0.042 ), vec3( 0.205, 0.235, 0.095 ), fbm( P * 2.1, foot * 2.1 ) );
        k.base = mix( k.base, green, 0.85 * moss );
        if ( leaf > 0.5 )
        {
            float one = valueNoise3( P * 1.7 );
            k.base = dot( k.base, vec3( 0.33 ) ) * mix( vec3( 0.80, 1.22, 0.46 ), vec3( 1.42, 1.42, 0.62 ), one )
                     * 1.10;
        }
        vec3 bounce = damp * ( 1.05 + 0.75 * smoothstep( 22.0, 2.0, P.y ) ) * ( 0.8 + 0.35 * audioSwell );
        col = k.base * bounce * ( 0.30 + 1.5 * k.shade );
        col += k.base * day * 0.75 * open_( P, normalize( vec3( -0.2, 1.0, 0.1 ) ), 7.0 ) * ( 0.4 + 0.6 * k.shade );
        Skin s = k;
        s.shade = max( k.shade, 0.55 * shaft );
        col += lit( s, v, Sun, day * 3.7 * shaft );
        if ( leaf > 0.5 ) // light through the leaves
            col += k.base * vec3( 1.1, 1.25, 0.5 ) * day * 1.6 * shaft * max( -dot( k.n, Sun ), 0.0 );
        if ( floor_ > 0.5 )
        {
            // Water in the hollows: the holes of the roof stand in it, and the dark between them.
            float wet = smoothstep( 0.50, 0.56, fbm( vec3( P.xz * 0.11, 4.0 ), foot * 0.11 ) )
                        * smoothstep( 0.55, 0.0, P.y );
            vec3  n = normalize( vec3( 0.020 * ( valueNoise3( vec3( P.xz * 1.3, 0.35 * time ) ) - 0.5 ), 1.0,
                                       0.020 * ( valueNoise3( vec3( P.xz * 1.3 + 7.0, 0.35 * time ) ) - 0.5 ) ) );
            vec3  back = reflect( dir, n );
            float face = 0.08 + 0.92 * pow( 1.0 - max( dot( n, v ), 0.0 ), 3.0 ),
                  holes = open_( P, back, 0.6 + 0.02 * dist );
            vec3  seen = mix( damp * 0.10 + green * 0.35, day * 1.15, holes );
            col = mix( col, seen * face + k.base * 0.10 * day * shaft, wet );
        }
        col += k.lamps * ( 1.0 - leaf ) * 0.12; // nearly all its lamps are out
    }
    // The shafts in the damp air: the ray is asked in twenty places whether it stands in the light.
    vec3  warm = hsv2rgb( vec3( tintP / 6.2831853, 0.62, 1.0 ) );
    float far = min( dist, 120.0 ), air = 0.0, go = far / 22.0;
    for ( int i = 0; i < 22; ++i )
    {
        float t = go * ( float( i ) + 0.5 );
        vec3  q = vEye + dir * t;
        if ( abs( q.x ) < 21.0 && q.y < 26.0 )
        {
            float mist = 0.45
                         + 0.9 * valueNoise3( q * vec3( 0.22, 0.16, 0.22 ) + vec3( 0.0, -0.10 * time, 0.06 * time ) );
            air += open_( q, Sun, 0.8 + 0.35 * go ) * mist * go * exp( -t / 75.0 );
        }
    }
    vec3 day = ( warm * 0.35 + vec3( 0.80, 0.78, 0.68 ) ) * ( 0.80 + 0.40 * audioSwell + 0.14 * audioKick );
    col += day * ( 1.0 - exp( -air * 0.042 ) ) * 0.95;
    col = mix( col, vec3( 0.125, 0.170, 0.150 ) * ( 0.7 + 0.5 * audioSwell ), 0.75 * ( 1.0 - exp( -dist / 130.0 ) ) );
    vec2  spark = motes( normalize( dir + vec3( 0.0, 1e-4, 0.0 ) ), vEye.z + 0.35 * sceneTime, dist, px );
    float loud = clamp( 1.7 * audioSpectrumSlow[int( spark.y * 24.0 )], 0.0, 1.0 );
    col += hsv2rgb( vec3( hueP / 6.2831853 + 0.12 * ( spark.y - 0.5 ), 0.55, 1.0 ) ) * spark.x * ( 0.55 + 1.2 * loud );
    col -= 0.50 * max( col - 0.75, 0.0 );
    fragColor = vec4( max( col, 0.0 ), 1.0 );
}
