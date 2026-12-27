#version 330 core
/*****************************************************************************\
 *                              UnderSpace.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  UNDER SPACE: what the fast ships run on.  Below the space one can see lies a mesh of light, and below that another,
 * and another; a ship dips her keel into it and is pulled along, and draws a wake as a boat does.
 *
 *  The strands run on for ever.  Every lane of the mesh sounds to one band of the music, and the deep tones lift the
 * whole of it in long, slow swells, so that the lanes bend over them.
 *
 *    sceneTime     -> the ship's way over the mesh, the swells' course
 *    audioSpectrum -> each lane one band: its light; the lows: how high the swells go
 *    audioSwell    -> the wake, the ship's lights (light only)
 *    audioKick     -> the ship's lights (light only)
 *
 *  Per entry: viewP 0 from abeam, 1 from behind over the wake, 2 from beneath the first mesh; tintP the hue of the
 * first mesh, the lower ones follow it; sizeP the ship.  Models: Tools/shipyard/glide.py.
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

in vec2      vUV;     ///< Material texture coordinate.
in vec3      vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
in vec3      vPos;    ///< Position relative to the camera, along the world's axes.
in vec3      vLocal;  ///< Position in the model's own frame.
in float     vPart;   ///< 0 the sky, 1 the first model, 2 the second.
flat in vec3 vEye;    ///< The camera's place; the uppermost mesh lies at y = 0.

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

const float Pace = 7.0; ///< The ship's speed over the mesh, units a second.

/**  How high the mesh stands at a place.
 *
 * @param p     The place, x and z. (in)
 * @param wake  How much of the ship's wake lies there, 0..1. (out)
 *
 * @return
 *   The height.
 **/
float swells( vec2 p, out float wake )
{
    float low = clamp( 0.5 * ( audioSpectrumSlow[0] + audioSpectrumSlow[1] + audioSpectrumSlow[2] ), 0.0, 1.2 );
    float mid = clamp( 0.5 * ( audioSpectrumSlow[6] + audioSpectrumSlow[7] + audioSpectrumSlow[8] ), 0.0, 1.2 );
    float h = ( 0.6 + 3.0 * low ) * sin( 0.043 * p.x + 0.031 * p.y + 0.33 * sceneTime )
              * sin( 0.027 * p.y - 0.017 * p.x );
    h += ( 0.3 + 1.6 * mid ) * sin( 0.11 * p.x - 0.07 * p.y + 0.5 * sceneTime );
    // The wake: two arms, some twenty degrees to either side, crossed by short waves.
    float back = Pace * sceneTime + 26.0 - p.y, side = abs( p.x ), arm = side - 0.34 * back;
    float open = smoothstep( 0.0, 30.0, back ) * exp( -max( back, 0.0 ) / 330.0 );
    float width = 3.0 + 0.05 * max( back, 0.0 );
    wake = open * exp( -arm * arm / ( width * width ) );
    float inner = open * smoothstep( 0.0, -width, arm ) * 0.35;
    h += ( 0.6 + 0.8 * audioSwell )
         * ( 3.4 * wake * cos( 0.42 * ( side + 0.6 * back ) ) + 2.2 * inner * cos( 0.30 * back ) );
    wake += 0.6 * inner * ( 0.5 + 0.5 * cos( 0.30 * back ) );
    return h;
}

/**  A strand's light: a soft line that keeps its light when it gets thinner than a pixel.
 *
 * @param x     Distance from its middle. (in)
 * @param w     Its half width. (in)
 * @param foot  Width of a pixel there. (in)
 *
 * @return
 *   The light, 0..1.
 **/
