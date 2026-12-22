#version 330 core
/*****************************************************************************\
 *                               ColdHold.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  COLD HOLD: a freighter's hold, as cold as the night outside, and the cans that travel through it.
 *
 *  Racks as high as a house on both sides, cans in all of them, frost on every edge.  On four pairs of rails more cans
 * come out of the dark, go by without a sound and into the dark again.  On a hoist, very small, two people count.
 *
 *    sceneTime     -> the cans on their rails, each lane its own speed; the floating rime
 *    sceneProgress -> the camera's way down the hold
 *    audioSpectrum -> the strips of lamps on the uprights: bay by bay one band (light only)
 *    audioSwell    -> the cold light everywhere (light only)
 *    audioKick     -> the strips, the travelling cans' lamps (light only)
 *
 *  Per entry: viewP 0 down the middle, 1 from beside the two who count, 2 from under the roof straight down on it;
 * tintP the hue of the cold.  Model: Tools/shipyard/below.py, cold_hold, metres.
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

uniform float tintP; ///< Hue of the nebula or the light, radians.

in vec2  vUV;     ///< Material texture coordinate.
in vec3  vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
in vec3  vPos;    ///< Position relative to the camera, along the world's axes.
in vec3  vLocal;  ///< Position in the model's own frame.
in float vPart;   ///< 0 the sky, 1 the first model, 2 the second.
in vec3  vEye;    ///< The camera's place in the world.
in float vMove;   ///< 0 for what stands, else 1 + the lane it travels on.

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

/**  How loud a band of the spectrum is, eased.
 *
 * @param i  Which band. (in)
 *
 * @return
 *   0..1.
 **/
float loud( int i )
{
    return clamp( 1.6 * ( 0.8 * audioSpectrumSlow[i] + 0.2 * audioSpectrum[i] ), 0.0, 1.0 );
}

/**  Grains of light hanging in the room the camera passes through: they sit on shells round its line of travel, so
 * near ones go by fast and far ones slowly.
 *
 * @param d     View direction (unit), the line of travel along z. (in)
 * @param gone  How far the camera has come. (in)
 * @param dist  How far one can see here. (in)
 * @param px    Width of a pixel in radians. (in)
 *
 * @return
 *   Their light (r) and a number 0..1 of the brightest one's own (g).
 **/
vec2 motes( vec3 d, float gone, float dist, float px )
{
    float s = max( length( d.xy ), 1e-3 ), a = atan( d.y, d.x ), sum = 0.0, key = 0.0, best = 0.0;
    float R = 5.0;
    for ( int i = 0; i < 8; ++i )
    {
        float t = R / s, n = 13.0 + 2.0 * float( i ), size = 6.2831853 * R / n; // cells round the shell, their edge
        if ( t < dist * 1.2 )
        {
            vec2  q = vec2( ( a / 6.2831853 + 0.5 ) * n, ( d.z * t + gone ) / size ), id = floor( q );
            vec3  c = vec3( id, float( i ) * 7.0 );
            float h1 = hash13( c + 1.3 ), h2 = hash13( c + 9.1 ), h3 = hash13( c + 17.7 );
            float w = ( ( id.x + 0.5 + 0.6 * ( h1 - 0.5 ) ) / n - 0.5 ) * 6.2831853;
            vec3  p = vec3( cos( w ) * R, sin( w ) * R, ( id.y + 0.5 + 0.6 * ( h2 - 0.5 ) ) * size - gone );
            float far = length( p ), wide = 0.012 + 0.050 * h3 * h3 * h3; // its radius, units
            float r = max( wide / far, 1.1 * px ), off = length( d - p / far );
            float cell = 0.20 * size * s / far; // stays inside its own cell
            float g = exp( -off * off / ( r * r ) ) * ( 1.0 - smoothstep( 0.5 * cell, cell, off ) );
            g *= min( 1.0, pow( wide / ( far * r ), 1.4 ) * 2.2 ) * step( far, dist ) * smoothstep( 1.0, 4.0, far )
                 * step( 0.55, h1 );
            sum += g;
            if ( g > best )
            {
                best = g;
                key = h2;
            }
        }
        R *= 1.62;
    }
    return vec2( sum, key );
}

/**  How bright the strips on a pair of uprights are.
 *
 * @param i  Which pair, counted along the hold. (in)
 *
 * @return
 *   The factor.
 **/
