#version 330 core
/*****************************************************************************\
 *                              AirSphere.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  AIR SPHERE: a ball of air as large as a sun's whole realm, no ground in it anywhere, and living giants that go
 * through it.
 *
 *  They are two and a half kilometres long and older than writing.  Woods grow on their backs, and in the woods live
 * some who asked politely.  Once in twenty seconds the fins go down and up again; the clouds make way.
 *
 *    sceneTime     -> the herd's way, the beat of its fins, the riders, the camera's way
 *    audioSpectrum -> the lights that grow along the giants' flanks: each stretch one band (light only)
 *    audioSwell    -> how clear the air is
 *    audioKick     -> the riders' lamps (light only)
 *
 *  Per entry: viewP 0 abreast of them, 1 from behind, 2 they come towards us; tintP the hue of the depth; sizeP the
 * giants. The model is drawn seven times (instances).  Models: Tools/shipyard/drift.py, sky_giant, and glide.py,
 * pod_swarm.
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

uniform float viewP; ///< Which of the scene's camera places (see the file description of the .frag).
uniform float tintP; ///< Hue of the nebula or the light, radians.

in vec2      vUV;     ///< Material texture coordinate.
in vec3      vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
in vec3      vPos;    ///< Position relative to the camera, along the world's axes.
in vec3      vLocal;  ///< Position in the model's own frame.
in float     vPart;   ///< 0 the sky, 1 the first model, 2 the second.
flat in vec3 vGo;     ///< How far the camera has come.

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

/**  An endless blue air without ground: decks of cloud over and under the camera, towers of cloud round the horizon.
 *
 * @param d    View direction (unit). (in)
 * @param go   How far the camera has come, tens of metres. (in)
 * @param sun  Direction to the sun (unit). (in)
 * @param low  The colour of the depth. (in)
 * @param px   Width of a pixel in radians. (in)
 *
 * @return
 *   The light.
 **/
vec3 blueAir( vec3 d, vec3 go, vec3 sun, vec3 low, float px )
{
    float s = max( dot( d, sun ), 0.0 ), level = exp( -3.2 * abs( d.y + 0.05 ) );
    vec3  col = mix( low, vec3( 0.16, 0.36, 0.66 ), smoothstep( -0.75, 0.35, d.y ) );
    vec3  haze = mix( vec3( 0.52, 0.68, 0.84 ), vec3( 0.98, 0.84, 0.66 ), 0.7 * pow( s, 3.0 ) );
    col = mix( col, haze, 0.72 * level );
    // towers far off, their tops lit from the sun's side
    vec3  q = vec3( normalize( d.xz + 1e-5 ) * 2.6, d.y * 3.4 );
    float n = fbm( q + vec3( 0.0004 * go.xz, 0.004 * time ), px * 3.4 ),
          m = fbm( q * 1.0 + vec3( 0.10 * sun.xz, 0.13 ), px * 6.0 );
    float body = smoothstep( 0.50, 0.64, n + 0.10 * level - 0.26 * abs( d.y + 0.06 ) );
    vec3  lit_ = mix( vec3( 0.42, 0.52, 0.68 ), vec3( 1.0, 0.95, 0.88 ), smoothstep( -0.07, 0.11, n - m + 0.02 ) );
    col = mix( col, mix( lit_, haze, 0.35 ), 0.80 * body );
    // two decks: one far below, one above
    for ( int i = 0; i < 2; ++i )
    {
        float h = ( i == 0 ? -420.0 : 560.0 ) - go.y, t = h / ( abs( d.y ) < 1e-3 ? 1e-3 : d.y );
        if ( t <= 0.0 )
            continue;
        vec2  p = ( d.xz * t + go.xz ) * 0.0016;
        float f = px * t * 0.0016 / max( abs( d.y ), 0.03 );
        float c = fbm( vec3( p, 3.0 + 5.0 * float( i ) + 0.006 * time ), f ),
              c2 = fbm( vec3( p + 0.10 * sun.xz, 3.0 + 5.0 * float( i ) + 0.006 * time ), f );
        float deck = smoothstep( 0.44, 0.66, c ) * exp( -t / 5200.0 ) * ( i == 0 ? 0.92 : 0.70 );
        vec3  tone = i == 0 ? mix( vec3( 0.36, 0.47, 0.66 ), vec3( 0.97, 0.95, 0.92 ),
                                   smoothstep( -0.05, 0.10, c - c2 + 0.03 ) )
                            : vec3( 0.62, 0.70, 0.82 );
        col = mix( col, mix( tone, haze, 0.25 ), deck );
    }
    return col + vec3( 1.0, 0.86, 0.66 ) * ( 0.22 * pow( s, 12.0 ) + 0.75 * pow( s, 500.0 ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float dist = length( vPos );
    vec3  dir = vPos / max( dist, 1e-4 ), v = -dir;
    float px = clamp( length( fwidth( dir ) ), 1e-4, 0.01 );
    vec3  Sun = normalize( viewP > 1.5 ? vec3( 0.55, 0.50, 0.55 ) : vec3( -0.50, 0.46, 0.62 ) );
    vec3  low = hsv2rgb( vec3( tintP / 6.2831853, 0.72, 0.30 ) ), air = blueAir( dir, vGo * 12.0, Sun, low, px ) * 1.30,
          col = air;
    if ( vPart > 0.5 )
    {
        bool  rider = vPart > 1.5;
        Skin  k = rider ? skin( texMeshMaterial2, texMeshMaterialLayers2 )
                        : skin( texMeshMaterial, texMeshMaterialLayers );
        float fin = onSheet( vec4( 1536.0, 2048.0, 768.0, 768.0 ) );
        vec3  above = mix( vec3( 0.20, 0.30, 0.46 ), vec3( 0.50, 0.60, 0.72 ), 0.5 + 0.5 * k.n.y );
        col = k.base * mix( low * 0.9, above, 0.5 + 0.5 * k.n.y ) * ( 0.25 + 0.95 * k.shade );
        col += lit( k, v, Sun, vec3( 1.0, 0.90, 0.74 ) * 3.4 );
        col += lit( k, v, normalize( vec3( 0.2, 0.6, -0.8 ) ), vec3( 0.62, 0.72, 0.86 ) * 1.5 ); // the bright air all
                                                                                                 // round
        col += k.base * fin * vec3( 1.0, 0.62, 0.36 ) * 0.9 * pow( max( dot( dir, Sun ), 0.0 ), 3.0 ); // light through
                                                                                                       // the fins
        if ( rider )
            col += k.lamps * ( 0.9 + 0.5 * audioKick );
        else
            col += k.lamps * organ( vLocal.zxy * vec3( 1.0, 0.0, 0.0 ), 22.0 ) * mix( 1.0, 0.30, fin );
        float clear = mix( 1250.0, 1900.0, audioSwell );
        col = mix( col, mix( air, vec3( 0.56, 0.70, 0.84 ), 0.45 ), 1.0 - exp( -dist / clear ) );
    }
    fragColor = vec4( max( col, 0.0 ), 1.0 );
}
