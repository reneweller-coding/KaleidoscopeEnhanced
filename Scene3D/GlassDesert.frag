#version 330 core
/*****************************************************************************\
 *                              GlassDesert.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  GLASS DESERT: a plain that was once sand and is glass now, from edge to edge of the world, with a ship over it.
 *
 *  Nobody remembers what melted it.  It is black and smooth and cracked into plates as large as fields; in the plates
 * lies the whole sky a second time, and in the cracks a light goes that comes from below.  A giant with its rings
 * stands over the edge of the world.
 *
 *    sceneTime     -> the ship's way, ours, the light in the cracks
 *    audioSpectrum -> the plates' cracks: each plate one part of the spectrum (light only)
 *    audioSwell    -> the sky and its image
 *    audioKick     -> the ship's lights (light only)
 *
 *  Per entry: viewP 0 from the ground, 1 from high up, 2 under her way; tintP the hue of the sky; kindP the planet;
 * sizeP the ship.  The model is drawn twice (instances), the second time as its image.  Models:
 * Tools/shipyard/glide.py.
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
uniform float kindP; ///< The planet: 0 seas, 1 a banded giant, 2 a dry one; below 0 there is none.

in vec2       vUV;     ///< Material texture coordinate.
in vec3       vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
in vec3       vPos;    ///< Position relative to the camera, along the world's axes.
in vec3       vLocal;  ///< Position in the model's own frame.
in float      vPart;   ///< 0 the sky, 1 the first model, 2 the second.
flat in float vImage;  ///< 1 for the ship's image in the ground, 0 for herself.
flat in vec3  vEye;    ///< The camera's place; the plain lies at y = 0.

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

/**  A planet seen from space: land, sea and cloud or the bands of a giant, its night side with the lights of towns,
 * the thin air along its limb.
 *
 * @param d     View direction (unit). (in)
 * @param c     Direction to the planet's centre (unit). (in)
 * @param sr    Sine of its angular radius (1: the camera stands on it). (in)
 * @param sun   Direction to its sun (unit). (in)
 * @param turn  Its rotation in radians. (in)
 * @param kind  0 a world with seas, 1 a banded giant, 2 a dry one. (in)
 * @param px    Width of a pixel in radians. (in)
 *
 * @return
 *   Its light (rgb) and how much of the sky it covers (a).
 **/
vec4 globe( vec3 d, vec3 c, float sr, vec3 sun, float turn, float kind, float px )
{
    float b = dot( d, c );
    float off = sqrt( max( 1.0 - b * b, 0.0 ) ); // how far the ray passes the centre
    float cover = ( 1.0 - smoothstep( sr - px, sr + px, off ) ) * step( 0.0, b );
    vec3  foot = normalize( d * b - c + 1e-6 ); // the limb's point under this direction
    vec3  air = kind < 0.5 ? vec3( 0.28, 0.55, 1.0 ) : kind < 1.5 ? vec3( 0.95, 0.75, 0.5 )
                                                                  : vec3( 0.9, 0.5, 0.3 );
    float up = max( off - sr, 0.0 ) / ( 0.018 * sr );
    float day = smoothstep( -0.22, 0.35, dot( foot, sun ) );
    vec3  halo = air * exp( -up * 1.3 ) * day * step( 0.0, b ) * 0.85;
    if ( cover <= 0.0 )
        return vec4( halo, 0.0 );

    float s = sqrt( max( sr * sr - min( off, sr ) * min( off, sr ), 0.0 ) );
    float t = b - s;
    vec3  n = normalize( d * t - c );
    float face = max( dot( n, -d ), 0.03 );
    float f = px * t / ( sr * face ); // a pixel's width on the globe, in radii
    float ct = cos( turn ), st = sin( turn );
    vec3  g = vec3( ct * n.x + st * n.z, 0.92 * n.y + 0.39 * ( ct * n.z - st * n.x ),
                    0.92 * ( ct * n.z - st * n.x ) - 0.39 * n.y );
    float light = dot( n, sun );
    float lit = smoothstep( -0.08, 0.35, light ) * ( 0.25 + 0.75 * max( light, 0.0 ) );
    vec3  col;
    if ( kind > 0.5 && kind < 1.5 )
    {
        float w = fbm( g * vec3( 3.0, 9.0, 3.0 ), f * 9.0 ) - 0.5;
        float band = 0.5 + 0.5 * sin( 26.0 * g.y + 5.0 * w );
        float fine = fbm( vec3( g.x * 4.0, g.y * 46.0 + 3.0 * w, g.z * 4.0 ), f * 46.0 );
        col = mix( vec3( 0.62, 0.42, 0.28 ), vec3( 0.88, 0.78, 0.62 ), band ) * ( 0.65 + 0.7 * fine );
        col *= lit;
    }
    else
    {
        float h = fbm( g * 2.1 + 4.0, f * 2.1 );
        float rough = fbm( g * 11.0, f * 11.0 );
        float land = smoothstep( 0.50, 0.53, h + 0.10 * ( rough - 0.5 ) );
        vec3  soil = mix( vec3( 0.16, 0.24, 0.10 ), vec3( 0.46, 0.36, 0.22 ), smoothstep( 0.35, 0.65, rough ) );
        vec3  sea = vec3( 0.012, 0.055, 0.12 );
        if ( kind > 1.5 )
        {
            soil = mix( vec3( 0.42, 0.20, 0.11 ), vec3( 0.66, 0.42, 0.25 ), rough );
            sea = soil * 0.55;
        }
        col = mix( sea, soil, land );
        vec3  w = vec3( fbm( g * 3.0 + 0.004 * time, f * 3.0 ), fbm( g * 3.0 + 8.0, f * 3.0 ), 0.5 ) - 0.5;
        float cloud = smoothstep( 0.50, 0.74, fbm( g * vec3( 5.0, 8.0, 5.0 ) + 3.2 * w + 21.0, f * 8.0 ) );
        cloud *= kind > 1.5 ? 0.35 : 0.92;
        col = mix( col, vec3( 0.86, 0.89, 0.93 ), cloud ) * lit;
        float glint = pow( max( dot( reflect( d, n ), sun ), 0.0 ), 60.0 ) * ( 1.0 - land ) * ( 1.0 - cloud );
        col += vec3( 1.0, 0.86, 0.66 ) * glint * 0.6 * ( kind > 1.5 ? 0.0 : 1.0 );
        // towns: clusters along the coasts, only at night
        float town = smoothstep( 0.60, 0.80, fbm( g * 38.0, f * 38.0 ) )
                     * smoothstep( 0.48, 0.66, fbm( g * 7.0 + 31.0, f * 7.0 ) );
        col += vec3( 1.0, 0.66, 0.30 ) * town * land * ( 1.0 - cloud ) * ( 1.0 - smoothstep( -0.12, 0.05, light ) )
               * 0.8;
    }
    float rim = pow( 1.0 - face, 3.0 );
    col = mix( col, air * day * 0.9, 0.75 * rim );
    return vec4( mix( halo, col, cover ), cover );
}

