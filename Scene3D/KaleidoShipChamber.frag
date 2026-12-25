#version 330 core
/*****************************************************************************\
 *                          KaleidoShipChamber.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  KALEIDO SHIP CHAMBER: a kaleidoscope whose chamber holds a star freighter, or a station.
 *
 *  Two mirrors stand before the eye, and between them the craft turns, close enough to read its plates and windows;
 *  behind it lies the open sky with the photo's colours as a nebula.  The mirrors make a rose of it: hulls grow out of
 *  each other along the mirrors, close to rings, open to stars, and every petal is the whole craft again, turned over.
 *  Nothing is copied from a picture: each image is the model itself, drawn once more behind its mirror, as sharp as the
 *  first.
 *
 *    sceneTime     -> the craft rolls, yaws and wanders behind the mirrors (constant speeds)
 *    audioSpectrum -> the lit decks: every section of the hull follows one band
 *    audioSwell    -> the nebula and the sun
 *    audioKick     -> the running lights and the drives
 *
 *  Per entry: the model; instances is the number of images, twice the petals; sizeP the craft's size.  Per activation:
 *  poseP how it lies, placeP how far from the mirrors' edge it turns.
 *
 *  @author René Weller
 */

out vec4 fragColor; ///< The pixel's colour (output).

uniform float          sceneTime;             ///< Seconds since this activation (starts at 0).
uniform float          audioKick;             ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float          audioSwell;            ///< Slow loudness envelope, 0..1 (seconds).
uniform float          audioSpectrum[32];     ///< Spectrum bands, 0..1.
uniform float          audioSpectrumSlow[32]; ///< The spectrum over half a second.
uniform int            meshInstances;         ///< Number of images: twice the number of petals.
uniform float          interpolation;         ///< Photo cross-fade: 0 = tex0, 1 = tex1.
uniform sampler2D      tex0;                  ///< The current photo.
uniform sampler2D      tex1;                  ///< The next photo (cross-faded in by interpolation).
uniform sampler2DArray texMeshMaterial;       ///< The model's material (base colour, roughness and own light, normals).
uniform int            texMeshMaterialLayers; ///< Number of layers in texMeshMaterial.

uniform float poseP; ///< How the craft lies in the chamber at first, 0..1.

in vec2       vUV;     ///< Material texture coordinate.
in vec3       vNormal; ///< Surface normal in the chamber; its length is the share of the sky the spot sees.
in vec3       vPos;    ///< Position in the chamber, relative to the eye.
in vec3       vLocal;  ///< Position in the craft's own frame, its longest side 1.
in vec3       vCut;    ///< How far inside the two mirrors (xy), times z.
flat in float vImage;  ///< How many reflections made this image; -1 the sky.

/** Where the sun stands between the mirrors, on the screen. */
const vec2 SunPlace = vec2( 0.62, 0.20 );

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

/**  Pseudo-random number 0..1 from a cell of the plane.
 *
 * @param c  The cell. (in)
 *
 * @return
 *   The number.
 **/
float hash12( ivec2 c )
{
    uvec2 q = uvec2( c ) * uvec2( 1597334673u, 3812015801u );
    uint  h = ( q.x ^ q.y ) * 1597334673u;
    return float( h ^ ( h >> 15 ) ) * ( 1.0 / 4294967295.0 );
}

/**  Smooth value noise of the plane, 0..1.
 *
 * @param x  The position. (in)
 *
 * @return
 *   The noise.
 **/
float valueNoise2( vec2 x )
{
    ivec2 i = ivec2( floor( x ) );
    vec2  f = fract( x );
    f = f * f * f * ( f * ( f * 6.0 - 15.0 ) + 10.0 );
    return mix( mix( hash12( i ), hash12( i + ivec2( 1, 0 ) ), f.x ),
                mix( hash12( i + ivec2( 0, 1 ) ), hash12( i + ivec2( 1, 1 ) ), f.x ), f.y );
}

/**  Fractal noise, 0..1.
 *
 * @param p  The position. (in)
 * @param n  How many octaves. (in)
 * @param t  How far the octaves have drifted, each its own way, so that the clouds change their shape. (in)
 *
 * @return
 *   The noise.
 **/
float fbm( vec2 p, int n, float t )
{
    float v = 0.0, a = 0.52;
    for ( int i = 0; i < n; ++i )
    {
        v += a * valueNoise2( p + t * vec2( cos( 2.4 * float( i ) ), sin( 2.4 * float( i ) ) ) );
        p = mat2( 1.6, 1.2, -1.2, 1.6 ) * p + 7.1;
        a *= 0.5;
    }
    return v;
}

/**  One layer of round stars, one at a jittered place in some of the cells of a raster.
 *
 * @param p      The place on the sky. (in)
 * @param k      Cells across a unit. (in)
 * @param share  Share of the cells that hold a star. (in)
 * @param px     Width of a pixel. (in)
 *
 * @return
 *   The light of the layer.
 **/
