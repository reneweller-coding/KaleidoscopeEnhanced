#version 330 core
/*****************************************************************************\
 *                              ShellTowers.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SHELL TOWERS: one storey of a world made of shells, a land under a sky that is the floor of the next one.
 *
 *  Towers a kilometre and a half high carry it, wide at the foot and wide again where they meet the sky, with gardens
 * and small towns on their branches.  Suns roll along on tracks under the ceiling, and every tower has its day as they
 * go by.
 *
 *    sceneTime     -> our flight, the suns' rolling, the city hull between the towers
 *    audioSpectrum -> the towers' windows, each storey one band (light only); the lamps of the sky, field by field
 *    audioSwell    -> the haze round the suns
 *    audioKick     -> the windows (light only)
 *
 *  Per entry: viewP 0 half way up, 1 under the sky, 2 low over the land; tintP the hue of the suns.  Models:
 *  Tools/shipyard/havens.py, shell_tower (many instances); a city hull of glide.py.
 *
 *  @author René Weller
 */

out vec4 fragColor; ///< The pixel's colour (output).

uniform float          sceneTime;              ///< Seconds since this activation (starts at 0).
uniform float          audioKick;              ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float          audioSwell;             ///< Slow loudness envelope, 0..1 (seconds).
uniform float          audioSpectrum[32];      ///< Spectrum bands, 0..1.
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

const float High = 75.0; ///< Half the height of the storey, tens of metres (Tools/shipyard/havens.py, TOWER).

/**  Where one of the suns is that roll along under the sky of this storey.
 *
 * @param i  Which one, 0..3. (in)
 *
 * @return
 *   Its place, tens of metres.
 **/