/**  A planet's rings.
 *
 * @param d     View direction (unit). (in)
 * @param c     Direction to the planet's centre (unit), which is one unit away. (in)
 * @param sr    The planet's radius in the same units. (in)
 * @param axis  The rings' axis (unit). (in)
 * @param sun   Direction to the sun (unit). (in)
 * @param px    Width of a pixel in radians. (in)
 *
 * @return
 *   Their light (rgb) and how much they hide (a); nothing where the planet stands before them.
 **/
vec4 rings( vec3 d, vec3 c, float sr, vec3 axis, vec3 sun, float px )
{
    float k = dot( d, axis );
    float t = dot( c, axis ) / ( abs( k ) < 1e-4 ? 1e-4 : k );
    if ( t < 0.0 )
        return vec4( 0.0 );
    vec3  q = d * t - c;
    float r = length( q ) / sr;
    float f = px * t / ( sr * max( abs( k ), 0.02 ) );
    float b = dot( d, c );
    float off2 = 1.0 - b * b;
    if ( off2 < sr * sr && t > b ) // behind the globe
        return vec4( 0.0 );
    float a = smoothstep( 1.32, 1.36, r ) * ( 1.0 - smoothstep( 2.30, 2.38, r ) );
    a *= 1.0 - 0.92 * smoothstep( 1.93, 1.94, r ) * ( 1.0 - smoothstep( 2.00, 2.01, r ) );
    float fine = fbm( vec3( r * 34.0, 3.0, 7.0 ), f * 34.0 ), broad = fbm( vec3( r * 6.0, 11.0, 2.0 ), f * 6.0 );
    a *= 0.25 + 0.75 * smoothstep( 0.30, 0.62, broad ) * ( 0.55 + 0.9 * fine );
    // the globe's shadow across them
    float along = dot( q, sun );
    float side = length( q - sun * along ) / sr;
    float shadow = 1.0 - ( 1.0 - smoothstep( 0.94, 1.04, side ) ) * step( along, 0.0 );
    vec3  col = mix( vec3( 0.62, 0.52, 0.42 ), vec3( 0.95, 0.90, 0.82 ), fine ) * ( 0.06 + 0.94 * shadow );
    return vec4( col * a * 0.8, a );
}

const vec3 Sun = vec3( -0.7276, 0.2425, 0.6417 ); ///< Direction to the sun.

/**  The sky over the plain.
 *
 * @param d     View direction (unit). (in)
 * @param warm  Colour of the nebula's dense parts. (in)
 * @param cold  Colour of its thin parts. (in)
 * @param px    Width of a pixel in radians. (in)
 *
 * @return
 *   The light.
 **/