vec3 starLayer( vec2 p, float k, float share, float px )
{
    vec2  cell = floor( p * k );
    vec3  h = vec3( hash13( vec3( cell, k ) ), hash13( vec3( cell, k + 3.1 ) ), hash13( vec3( cell, k + 7.7 ) ) );
    float r = max( 1.0 * px * k, 0.025 );
    vec2  e = fract( p * k ) - 0.5 - ( h.xy - 0.5 ) * ( 1.0 - 5.0 * min( r, 0.19 ) );
    float m = hash13( vec3( cell, k + 13.3 ) );
    return step( h.z, share ) * exp( -dot( e, e ) / ( r * r ) ) * ( 0.03 + 0.22 * m * m + 1.6 * pow( m, 14.0 ) )
           * mix( vec3( 1.0, 0.80, 0.62 ), vec3( 0.72, 0.84, 1.0 ), h.x );
}

/**  One of the photo's colours: of four large pieces round a place the more colourful ones count more.
 *
 * @param p  Where on the photo, 0..1. (in)
 *
 * @return
 *   The colour, its strongest channel 1.
 **/
vec3 photoHue( vec2 p )
{
    vec4 sum = vec4( 0.0 );
    for ( int i = 0; i < 4; ++i )
    {
        vec2  q = p + 0.13 * vec2( cos( 1.5707963 * float( i ) ), sin( 1.5707963 * float( i ) ) );
        vec3  c = mix( textureLod( tex0, q, 6.0 ).rgb, textureLod( tex1, q, 6.0 ).rgb, interpolation );
        float top = max( c.r, max( c.g, c.b ) ), w = 0.02 + pow( top - min( c.r, min( c.g, c.b ) ), 2.0 );
        sum += vec4( c / ( top + 0.02 ), 1.0 ) * w;
    }
    return sum.rgb / sum.w;
}

/**  The sky behind the craft: a nebula in two of the photo's colours, with dark lanes, and stars.
 *
 * @param p   The place between the mirrors. (in)
 * @param px  Width of a pixel. (in)
 *
 * @return
 *   The light of the sky.
 **/
