#version 330 core
/*****************************************************************************\
 *                               FarmRing.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  FARM RING: where a station grows what it eats -- green in five storeys along a turning rim.
 *
 *  Racks of lettuce, beans and vines run up both walls and along the walk, each shelf under its own rosy lamps, water
 * in the channels between them, cranes on rails overhead, people with carts.  The walk climbs ahead and behind, for it
 * runs round the inside of a wheel.
 *
 *    sceneProgress -> the way along the walk (steady; a residual drift goes on under the crossfade)
 *    audioSpectrum -> the racks' lamps: every eight metres and every shelf hear a band of their own (light only)
 *    audioSwell    -> the ceiling's light and the damp air (light only)
 *    audioKick     -> the lamps over the walk (light only)
 *    audioChromaHue-> the growing light's colour, through hueP
 *
 *  Per entry: viewP the camera (0 along the walk, 1 under the cranes, 2 and 3 towards the racks), dirP which way,
 * nightP the watch (1: only the growing lights burn), hazeP the mist.  Model: Tools/shipyard/rooms.py, farm_hall.
 *
 *  @author René Weller
 */

out vec4 fragColor; ///< The pixel's colour (output).

uniform float          time;                  ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float          audioKick;             ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float          audioSwell;            ///< Slow loudness envelope, 0..1 (seconds).
uniform float          audioSpectrum[32];     ///< Spectrum bands, 0..1.
uniform float          audioSpectrumSlow[32]; ///< The spectrum over half a second.
uniform sampler2DArray texMeshMaterial;       ///< The model's material (base colour, roughness and own light, normals).
uniform int            texMeshMaterialLayers; ///< Number of layers in texMeshMaterial.

uniform float nightP; ///< The watch: 0 mainday with all lamps lit, 1 alterday, when a third burns and the signs rule.
uniform float hazeP;  ///< Mist in the cold air, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  The light the plants stand in: its colour wanders along the hall, and each shelf hears a band.
 *
 * @param q  Place in the hall: metres along it, across it, above the floor. (in)
 *
 * @return
 *   The light on a shelf.
 **/
vec3 growing( vec3 q )
{
    float bay = q.x / 8.0, c = floor( bay ), f = smoothstep( 0.35, 0.65, fract( bay ) );
    float shelf = floor( max( q.z, 0.0 ) / 2.35 ) + 7.0 * floor( ( q.y + 20.0 ) / 8.6 );
    float b0 = hash13( vec3( c, shelf, 3.0 ) ), b1 = hash13( vec3( c + 1.0, shelf, 3.0 ) );
    float e0 = audioSpectrumSlow[int( b0 * 23.0 )] * 0.8 + audioSpectrum[int( b0 * 23.0 )] * 0.2;
    float e1 = audioSpectrumSlow[int( b1 * 23.0 )] * 0.8 + audioSpectrum[int( b1 * 23.0 )] * 0.2;
    float hue = 0.90 + 0.07 * sin( 0.045 * q.x + hueP ) + 0.035 * sin( 1.7 * shelf );
    vec3  tone = mix( vec3( 1.0, 0.86, 0.72 ), hsv2rgb( vec3( hue, 0.62, 1.0 ) ), 0.72 );
    return tone * ( 0.55 + 1.05 * clamp( 1.6 * mix( e0, e1, f ), 0.0, 1.0 ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    if ( vPart < 0.5 )
    {
        fragColor = vec4( 0.0, 0.0, 0.0, 1.0 ); // no sky in here: the ceiling hides both ends
        return;
    }
    Skin  k = skin( texMeshMaterial, texMeshMaterialLayers );
    float d = length( vPos ), a = vLocal.x / 400.0;
    vec3  v = -vPos / max( d, 1e-3 ), up = vec3( cos( a ), -sin( a ), 0.0 );
    float open = 0.25 + 0.75 * k.shade, leaf = smoothstep( 0.0, 0.06, k.base.g - k.base.r );
    float lamp = onSheet( vec4( 2688.0, 2560.0, 384.0, 384.0 ) ), over = smoothstep( 11.5, 12.0, vLocal.z );
    float water = onSheet( vec4( 2304.0, 2048.0, 768.0, 512.0 ) );
    vec3  grow = growing( vLocal ) * ( 0.86 + 0.26 * audioKick ),
          day = vec3( 0.88, 0.95, 1.0 ) * mix( 1.0, 0.16, nightP ) * ( 0.80 + 0.35 * audioSwell );

    // from the ceiling, and from the racks: that light fills the shelves and spills over the walk
    float rack = smoothstep( 3.2, 5.0, abs( vLocal.y ) );
    vec3  col = k.base * open * day * 0.75 + lit( k, v, normalize( up + vec3( 0.12, 0.0, 0.10 ) ), day * 1.9 );
    col += k.base * open * grow * mix( 0.60, 1.70, rack ) * mix( 1.0, 1.25, nightP );
    col += lit( k, v, normalize( up * 0.8 + vec3( 0.0, 0.0, vLocal.y > 0.0 ? -0.6 : 0.6 ) ), grow * 1.4 );
    col += k.base * leaf * grow * vec3( 0.65, 1.0, 0.50 ) * 1.6 * pow( 1.0 - abs( dot( k.n, v ) ), 2.0 ); // light
                                                                                                          // through the
                                                                                                          // leaves
    col += water * grow * ( 0.10 + 0.55 * pow( 1.0 - max( dot( up, v ), 0.0 ), 4.0 ) );
    vec3 own = max( k.lamps.r, max( k.lamps.g, k.lamps.b ) )
               * mix( grow * 1.05, vec3( 0.80 + 0.35 * audioKick ) * mix( 1.0, 0.25, nightP ), over );
    col += mix( k.lamps * ( 0.9 + 0.3 * audioSwell ), own, lamp );

    // warm damp air
    float mist = 1.0 - exp( -d * mix( 0.0025, 0.0110, hazeP ) );
    vec3  air = ( mix( vec3( 0.30, 0.34, 0.36 ), vec3( 0.04, 0.03, 0.05 ), nightP )
                  + 0.16 * hsv2rgb( vec3( 0.90 + 0.07 * sin( hueP ), 0.45, 1.0 ) ) )
                * ( 0.62 + 0.55 * audioSwell + 0.14 * audioKick );
    fragColor = vec4( max( mix( col, air, mist ), 0.0 ), 1.0 );
}