vec3 heaven( vec3 d, vec3 warm, vec3 cold, float px )
{
    vec3 c = normalize( vec3( 0.42, 0.20, 1.0 ) ), axis = normalize( vec3( 0.32, 0.90, -0.22 ) );
    vec3 col = calmed( nebula( d, warm, cold, px ) * ( 0.42 + 0.22 * audioSwell ) );
    vec4 g = globe( d, c, 0.21, Sun, 0.004 * time, kindP, px ), r = rings( d, c, 0.21, axis, Sun, px );
    col = col * ( 1.0 - g.a ) + g.rgb * 0.85;
    col = col * ( 1.0 - 0.85 * r.a ) + r.rgb * 0.80;
    return col + mix( cold, warm, 0.45 ) * 0.22 * exp( -14.0 * max( d.y, 0.0 ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float dist = length( vPos );
    vec3  dir = vPos / max( dist, 1e-4 ), v = -dir;
    float px = clamp( length( fwidth( dir ) ), 1e-4, 0.01 );
    vec3  cold, warm = skyColours( tintP, cold ), col;
    // The plates where this ray meets the ground: a jittered raster, the nearest and the second nearest middle.
    float down = max( -dir.y, 1e-4 ), s = vEye.y / down, foot = px * s / down;
    vec2  p = ( vEye.xz + dir.xz * s ) / 17.0, cell = floor( p );
    float a = 1e3, b = 1e3;
    vec2  mine = vec2( 0.0 );
    for ( int y = -1; y <= 1; ++y )
        for ( int x = -1; x <= 1; ++x )
        {
            vec2  c = cell + vec2( x, y ), j = vec2( hash13( vec3( c, 3.0 ) + 0.5 ), hash13( vec3( c, 8.0 ) + 0.5 ) );
            float d = length( c + 0.15 + 0.7 * j - p );
            if ( d < a )
            {
                b = a;
                a = d;
                mine = c;
            }
            else
                b = min( b, d );
        }
    float gap = b - a, soft = foot / 17.0, near_ = exp( -0.6 * soft );
    vec3  h = vec3( hash13( vec3( mine, 21.0 ) + 0.5 ), hash13( vec3( mine, 33.0 ) + 0.5 ),
                    hash13( vec3( mine, 47.0 ) + 0.5 ) );
    // Each plate lies a little askew and is a little wavy.
    vec3  nor = normalize( vec3( 0.022 * ( h.x - 0.5 ) * near_, 1.0, 0.022 * ( h.y - 0.5 ) * near_ ) );
    float fres = 0.10 + 0.90 * pow( 1.0 - max( dot( nor, v ), 0.0 ), 5.0 );
    if ( vPart < 0.5 )
    {
        if ( dir.y > 0.0 )
            col = heaven( dir, warm, cold, px );
        else
        {
            vec3 r = reflect( dir, nor );
            r.y = abs( r.y );
            col = heaven( normalize( r ), warm, cold, max( px, 0.0015 ) ) * clamp( 0.32 + fres, 0.0, 1.0 )
                  * vec3( 0.86, 0.92, 1.0 );
        }
    }
    else
    {
        Skin  k = skin( texMeshMaterial, texMeshMaterialLayers );
        float band = onSheet( vec4( 1536.0, 384.0, 768.0, 384.0 ) ), turn = vImage > 0.5 ? -1.0 : 1.0;
        col = k.base * ( cold * 0.20 + warm * 0.12 + 0.05 ) * ( 0.3 + 1.2 * k.shade );
        col += lit( k, v, vec3( Sun.x, turn * Sun.y, Sun.z ), vec3( 1.0, 0.92, 0.80 ) * 2.3 );
        col += lit( k, v, normalize( vec3( 0.3, turn * 0.2, -1.0 ) ), vec3( 0.45, 0.55, 0.72 ) * 0.8 );
        col += k.lamps * organ( vLocal.zxy, 11.0 ) * ( 1.0 + 0.25 * audioKick ) * ( 1.0 - 0.45 * band );
        if ( vImage > 0.5 )
            col *= clamp( 0.32 + fres, 0.0, 1.0 ) * vec3( 0.86, 0.92, 1.0 );
    }
    if ( dir.y < 0.0 && ( vPart < 0.5 || vImage > 0.5 ) )
    {
        // The cracks: dark edges, and in them a light that wells up and sinks, plate by plate.
        float e = clamp( 1.6 * audioSpectrumSlow[int( h.z * 24.0 )], 0.0, 1.0 ), w = 0.016;
        float crack = w / ( w + soft ) * exp( -gap * gap / ( ( w + soft ) * ( w + soft ) * 1.6 ) );
        float halo = exp( -gap * 7.0 ) * near_, wave = 0.6 + 0.4 * sin( 0.7 * sceneTime + 6.28 * h.x );
        vec3  below = mix( warm, vec3( 1.0, 0.72, 0.40 ), 0.35 );
        col = col * ( 1.0 - 0.75 * crack )
              + below * wave * ( 0.18 + 1.35 * e ) * ( crack + 0.16 * halo ) * exp( -s / 900.0 );
    }
    if ( dir.y < 0.0 && vPart < 0.5 || vImage > 0.5 )
        col = mix( col, mix( cold, warm, 0.45 ) * 0.22, ( 1.0 - exp( -s / 5200.0 ) ) * 0.8 );
    fragColor = vec4( max( col, 0.0 ), 1.0 );
}
