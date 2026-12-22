#version 330 core
/*****************************************************************************\
 *                             StormPassage.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  STORM PASSAGE: a freighter feeling her way through a cloud that glows from within.
 *
 *  The dust is thick enough to see: walls and shafts of it, one behind another, drifting past.  Deep inside, light
 * wells up and sinks again, now here, now there, slowly, like summer lightning behind clouds; each time the ship's side
 * takes its colour.  Her lamps draw cones in the haze.
 *
 *    sceneTime     -> the ship's way, the drift of the cloud, the slow swells of light (four to seven seconds each)
 *    audioSpectrum -> the lit decks (light only)
 *    audioSwell    -> how bright the swells become (light only)
 *    audioKick     -> the running lights (light only)
 *
 *  Per entry: tintP the storm's hue, viewP 0 beside the ship, 1 before her; sizeP her size.  Models: a ship and a
 * smaller one that follows her lights (Tools/shipyard).
 *
 *  @author René Weller
 */

out vec4 fragColor; ///< The pixel's colour (output).

uniform float          time;                   ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float          audioKick;              ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float          audioSwell;             ///< Slow loudness envelope, 0..1 (seconds).
uniform float          audioSpectrum[32];      ///< Spectrum bands, 0..1.
uniform float          audioSpectrumSlow[32];  ///< The spectrum over half a second.
uniform sampler2DArray texMeshMaterial; ///< The model's material (base colour, roughness and own light, normals).
uniform sampler2DArray texMeshMaterial2;       ///< The second model's material.
uniform int            texMeshMaterialLayers;  ///< Number of layers in texMeshMaterial.
uniform int            texMeshMaterialLayers2; ///< Number of layers in texMeshMaterial2.

uniform float tintP; ///< Hue of the nebula or the light, radians.
uniform float sizeP; ///< Size of the craft, 1 = as staged.

in vec2  vUV;     ///< Material texture coordinate.
in vec3  vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
in vec3  vPos;    ///< Position relative to the camera, along the world's axes.
in vec3  vLocal;  ///< Position in the model's own frame.
in float vPart;   ///< 0 the sky, 1 the first model, 2 the second.
in vec3  vEye;    ///< The camera's place in the world.
in vec3  vAhead;  ///< The way the ship goes (unit).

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

/**  One of the six places in the cloud where light wells up.
 *
 * @param i  Which. (in)
 * @param c  Its light now. (out)
 *
 * @return
 *   The direction to it (unit).
 **/
vec3 swell( int i, out vec3 c )
{
    float k = float( i ), per = 9.0 + 2.3 * mod( 3.0 * k, 5.0 );
    float e = max( sin( 6.2831853 * ( time / per + 0.37 * k ) ), 0.0 ); // up and down again within half of its period
    c = hsv2rgb( vec3( tintP / 6.2831853 + 0.09 * sin( 2.1 * k ), 0.45, 1.0 ) ) * e * e * ( 0.55 + 0.75 * audioSwell );
    float a = 1.05 * k + 0.02 * time;
    return normalize( vec3( sin( a ), 0.42 * sin( 1.9 * k + 0.6 ), cos( a ) ) );
}

/**  The cloud in one direction, lit from within.
 *
 * @param d     View direction (unit). (in)
 * @param px    Width of a pixel in radians. (in)
 * @param near  How near the layer is: 0 the far wall, 1 the wisps before us. (in)
 *
 * @return
 *   Its light (rgb) and how dense it is (a).
 **/