float strip( float i )
{
    return 0.48 + 0.68 * loud( 1 + int( mod( 5.0 * i, 22.0 ) ) ) + 0.52 * audioKick + 0.25 * audioSwell;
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
        vec3  P = vEye + vPos, cold = hsv2rgb( vec3( tintP / 6.2831853, 0.30, 1.0 ) );
        float ice = onSheet( vec4( 2304.0, 2944.0, 768.0, 128.0 ) ),
              run = onSheet( vec4( 2688.0, 2560.0, 384.0, 384.0 ) ), foot = px * dist,
              swell = 0.68 + 0.40 * audioSwell + 0.34 * audioKick;
        {
            // Rime on whatever looks up, and thinner everywhere.
            float rime = smoothstep( 0.42, 0.70,
                                     0.62 * valueNoise3( vLocal * 0.9 )
                                         + 0.38 * valueNoise3( vLocal * 3.7 ) * ( 1.0 - smoothstep( 0.08, 0.25, foot ) )
                                         + 0.24 * max( k.n.y, 0.0 ) );
            rime = max( 0.62 * rime * ( vMove > 0.5 ? 0.45 : 1.0 ), ice );
            k.base = mix( k.base, vec3( 0.62, 0.72, 0.80 ), 0.75 * rime );
            k.rough = mix( k.rough, 0.55, rime );
            k.metal *= 1.0 - rime;
        }
        col = k.base * cold * 0.190 * ( 0.25 + 1.3 * k.shade ) * swell;
        float i0 = floor( ( P.z + 100.0 ) / 14.0 );
        for ( int j = 0; j < 2; ++j )
            for ( int s = -1; s < 2; s += 2 )
            {
                float i = i0 + float( j ), z = 14.0 * i - 100.0;
                vec3  l = vec3( 8.8 * float( s ), clamp( P.y, -16.5, 16.5 ), z ) - P;
                float r = length( l );
                col += lit( k, v, l / max( r, 0.05 ),
                            cold * 10.5 * strip( i ) * smoothstep( 14.0, 5.0, abs( l.z ) )
                                / ( 2.4 + 0.7 * r + 0.10 * r * r ) );
            }
        vec3  l = vec3( -6.8, 4.5, -29.4 ) - P; // the lamps of those who count
        float r2 = dot( l, l );
        col += lit( k, v, l / sqrt( r2 ), vec3( 1.0, 0.82, 0.58 ) * 9.0 / ( r2 + 1.6 ) );
        col += ice * cold * 0.10 * pow( 1.0 - max( dot( k.n, v ), 0.0 ), 2.0 ) * swell;
        float line = run * step( abs( abs( P.x ) - 9.0 ), 0.3 ) * ( 1.0 - step( 0.5, vMove ) );
        col += k.lamps
               * mix( 0.9 + 0.5 * audioKick * step( 0.5, vMove ), 0.85 * strip( floor( ( P.z + 100.0 ) / 14.0 + 0.5 ) ),
                      line );
        col = mix( col, cold * 0.075 * swell, 1.0 - exp( -dist / 88.0 ) );
    }
    {
        vec3 cold = hsv2rgb( vec3( tintP / 6.2831853, 0.30, 1.0 ) );
        vec2 m = motes( dir, vEye.z - 0.35 * time, min( dist, 46.0 ), px );
        col += mix( cold, vec3( 1.0 ), 0.5 ) * m.r * 0.55 * ( 0.5 + 0.5 * sin( 1.1 * time + 40.0 * m.g ) )
               * ( 0.6 + 0.5 * audioSwell );
        // Cold air before the strips.
        for ( int j = 0; j < 5; ++j )
            for ( int s = -1; s < 2; s += 2 )
            {
                float i = floor( ( vEye.z + 100.0 ) / 14.0 ) + float( j ), z = 14.0 * i - 100.0;
                vec2  o = vec2( 8.8 * float( s ), z ) - vEye.xz, f = dir.xz;
                float t = dot( o, f ) / max( dot( f, f ), 1e-3 ), off = length( o - f * t );
                col += cold * strip( i ) * 0.035 * exp( -off / 1.1 ) * smoothstep( -1.0, 2.0, dist - t )
                       * smoothstep( 0.0, 9.0, t ) * exp( -t / 55.0 ) * smoothstep( 56.0, 42.0, z - vEye.z )
                       * smoothstep( -13.8, -5.0, z - vEye.z ) * smoothstep( 19.0, 15.0, abs( vEye.y + dir.y * t ) );
            }
    }

    col -= 0.62 * max( col - 0.68, 0.0 ) * step( vPart, 0.5 );
    fragColor = vec4( max( col, 0.0 ), 1.0 );
}