float strand( float x, float w, float foot )
{
    float r = w + 0.7 * foot;
    return exp( -x * x / ( r * r ) ) * w / r;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float dist = length( vPos );
    vec3  dir = vPos / max( dist, 1e-4 ), v = -dir;
    float px = clamp( length( fwidth( dir ) ), 1e-4, 0.01 );
    vec3  cold, warm = skyColours( tintP, cold ), col;
    vec3  under = hsv2rgb( vec3( fract( tintP / 6.2831853 + 0.10 ), 0.60, 1.0 ) );
    if ( vPart < 0.5 )
        col = stars( dir, px ) * 0.9 + calmed( nebula( dir, warm, cold, px ) * 0.12 );
    else
    {
        Skin  k = skin( texMeshMaterial, texMeshMaterialLayers );
        float band = onSheet( vec4( 1536.0, 384.0, 768.0, 384.0 ) );
        col = k.base * ( 0.07 + cold * 0.10 ) * ( 0.3 + 1.2 * k.shade );
        col += lit( k, v, normalize( vec3( 0.5, 0.75, -0.42 ) ), vec3( 0.90, 0.94, 1.0 ) * 1.3 );
        col += lit( k, v, normalize( vec3( 0.0, -1.0, 0.25 ) ), under * ( 1.1 + 0.9 * audioSwell ) );
        col += k.lamps * organ( vLocal.zxy, 7.0 ) * ( 0.9 + 0.5 * audioSwell ) * ( 1.0 - 0.45 * band );
    }
    float end = vPart < 0.5 ? 1e6 : dist;
    for ( int i = 0; i < 3; ++i ) // the three meshes, the lower ones wider and dimmer
    {
        float f = float( i ), plane = -26.0 * f - 9.0 * f * f,
              s = ( plane - vEye.y ) / ( abs( dir.y ) < 1e-4 ? 1e-4 : dir.y );
        if ( s <= 0.0 || s > 2600.0 )
            continue;
        float wake, step_ = 9.0 + 5.0 * f;
        vec2  p = vEye.xz + dir.xz * s;
        float h = swells( p, wake ) * ( 1.0 - 0.3 * f );
        if ( i > 0 )
            wake = 0.0;
        s += clamp( h / ( abs( dir.y ) < 0.06 ? 0.06 * sign( dir.y + 1e-6 ) : dir.y ), -30.0, 30.0 ); // the raised
                                                                                                      // place lies
                                                                                                      // nearer
        if ( s <= 0.0 || s > end )
            continue;
        p = vEye.xz + dir.xz * s;
        float foot = px * s, flat_ = foot / max( abs( dir.y ), 0.03 );
        vec2  g = p / step_, near_ = ( fract( g + 0.5 ) - 0.5 ) * step_, id = floor( g + 0.5 );
        int   bx = int( hash13( vec3( id.x, 3.0, f ) + 0.5 ) * 24.0 ),
              bz = int( hash13( vec3( 5.0, id.y, f ) + 0.5 ) * 24.0 );
        float ex = clamp( 1.7 * audioSpectrumSlow[bx], 0.0, 1.0 ), ez = clamp( 1.7 * audioSpectrumSlow[bz], 0.0, 1.0 );
        // Seen aslant a pixel is long in one direction only: x lines suffer from x, z lines from z.
        vec2  wide = vec2( mix( foot, flat_, abs( dir.x ) ), mix( foot, flat_, abs( dir.z ) ) );
        float run = 0.55 + 0.45 * sin( 0.05 * p.y - 1.1 * sceneTime + 6.28 * hash13( vec3( id.x, 9.0, f ) + 0.5 ) );
        float a = strand( near_.x, 0.20, wide.x ) * ( 0.22 + 1.5 * ex * run )
                  + strand( near_.y, 0.20, wide.y ) * ( 0.16 + 1.0 * ez );
        float knot = strand( near_.x, 0.55, wide.x ) * strand( near_.y, 0.55, wide.y );
        vec3  c = hsv2rgb( vec3( fract( tintP / 6.2831853 + 0.10 + 0.13 * f ), 0.60, 1.0 ) );
        float haze = exp( -s / ( 520.0 - 90.0 * f ) ) / ( 1.0 + 0.8 * f );
        col += c * haze * ( a + 0.9 * knot + 0.9 * wake * ( 0.25 + a ) + 0.035 );
    }
    fragColor = vec4( max( col, 0.0 ), 1.0 );
}