vec4 cloud( vec3 d, float px, float near )
{
    float k = mix( 2.3, 1.5, near );
    vec3  drift = vAhead * ( -( 0.010 + 0.050 * near ) * time ) + 17.0 * near;
    vec3  q = d * k + drift;
    vec3  w = vec3( fbm( q, px * k ), fbm( q + 5.2, px * k ), fbm( q + 9.7, px * k ) ) - 0.5;
    float n = fbm( q * 1.5 + 2.1 * w, px * 3.0 * k ), m = fbm( q * 3.4 - 1.7 * w + 11.0, px * 6.0 * k );
    float dens = smoothstep( 0.30, 0.74, 0.68 * n + 0.32 * m );
    float hue = tintP / 6.2831853;
    vec3  dark = hsv2rgb( vec3( hue + 0.06, 0.70, 0.13 ) ), pale = hsv2rgb( vec3( hue - 0.04, 0.45, 0.62 ) );
    vec3  col = mix( dark, pale, dens * ( 0.35 + 0.8 * m ) ) * ( 0.60 + 0.34 * audioSwell + 0.24 * audioKick );
    for ( int i = 0; i < 6; ++i )
    {
        vec3  c, l = swell( i, c );
        float a = dot( d, l );
        float wide = exp( ( a - 1.0 ) * 7.0 ), core = exp( ( a - 1.0 ) * 45.0 );
        // light in the depth: the thick parts before it stay dark, their edges burn
        float through = exp( -2.4 * dens ) + 0.55 * smoothstep( 0.42, 0.52, n ) * ( 1.0 - smoothstep( 0.52, 0.66, n ) );
        col += c * ( 0.85 * wide * ( 0.30 + 0.70 * through ) + 0.9 * core * through );
    }
    return vec4( col, dens );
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
    return cloud( d, px, 0.0 ).rgb;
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
        Skin k = vPart > 1.5 ? skin( texMeshMaterial2, texMeshMaterialLayers2 )
                             : skin( texMeshMaterial, texMeshMaterialLayers );
        k.lamps *= organ( vLocal, 14.0 );
        float hue = tintP / 6.2831853;
        vec3  fill = hsv2rgb( vec3( hue - 0.02, 0.40, 1.0 ) );
        col = k.base * fill * 0.30 * ( 0.35 + 1.4 * k.shade ) * ( 0.76 + 0.38 * audioSwell + 0.24 * audioKick );
        col += lit( k, v, normalize( vec3( 0.25, 0.85, -0.45 ) ), fill * 1.35 );
        for ( int i = 0; i < 6; ++i )
        {
            vec3 c, l = swell( i, c );
            col += lit( k, v, l, c * 2.6 ) + k.base * c * 0.16 * ( 0.35 + 1.4 * k.shade );
        }
        float run = onSheet( vec4( 2688.0, 2560.0, 384.0, 384.0 ) ),
              drive = onSheet( vec4( 2304.0, 2560.0, 384.0, 384.0 ) );
        col += k.lamps * ( 1.9 + 0.4 * audioSwell + run * ( 1.0 + 0.8 * audioKick ) + 1.4 * drive );
    }
    // the wisps between us and her, and the haze that swallows her stern
    vec4  c = cloud( dir, px, 1.0 );
    float reach = vPart < 0.5 ? 1.0 : 1.0 - exp( -dist / 105.0 );
    col = mix( col, c.rgb, reach * ( 0.20 + 0.62 * c.a ) );
    // her searchlights: two cones ahead of the bow
    for ( int i = 0; i < 2; ++i )
    {
        float size = sizeP > 0.01 ? sizeP : 1.0;
        vec3  ax = normalize( vAhead + vec3( 0.0, i == 0 ? -0.10 : 0.05, 0.0 ) ), a = vAhead * 28.0 * size - vEye;
        float de = dot( dir, ax ), da = dot( dir, a ), ea = dot( ax, a );
        float u = clamp( ( de * da - ea ) / max( 1.0 - de * de, 1e-3 ), 0.0, 70.0 );
        vec3  p = a + ax * u;
        float z = dot( p, dir ), off = length( p - dir * z ), wide = 0.5 + 0.10 * u;
        col += vec3( 1.0, 0.94, 0.82 ) * 0.34 * exp( -off * off / ( wide * wide ) ) * exp( -u / 26.0 )
               * ( 0.5 + 0.9 * c.a ) * smoothstep( 0.0, 6.0, z )
               * smoothstep( -3.0, 3.0, ( vPart < 0.5 ? 1e4 : dist ) - z );
    }
    fragColor = vec4( max( col, 0.0 ), 1.0 );
}