vec3 rolling( int i )
{
    float f = float( i );
    return vec3( i % 2 == 0 ? 175.0 : -470.0, 58.0, 330.0 + 620.0 * f + ( i % 2 == 0 ? 2.4 : -2.0 ) * sceneTime );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float dist = length( vPos );
    vec3  dir = vPos / max( dist, 1e-4 ), v = -dir;
    float px = clamp( length( fwidth( dir ) ), 1e-4, 0.01 );
    vec3  tone = mix( hsv2rgb( vec3( tintP / 6.2831853, 0.50, 1.0 ) ), vec3( 1.0, 0.92, 0.80 ), 0.40 ), col;
    vec3  haze = mix( tone, vec3( 0.42, 0.60, 0.86 ), 0.62 ) * ( 0.66 + 0.12 * audioSwell ), eye = vWorld - vPos;
    float end = dist;
    if ( vPart < 0.5 )
    {
        // The land below and the sky above are two planes.
        bool roof = dir.y > 0.0;
        end = ( ( roof ? High : -High ) - eye.y ) / ( abs( dir.y ) < 1e-4 ? ( roof ? 1e-4 : -1e-4 ) : dir.y );
        vec3  p = eye + dir * end;
        float f = px * end / max( abs( dir.y ), 1e-3 );
        vec3  lightHere = vec3( 0.0 );
        for ( int i = 0; i < 4; ++i )
        {
            vec3 d = rolling( i ) - p;
            lightHere += tone * abs( d.y ) / length( d ) * 3.0 / ( 1.0 + dot( d, d ) / 52000.0 );
        }
        if ( roof )
        {
            // Girders, plates, and lamps that are the stars of the land beneath.
            vec2  g = abs( fract( p.xz / 44.0 ) - 0.5 );
            float beam = smoothstep( 0.44, 0.47, max( g.x, g.y ) ) * exp( -f * 0.10 );
            col = vec3( 0.105, 0.120, 0.150 ) * ( 0.65 + 0.7 * fbm( vec3( p.xz * 0.035, 4.0 ), f * 0.035 ) )
                  * ( 1.0 - 0.45 * beam );
            col = col * ( 0.9 + 1.1 * lightHere ) + haze * 0.05;
            vec2  c = floor( p.xz / 11.0 );
            vec3  h = vec3( hash13( vec3( c, 1.0 ) ), hash13( vec3( c, 2.0 ) ), hash13( vec3( c, 3.0 ) ) );
            float r = length( p.xz / 11.0 - c - 0.2 - 0.6 * h.xy ), wide = max( 0.045, f / 11.0 );
            float e = clamp( 1.5 * audioSpectrumSlow[int( 24.0 * hash13( vec3( floor( c / 5.0 ), 9.0 ) ) )], 0.0, 1.0 );
            col += step( 0.55, h.z ) * smoothstep( wide, 0.4 * wide, r ) * min( 0.045 / wide, 1.0 )
                   * vec3( 1.0, 0.86, 0.66 ) * ( 0.35 + 1.3 * e );
        }
        else
        {
            vec3  g = vec3( p.xz * 0.0065, 2.0 + viewP );
            float level = fbm( g, f * 0.0065 ) + 0.30 * ( fbm( g * 5.0, f * 0.033 ) - 0.5 ),
                  m = fbm( g * 17.0, f * 0.11 );
            float land = smoothstep( 0.470, 0.482, level );
            vec3  soil = mix( vec3( 0.13, 0.22, 0.09 ), vec3( 0.40, 0.34, 0.20 ),
                              smoothstep( 0.48, 0.66, level + 0.35 * ( m - 0.5 ) ) )
                         * ( 0.70 + 0.6 * m );
            col = mix( vec3( 0.045, 0.150, 0.195 ), soil, land ) * ( 0.75 + 1.1 * lightHere );
            for ( int i = 0; i < 4; ++i ) // the suns in the water
            {
                vec3 s = normalize( rolling( i ) - p );
                col += ( 1.0 - land ) * tone * 0.9
                       * pow( max( dot( reflect( dir, vec3( 0.0, 1.0, 0.0 ) ), s ), 0.0 ), 260.0 );
            }
            float town = smoothstep( 0.60, 0.68, fbm( g * 3.0 + 9.0, f * 0.02 ) ) * land;
            col += town * vec3( 1.0, 0.72, 0.42 ) * smoothstep( 0.50, 0.72, m ) * 0.30;
        }
    }
    else
    {
        bool  ship = vPart > 1.5;
        Skin  k = ship ? skin( texMeshMaterial2, texMeshMaterialLayers2 )
                       : skin( texMeshMaterial, texMeshMaterialLayers );
        float band = onSheet( vec4( 1536.0, 384.0, 768.0, 384.0 ) );
        col = k.base * ( haze * 1.15 + 0.08 ) * ( 0.3 + 1.1 * k.shade );
        col += lit( k, v, normalize( vec3( -0.4, 0.25, -0.9 ) ), mix( haze, tone, 0.4 ) * 0.9 );
        for ( int i = 0; i < 4; ++i )
        {
            vec3 d = rolling( i ) - vWorld;
            col += lit( k, v, normalize( d ), tone * 3.4 / ( 1.0 + dot( d, d ) / 52000.0 ) );
        }
        col += k.lamps * organ( vWorld.yxz * vec3( 1.0, 0.0, 0.0 ), 0.09 ) * 0.95 * ( 1.0 - 0.45 * band );
    }
    col = mix( col, haze, 1.0 - exp( -end * end / ( 620000.0 + 800.0 * end ) ) );
    for ( int i = 0; i < 4; ++i ) // the suns and the air that glows round them
    {
        vec3  d = rolling( i ) - eye;
        float s = dot( d, dir ), off = sqrt( max( dot( d, d ) - s * s, 0.0 ) ),
              seen = smoothstep( -12.0, 12.0, end - s ) * step( 0.0, s );
        col += seen * tone
               * ( 1.6 * smoothstep( 7.6, 6.4 - 1.5 * px * s, off )
                   + ( 0.42 + 0.25 * audioSwell ) * exp( -off / 26.0 ) )
               * exp( -s / 1900.0 );
    }
    fragColor = vec4( max( col, 0.0 ), 1.0 );
}
