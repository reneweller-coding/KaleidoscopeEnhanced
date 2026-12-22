#version 330 core
/*****************************************************************************\
 *                              EngineHeart.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ENGINE HEART: the hall in a great ship where its star burns.
 *
 *  A vessel of glass a hundred and forty metres long, coils round it as high as houses, and in it a thread of light
 * that twists and never comes to rest.  Walks in two storeys along the walls, pumps and pipes, boards that glow, and
 * the few people who mind it.
 *
 *    sceneProgress -> the way along the hall (steady; a residual drift goes on under the crossfade)
 *    sceneTime     -> the twisting of the thread
 *    audioSpectrum -> the lamps round the coils: coil by coil from the low bands to the high ones (light only)
 *    audioSwell    -> the thread and what it throws on the hall (light only)
 *    audioKick     -> the thread's heart (light only)
 *    audioChromaHue-> its colour, through hueP
 *
 *  Per entry: viewP 0 along the lower walk, 1 over the coils, 2 from the upper walk down on it, dirP which way; hueP
 * the light's colour.  Model: Tools/shipyard/ways.py, engine_hall, metres round the vessel's axis.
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

uniform float hueP; ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  The light in the vessel, seen through its glass.
 *
 * @param o   Where the ray enters the glass. (in)
 * @param d   Its direction (unit). (in)
 * @param px  Width of a pixel there, metres. (in)
 *
 * @return
 *   The light.
 **/
vec3 thread( vec3 o, vec3 d, float px )
{
    float s = max( dot( d.xy, d.xy ), 0.02 ), b = dot( o.xy, d.xy ), c = dot( o.xy, o.xy ) - 5.6 * 5.6;
    float far = ( -b + sqrt( max( b * b - s * c, 0.0 ) ) ) / s, go = far / 12.0;
    vec3  tone = hsv2rgb( vec3( hueP / 6.2831853, 0.72, 1.0 ) ),
          other = hsv2rgb( vec3( hueP / 6.2831853 + 0.13, 0.60, 1.0 ) ), sum = vec3( 0.0 );
    for ( int i = 0; i < 12; ++i )
    {
        vec3  q = o + d * go * ( float( i ) + 0.5 );
        float a = 0.16 * q.z - 0.55 * time, r = length( q.xy );
        // Three strands wound round each other, their winding never quite the same, in a mist that streams along.
        float near = 1e3;
        for ( int j = 0; j < 3; ++j )
        {
            float w = a + 2.0943951 * float( j ) + 0.7 * sin( 0.071 * q.z + 0.23 * time + float( j ) );
            float reach = 1.9 + 0.9 * sin( 0.11 * q.z - 0.31 * time + 1.7 * float( j ) );
            near = min( near, length( q.xy - reach * vec2( cos( w ), sin( w ) ) ) );
        }
        float mist = valueNoise3( vec3( q.xy * 0.75, q.z * 0.33 - 1.3 * time ) );
        float veil = smoothstep( 0.35, 0.95, mist ) * ( 1.0 - smoothstep( 3.2, 5.6, r ) );
        sum += ( mix( tone, vec3( 1.0 ), 0.55 ) * exp( -near * near * 2.6 ) * 1.05
                 + mix( tone, other, mist ) * veil * 0.16 + tone * 0.10 * exp( -near * 1.1 ) )
               * go;
    }
    return sum * ( 0.95 + 0.55 * audioSwell + 0.34 * audioKick );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float dist = length( vPos );
    vec3  dir = vPos / max( dist, 1e-4 ), v = -dir;
    float px = clamp( length( fwidth( dir ) ), 1e-4, 0.01 );
    vec3  col;
    if ( vPart < 0.5 )
        col = vec3( 0.0 );
    else
    {
        Skin  k = skin( texMeshMaterial, texMeshMaterialLayers );
        vec3  P = vLocal, tone = hsv2rgb( vec3( hueP / 6.2831853, 0.58, 1.0 ) );
        float r = length( P.xy ), glass = onSheet( vec4( 2304.0, 2560.0, 384.0, 384.0 ) ),
              run = onSheet( vec4( 2688.0, 2560.0, 384.0, 384.0 ) );
        vec3  l = vec3( -P.xy / max( r, 1e-3 ), 0.0 );
        float full = 0.62 + 0.50 * audioSwell + 0.44 * audioKick;
        if ( glass > 0.5 && r < 5.8 && abs( P.z ) < 71.0 )
        {
            vec3  m = vec3( P.xy / max( r, 1e-3 ), 0.0 );
            float face = abs( dot( m, v ) );
            col = thread( P, dir, px * dist );
            col = col - 0.45 * max( col - 0.85, 0.0 );
            col += vec3( 0.55, 0.62, 0.70 ) * 0.30 * pow( 1.0 - face, 4.0 );
        }
        else
        {
            // What the thread throws on the hall: waves of light run along it, shadows of the coils between them.
            float wave = 0.78 + 0.22 * sin( 0.16 * P.z - 0.55 * time ),
                  gap = smoothstep( 0.10, 0.60, abs( fract( ( P.z + 70.0 ) / 7.0 ) - 0.5 ) * 2.0 );
            float comes = mix( gap, 0.62, smoothstep( 9.0, 20.0, r ) );
            float to = max( dot( k.n, l ), 0.0 );
            col = k.base * ( tone * 0.36 + vec3( 0.18, 0.19, 0.22 ) ) * ( 0.45 + 1.4 * k.shade )
                  * ( 0.70 + 0.35 * audioSwell + 0.22 * audioKick );
            col += lit( k, v, l, tone * 44.0 * wave * comes * full / ( 3.0 + 0.42 * r ) );
            // The lamps under the ribs of the shell.
            vec3 a = normalize( vec3( -14.0 - P.x, 17.5 - P.y, 3.0 ) ),
                 b = normalize( vec3( 14.0 - P.x, 17.5 - P.y, 3.0 ) );
            col += lit( k, v, a, vec3( 1.1, 1.02, 0.87 ) ) + lit( k, v, b, vec3( 1.1, 1.02, 0.87 ) );
            int   coil = int( clamp( floor( ( P.z + 70.0 ) / 7.0 ), 0.0, 19.0 ) );
            float e = clamp( 1.5 * ( 0.8 * audioSpectrumSlow[coil] + 0.2 * audioSpectrum[coil] ), 0.0, 1.0 ),
                  ring = run * ( 1.0 - smoothstep( 10.5, 12.0, r ) );
            col += mix( k.lamps, tone * dot( k.lamps, vec3( 0.5 ) ), 0.92 * ring )
                   * ( ring * ( 0.45 + 2.0 * e ) + ( 1.0 - ring ) * 1.35 ) * ( 0.9 + 0.25 * audioKick );
        }
        col += tone * 0.075 * ( 1.0 - exp( -dist / 55.0 ) ) * full; // the warm air
    }
    fragColor = vec4( max( col, 0.0 ), 1.0 );
}
