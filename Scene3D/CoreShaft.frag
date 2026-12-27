#version 330 core
/*****************************************************************************\
 *                              CoreShaft.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CORE SHAFT: a well through the whole of a city hull, five kilometres of terraces with gardens, one ring over the
 * other.
 *
 *  A thread of light runs down its middle and is its sun.  The gardens hang over the edges, slim bridges cross from
 * side to side, and between them people go up and down in their modules.
 *
 *    sceneTime     -> our way up or down, the modules
 *    audioSpectrum -> the thread of light: each stretch of it one band, slowed
 *    audioSwell    -> the haze in the well
 *    audioKick     -> the windows (light only)
 *
 *  Per entry: viewP 0 up, 1 across, past the terraces, 2 down; tintP the hue of the thread's light.  Models:
 *  Tools/shipyard/havens.py, city_well (many instances); glide.py, pod_swarm (a kit).
 *
 *  @author René Weller
 */

out vec4 fragColor; ///< The pixel's colour (output).

uniform float          audioKick;              ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float          audioSwell;             ///< Slow loudness envelope, 0..1 (seconds).
uniform float          audioSpectrum[32];      ///< Spectrum bands, 0..1.
uniform float          audioSpectrumSlow[32];  ///< The spectrum over half a second.
uniform sampler2DArray texMeshMaterial; ///< The model's material (base colour, roughness and own light, normals).
uniform sampler2DArray texMeshMaterial2;       ///< The second model's material.
uniform int            texMeshMaterialLayers;  ///< Number of layers in texMeshMaterial.
uniform int            texMeshMaterialLayers2; ///< Number of layers in texMeshMaterial2.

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

/**  How bright the thread of light is at a height: a slow row of bands, repeated along the well.
 *
 * @param y  The height, tens of metres. (in)
 *
 * @return
 *   0..1, smooth from band to band.
 **/
float thread( float y )
{
    return bandAt( abs( fract( y / 340.0 ) * 2.0 - 1.0 ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float dist = length( vPos );
    vec3  dir = vPos / max( dist, 1e-4 ), v = -dir;
    float px = clamp( length( fwidth( dir ) ), 1e-4, 0.01 );
    vec3  tone = mix( hsv2rgb( vec3( tintP / 6.2831853, 0.45, 1.0 ) ), vec3( 1.0, 0.95, 0.88 ), 0.45 ), col;
    vec3  haze = mix( tone, vec3( 0.60, 0.74, 0.90 ), 0.5 ) * ( 0.46 + 0.16 * audioSwell );
    vec3  eye = vWorld - vPos;
    if ( vPart < 0.5 )
        col = haze * 1.25;
    else
    {
        bool  pod = vPart > 1.5;
        Skin  k = pod ? skin( texMeshMaterial2, texMeshMaterialLayers2 )
                      : skin( texMeshMaterial, texMeshMaterialLayers );
        float band = onSheet( vec4( 1536.0, 384.0, 768.0, 384.0 ) );
        float r = length( vWorld.xz ), e = 0.55 + 0.9 * thread( vWorld.y );
        vec3  in_ = vec3( -vWorld.x, 0.0, -vWorld.z ) / max( r, 1.0 );
        col = k.base * ( haze * 1.1 + 0.10 ) * ( 0.25 + 1.1 * k.shade );
        // The thread has no end: it lights from the side, from above and from below alike.
        col += lit( k, v, in_, tone * 1.9 * e ) + lit( k, v, normalize( in_ + vec3( 0.0, 1.2, 0.0 ) ), tone * 1.7 * e )
               + lit( k, v, normalize( in_ - vec3( 0.0, 1.2, 0.0 ) ), tone * 1.4 * e );
        col += k.lamps
               * ( pod ? 1.0 + 0.4 * audioKick
                       : organ( vWorld.yxz * vec3( 1.0, 0.0, 0.0 ), 0.083 ) * 0.9 * ( 1.0 - 0.45 * band ) );
        col = mix( col, haze, 1.0 - exp( -dist * dist / ( 52000.0 + 260.0 * dist ) ) );
    }
    // The thread itself, before or behind what the mesh shows.
    float a = dot( dir.xz, dir.xz ), s = -dot( eye.xz, dir.xz ) / max( a, 1e-5 );
    float off = length( eye.xz + dir.xz * s ), wide = max( 0.45, px * s );
    float seen = smoothstep( -2.0, 2.0, ( vPart < 0.5 ? 1e5 : dist ) - s ) * step( 0.0, s ),
          b = thread( eye.y + dir.y * s );
    float thin = 0.45 / wide * exp( -s / 420.0 );
    col += tone * seen * ( 0.6 + 1.2 * b )
           * ( 1.5 * thin * smoothstep( wide, 0.35 * wide, off )
               + 0.30 * exp( -off / ( 1.2 + 2.4 * b ) ) * exp( -s / 500.0 ) );
    fragColor = vec4( max( col, 0.0 ), 1.0 );
}