vec3 backdrop( vec2 p, float px )
{
    vec2  q = 1.5 * p + vec2( 0.004 * sceneTime, 37.0 * poseP );
    float t = 0.012 * sceneTime, a = fbm( q, 3, t ), n = fbm( q * 1.6 + 2.6 * vec2( a, 0.7 - a ), 5, t );
    float fold = 1.0 - abs( 2.0 * fbm( q * 1.9 + 2.2 * vec2( n, -n ) + 17.0, 5, -t ) - 1.0 ); // bright edges, dark
                                                                                              // lanes
    float dens = smoothstep( 0.30, 0.72, n );
    vec3  warm = photoHue( vec2( 0.30, 0.62 ) ), cold = photoHue( vec2( 0.72, 0.25 ) );
    vec3  col = ( 0.34 * cold * cold * ( 0.3 + fold ) + warm * warm * smoothstep( 0.44, 0.80, n ) ) * dens;
    col *= mix( 0.14, 1.25, smoothstep( 0.45, 0.98, fold ) );
    col += mix( warm, vec3( 1.0 ), 0.25 ) * 0.9 * pow( fold, 9.0 ) * smoothstep( 0.36, 0.70, n );
    col *= 0.45 + 0.45 * audioSwell;
    vec2 s = p + vec2( 0.0011, -0.0007 ) * sceneTime;
    col += ( starLayer( s, 13.0, 0.75, px ) + starLayer( s + 3.7, 29.0, 0.60, px )
             + 0.6 * starLayer( s + 7.1, 61.0, 0.50, px ) )
           * ( 1.0 - 0.7 * dens );
    // a sun between the mirrors, which the craft hides and gives free
    float d = length( p - SunPlace );
    return col
           + mix( warm, vec3( 1.0 ), 0.55 ) * ( 0.00007 / ( d * d + 0.00004 ) + 0.05 * exp( -d / 0.10 ) )
                 * ( 0.8 + 0.4 * audioSwell );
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

/**  Reads the model's material at this fragment; the derivatives come from before the cut at the mirrors.
 *
 * @param dx  Derivative of the texture coordinate along x. (in)
 * @param dy  Derivative of the texture coordinate along y. (in)
 * @param px  Derivative of the position along x. (in)
 * @param py  Derivative of the position along y. (in)
 *
 * @return
 *   The surface.
 **/
Skin skin( vec2 dx, vec2 dy, vec3 px, vec3 py )
{
    Skin k;
    k.base = textureGrad( texMeshMaterial, vec3( vUV, 0.0 ), dx, dy ).rgb;
    k.rough = 0.55;
    k.metal = 0.35;
    float lamp = 0.0;
    if ( texMeshMaterialLayers >= 2 )
    {
        vec4 mr = textureGrad( texMeshMaterial, vec3( vUV, 1.0 ), dx, dy );
        k.rough = mr.g;
        k.metal = mr.b;
        lamp = mr.r;
    }
    // The base colour gives the lamp only its hue: as a factor it would dim it a second time.
    k.lamps = k.base * ( lamp / max( max( k.base.r, max( k.base.g, k.base.b ) ), 0.02 ) );
    k.shade = min( length( vNormal ), 1.0 );
    k.n = normalize( vNormal );
    if ( texMeshMaterialLayers >= 3 )
    {
        vec3  m = textureGrad( texMeshMaterial, vec3( vUV, 2.0 ), dx, dy ).rgb * 2.0 - 1.0;
        vec3  a = cross( py, k.n ), b = cross( k.n, px ), t = a * dx.x + b * dy.x, u = a * dx.y + b * dy.y;
        float inv = inversesqrt( max( max( dot( t, t ), dot( u, u ) ), 1e-12 ) );
        // In the chamber the screen's axes run the right way round only in every other image: the tangent frame's sign
        // follows the turn.
        float side = dot( cross( px, py ), k.n ) * dot( k.n, vPos ) > 0.0 ? 1.0 : -1.0;
        k.n = normalize( mat3( -side * t * inv, side * u * inv, k.n ) * normalize( m + vec3( 0.0, 0.0, 1e-3 ) ) );
    }
    // The coarsest mip is the sheet's average: dark and bright liveries come out alike.
    vec3 avg = textureLod( texMeshMaterial, vec3( 0.5, 0.5, 0.0 ), 20.0 ).rgb;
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
 * @param q  Position in the craft's own frame. (in)
 *
 * @return
 *   The factor for the lamps: 0.55 in silence, up to 1.7 where the band is loud, and a third more on the kick.
 **/
float organ( vec3 q )
{
    int   band = int( hash13( floor( q * 14.0 + 0.37 ) + 3.5 ) * 24.0 );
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 dx = dFdx( vUV ), dy = dFdy( vUV ), p = vCut.xy / vCut.z;
    vec3 px = dFdx( vPos ), py = dFdy( vPos ), col;
    vec2 e = fwidth( p );
    if ( vImage < -0.5 )
    {
        // the sky lies behind both mirrors: fold the place on the screen between them
        float wedge = 6.2831853 / max( float( meshInstances ), 2.0 ), t = tan( 0.5 * 0.9599311 );
        vec2  s = 0.5 * vPos.xy / ( max( vPos.z, 1e-3 ) * t );
        float a = atan( s.y, s.x ) - 0.006 * sceneTime, r = length( s );
        a = abs( mod( a + wedge, 2.0 * wedge ) - wedge );
        s = r * vec2( cos( a ), sin( a ) );
        col = vPos.z > 0.0 ? backdrop( s, 0.7 * max( e.x, 1e-4 ) ) : vec3( 0.0 );
        fragColor = vec4( max( col, 0.0 ), 1.0 );
        return;
    }
    if ( p.x < -0.12 * e.x || p.y < -0.12 * e.y )
        discard;
    Skin  k = skin( dx, dy, px, py );
    vec3  v = -normalize( vPos );
    vec3  warm = photoHue( vec2( 0.30, 0.62 ) ), cold = photoHue( vec2( 0.72, 0.25 ) );
    float run = onSheet( vec4( 2688.0, 2560.0, 384.0, 384.0 ) ),
          drive = onSheet( vec4( 2304.0, 2560.0, 384.0, 384.0 ) );
    k.lamps *= organ( vLocal );
    col = k.base * ( warm * 0.16 + cold * 0.20 ) * ( 0.35 + 1.3 * k.shade );
    col += lit( k, v, normalize( vec3( 0.45, 0.60, -0.55 ) ),
                mix( vec3( 1.0 ), warm, 0.30 ) * 2.7 * ( 0.85 + 0.3 * audioSwell ) );
    col += lit( k, v, normalize( vec3( -0.65, -0.35, 0.10 ) ), warm * 1.6 );
    col += lit( k, v, normalize( vec3( 2.0 * 0.5206 * SunPlace, 1.0 ) ), mix( warm, vec3( 1.0 ), 0.5 ) * 2.6 );
    col += k.lamps * ( 1.6 + 0.4 * audioSwell + run * ( 0.8 + 0.6 * audioKick ) + drive );
    float rim = pow( 1.0 - abs( dot( k.n, v ) ), 3.0 ) * k.shade;
    col += cold * rim * 0.16;
    col *= pow( 0.965, vImage ); // every reflection takes a little light
    fragColor = vec4( max( col, 0.0 ), 1.0 );
}
