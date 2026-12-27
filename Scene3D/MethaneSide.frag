#version 330 core
/*****************************************************************************\
 *                              MethaneSide.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  METHANE SIDE: the other half of a station, behind the wall, where the air is not air and nobody has built a floor.
 *
 *  Those who live here drift, each a folded leaf with ribbons behind it.  Their nests hang on cords and shine through;
 * the fog is thick and has a colour.  Traders come as far as the pane.
 *
 *    sceneTime     -> their drifting and breathing, the wave along the ribbons, our way
 *    audioSpectrum -> the nests' light: along the hall lies the spectrum; the veins in the walls, one band a piece
 *    audioSwell    -> the fog
 *    audioKick     -> the bright spots on their heads (light only)
 *
 *  Per entry: viewP 0 down the middle, 1 through the pane of a cart, 2 up among the nests; tintP the hue of the fog.
 *  Models: Tools/shipyard/nights.py, fog_hall (many instances), fog_folk (a kit).
 *
 *  @author René Weller
 */

out vec4 fragColor; ///< The pixel's colour (output).

uniform float          sceneTime;              ///< Seconds since this activation (starts at 0).
uniform float          audioKick;              ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float          audioSwell;             ///< Slow loudness envelope, 0..1 (seconds).
uniform float          audioSpectrumSlow[32];  ///< The spectrum over half a second.
uniform sampler2DArray texMeshMaterial; ///< The model's material (base colour, roughness and own light, normals).
uniform sampler2DArray texMeshMaterial2;       ///< The second model's material.
uniform int            texMeshMaterialLayers;  ///< Number of layers in texMeshMaterial.
uniform int            texMeshMaterialLayers2; ///< Number of layers in texMeshMaterial2.

uniform float viewP; ///< Which of the scene's camera places (see the file description of the .frag).
uniform float tintP; ///< Hue of the nebula or the light, radians.

in vec2  vUV;     ///< Material texture coordinate.
in vec3  vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
in vec3  vPos;    ///< Position relative to the camera, along the world's axes.
in vec3  vLocal;  ///< Position in the model's own frame.
in vec3  vWorld;  ///< Position in the scene, tens of metres.
in float vPart;   ///< 0 the sky, 1 the first model, 2 the second.
in float vBody;   ///< 1 on the body of one of them, 0 on the ribbons.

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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float dist = length( vPos );
    vec3  dir = vPos / max( dist, 1e-4 ), v = -dir;
    float px = clamp( length( fwidth( dir ) ), 1e-4, 0.01 );
    vec3  mist = hsv2rgb( vec3( tintP / 6.2831853, 0.55, 1.0 ) ),
          glow = hsv2rgb( vec3( tintP / 6.2831853 + 0.42, 0.50, 1.0 ) ), col, eye = vWorld - vPos;
    float wisp = fbm( vec3( vWorld.xy * 0.13, vWorld.z * 0.08 - 0.05 * sceneTime ), 0.05 );
    vec3  fog = mix( mist, vec3( 0.5 ), 0.15 ) * ( 0.30 + 0.12 * audioSwell ) * ( 0.60 + 0.8 * wisp );
    if ( vPart < 0.5 )
        col = fog;
    else
    {
        bool  folk = vPart > 1.5;
        Skin  k = folk ? skin( texMeshMaterial2, texMeshMaterialLayers2 )
                       : skin( texMeshMaterial, texMeshMaterialLayers );
        float nest = onSheet( vec4( 2304.0, 2048.0, 768.0, 512.0 ) ),
              wall = folk ? 0.0 : onSheet( vec4( 2304.0, 0.0, 768.0, 768.0 ) );
        float e = bandAt( abs( fract( vWorld.z / 60.0 ) * 2.0 - 1.0 ) ),
              thin = pow( 1.0 - max( dot( k.n, v ), 0.0 ), 2.0 );
        vec3  in_ = normalize( vec3( -vWorld.xy, 0.0 ) + vec3( 0.0, 0.01, 0.0 ) );
        k.rough = max( k.rough, 0.72 ); // skin, not glass
        k.metal = 0.0;
        col = k.base * ( fog * 1.3 + 0.04 ) * ( 0.3 + 1.2 * k.shade );
        col += lit( k, v, normalize( in_ + vec3( 0.0, 0.5, 0.4 ) ), mix( glow, vec3( 1.0 ), 0.35 ) * 0.9 );
        col += lit( k, v, normalize( vec3( 0.2, -0.7, -0.6 ) ), mist * 0.55 );
        if ( folk )
        {
            // One sees light through them: brighter where they are thin, and along the ribbons it runs back in beads.
            vec3 own = mix( glow, vec3( 1.0, 0.85, 0.60 ), 0.5 );
            col += vBody * own * ( 0.08 + 0.55 * thin ) * ( 0.7 + 0.8 * e );
            col += ( 1.0 - vBody ) * own * 0.42
                   * ( 0.35 + 0.65 * pow( 0.5 + 0.5 * sin( 6.0 * vLocal.z + 1.6 * sceneTime ), 4.0 ) );
            col += k.lamps * ( 0.55 + 0.5 * audioKick );
        }
        else
        {
            col += k.lamps * ( nest > 0.5 ? ( 1.3 + 2.4 * e ) * ( 1.0 - 0.6 * thin ) : wall > 0.5 ? 0.55 + 1.1 * e
                                                                                                  : 1.0 );
            col += nest * mix( glow, vec3( 1.0, 0.80, 0.55 ), 0.55 ) * ( 0.16 + 0.55 * e ) * ( 1.0 - thin );
        }
        col = mix( fog, col, exp( -dist / 26.0 - dist * dist / 5200.0 ) );
    }
    if ( viewP > 0.5 && viewP < 1.5 )
    {
        // The pane: a rounded window that goes with us, a lit seal round it, a little of the cart's own light on the
        // glass.
        vec3  F = normalize( vec3( 0.52, -0.05, 1.0 ) ), X = normalize( cross( vec3( 0.0, 1.0, 0.0 ), F ) ),
              Y = cross( F, X );
        vec2  q = vec2( dot( dir, X ), dot( dir, Y ) ) / dot( dir, F ), a = abs( q ) - vec2( 0.60, 0.25 );
        float d = length( max( a, 0.0 ) ) + min( max( a.x, a.y ), 0.0 ) - 0.14,
              frame = smoothstep( -0.0015, 0.0015, d );
        float bolt = 0.0;
        vec3  metal = vec3( 0.040, 0.043, 0.050 ) * ( 0.7 + 0.6 * fbm( vec3( q * 30.0, 1.0 ), 0.05 ) )
                      * ( 1.0 + 2.0 * exp( -d * 60.0 ) );
        metal += mist * 0.10 * exp( -d * 26.0 ) + glow * 0.55 * exp( -pow( ( d - 0.020 ) / 0.0022, 2.0 ) );
        col = mix( col + vec3( 0.020, 0.022, 0.026 ) * smoothstep( -0.20, 0.0, d ), metal, frame );
    }
    fragColor = vec4( max( col, 0.0 ), 1.0 );
}
