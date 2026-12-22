#version 330 core
/*****************************************************************************\
 *                              DocksideBar.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  DOCKSIDE BAR: one long counter between two docks, a shift that is over, a shift that has not begun.
 *
 *  Bottles with light behind them, stools, five boxes with a lamp each, signs that hum.  People who have been under way
 * for months sit beside people who will be.  Two fans turn in the smoke.  At the far end the door stands open on the
 * cold light of the dock, and beside it hangs the board that says who leaves.
 *
 *    sceneTime     -> the camera's way, the fans, the smoke
 *    sceneProgress -> the camera's way
 *    audioSpectrum -> the bottles, from the low bands to the high ones along the counter; every sign one band (light
 * only) audioSwell    -> the lamps (light only) audioKick     -> the signs, the strip under the counter (light only)
 *    audioChromaHue-> the strip's colour, through hueP
 *
 *  Per entry: viewP 0 along the counter towards the door, 1 from behind the counter, 2 from the boxes to the bottles;
 * hueP the strip's colour.  Model: Tools/shipyard/below.py, bar_room, metres.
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
in vec3  vEye;    ///< The camera's place in the world.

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

const int Lights = 10; ///< The lamps over the five boxes, then the five signs.

/**  A lamp or a sign (NEON in Tools/shipyard/below.py; the file is mirrored in x).
 *
 * @param i     Which. (in)
 * @param c     Its light. (out)
 * @param wide  How large it is, metres. (out)
 *
 * @return
 *   Its place.
 **/
vec3 light( int i, out vec3 c, out float wide )
{
    if ( i < 5 )
    {
        c = vec3( 1.0, 0.66, 0.34 ) * 0.62 * ( 0.72 + 0.40 * audioSwell + 0.20 * audioKick );
        wide = 0.12;
        return vec3( -2.72, 1.84, -8.0 + 4.0 * float( i ) );
    }
    vec3 at[5] = vec3[5]( vec3( 3.22, 2.70, 0.0 ), vec3( -3.22, 2.45, -5.6 ), vec3( -3.22, 2.45, 0.4 ),
                          vec3( -3.22, 2.45, 5.6 ), vec3( 0.0, 2.62, -10.7 ) );
    vec3 ink[5] = vec3[5]( vec3( 1.0, 0.36, 0.24 ), vec3( 1.0, 0.82, 0.24 ), vec3( 1.0, 0.31, 0.48 ),
                           vec3( 0.78, 1.0, 0.35 ), vec3( 1.0, 0.60, 0.82 ) );
    c = ink[i - 5] * ( 0.42 + 0.80 * loud( 2 + 4 * ( i - 5 ) ) + 0.40 * audioKick );
    wide = i == 5 ? 1.3 : 0.8;
    return at[i - 5];
}

/**  The strip of light under the counter's edge.
 *
 * @return
 *   Its light.
 **/
vec3 edge()
{
    return hsv2rgb( vec3( hueP / 6.2831853, 0.72, 1.0 ) ) * ( 0.55 + 0.40 * audioSwell + 0.50 * audioKick );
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
        vec3  P = vLocal, amber = vec3( 1.0, 0.62, 0.30 ), dock = vec3( 0.62, 0.80, 1.0 );
        float bottle = onSheet( vec4( 2304.0, 2560.0, 384.0, 384.0 ) ),
              run = onSheet( vec4( 2688.0, 2560.0, 384.0, 384.0 ) ),
              tile = onSheet( vec4( 1536.0, 1536.0, 1536.0, 512.0 ) ), out_ = smoothstep( 10.6, 11.6, P.z );
        float swell = 0.75 + 0.40 * audioSwell;
        col = k.base * vec3( 0.215, 0.155, 0.140 ) * ( 0.2 + 1.4 * k.shade ) * swell;
        for ( int i = 0; i < Lights; ++i )
        {
            vec3  c;
            float wide, r2;
            vec3  l = light( i, c, wide ) - P;
            r2 = dot( l, l );
            float hood = i < 5 ? smoothstep( -0.10, 0.45, l.y / sqrt( r2 ) ) : 1.0; // the boxes' lamps have a shade
            col += lit( k, v, l / sqrt( r2 ), c * ( i < 5 ? 7.0 : 4.2 ) * hood / ( r2 + 0.45 + wide * wide ) )
                   * ( 1.0 - out_ );
            if ( tile > 0.5 ) // it stands in the wet floor
            {
                vec3  r = reflect( dir, normalize( vec3( 0.03 * sin( 9.0 * P.x + 5.0 * P.z ), 1.0,
                                                         0.03 * sin( 8.0 * P.z - 6.0 * P.x ) ) ) );
                float t = max( dot( l, r ), 0.0 ), off = length( l - r * t );
                col += c * 0.22 * exp( -off * off / ( 0.10 + 0.6 * wide * wide ) )
                       * ( 0.25 + 0.75 * pow( 1.0 - max( v.y, 0.0 ), 2.0 ) ) * ( 1.0 - out_ );
            }
        }
        {
            vec3  l = vec3( 1.06, 1.03, clamp( P.z, -6.5, 6.5 ) ) - P; // the strip
            float r2 = dot( l, l );
            col += lit( k, v, l / sqrt( r2 ), edge() * 1.20 / ( sqrt( r2 ) * 0.8 + r2 + 0.05 ) )
                   * smoothstep( 0.12, -0.02, P.x - 1.12 );
            l = vec3( 3.30, 1.75, clamp( P.z, -6.0, 6.0 ) ) - P; // the shelves
            r2 = dot( l, l );
            col += lit( k, v, l / sqrt( r2 ), amber * 3.4 * swell / ( 0.6 * sqrt( r2 ) + r2 + 0.14 ) );
            l = vec3( 0.0, 1.6, 11.8 ) - P; // the door
            r2 = dot( l, l );
            col += lit( k, v, l / sqrt( r2 ),
                        dock * 9.0 / ( r2 + 3.0 ) * ( P.z < 11.0 ? smoothstep( 0.05, 0.45, l.z / sqrt( r2 ) ) : 0.0 ) );
            col += out_
                   * ( lit( k, v, normalize( vec3( 0.3, 1.0, -0.25 ) ), dock * 1.5 )
                       + k.base * dock * 0.42 * ( 0.3 + k.shade ) );
        }
        if ( bottle > 0.5 )
        {
            float id = floor( P.z / 0.105 + 7.0 * floor( P.y / 0.44 ) ),
                  h = hash13( vec3( id, floor( P.y / 0.44 ), 2.0 ) );
            int   band = int( clamp( ( 6.2 - P.z ) / 12.4 * 24.0, 0.0, 23.0 ) );
            // Brown and green for the most part, a clear one here, a red or a blue one there; the light comes up
            // through them.
            vec3  glass = h < 0.42 ? vec3( 0.95, 0.44, 0.10 ) : h < 0.62 ? vec3( 0.20, 0.48, 0.16 )
                                                            : h < 0.80   ? vec3( 0.88, 0.80, 0.62 )
                                                            : h < 0.90   ? vec3( 0.75, 0.10, 0.08 )
                                                                         : vec3( 0.16, 0.42, 0.72 );
            float face = max( dot( k.n, v ), 0.0 ), up_ = clamp( ( mod( P.y - 1.32, 0.44 ) ) / 0.30, 0.0, 1.0 ),
                  full = hash13( vec3( id, 4.0, 1.0 ) );
            float light_ = mix( 1.25, 0.30, up_ ) * mix( 1.0, 0.45, smoothstep( full - 0.05, full + 0.05, up_ ) );
            if ( P.x < 2.5 )
            {
                light_ = 0.55;
                glass = mix( glass, vec3( 0.9, 0.8, 0.6 ), 0.6 );
            }
            col = glass * light_ * ( 0.16 + 0.34 * face * face + 0.85 * loud( band ) * ( 0.25 + 0.75 * face * face ) )
                  * swell;
            col += vec3( 1.0, 0.86, 0.68 ) * 0.40
                       * pow( max( dot( reflect( dir, k.n ), normalize( vec3( -0.7, 0.35, 0.3 ) ) ), 0.0 ), 24.0 )
                   + glass * 0.10 * pow( 1.0 - face, 3.0 );
        }
        else
        {
            // Signs by their own band, the strip in its colour, the rest as it is.
            float own = 0.9;
            for ( int i = 5; i < Lights; ++i )
            {
                vec3  c;
                float wide;
                if ( length( light( i, c, wide ) - P ) < 1.6 )
                    own = 0.30 + 1.1 * dot( c, vec3( 0.40 ) );
            }
            float strip = run * step( abs( P.y - 1.055 ), 0.03 ) * step( abs( P.x - 1.10 ), 0.05 );
            col += mix( k.lamps * mix( own, 0.70 * swell, run ), edge() * 1.1, strip );
        }
    }
    {
        // Smoke: slow veils of it, lit by whatever they hang near.
        vec3  sum = vec3( 0.0 ), q = vEye + dir * min( dist, 3.5 );
        float veil = 0.45
                     + 1.1
                           * smoothstep(
                               0.30, 0.75,
                               fbm( q * vec3( 0.55, 1.1, 0.55 ) + vec3( 0.05, -0.03, 0.04 ) * time, px * 2.0 ) );
        for ( int i = 0; i < Lights; ++i )
        {
            vec3  c;
            float wide;
            vec3  o = light( i, c, wide ) - vEye;
            float t = dot( o, dir ), off = length( o - dir * t );
            sum += c * ( 0.095 * exp( -off / ( 0.22 + 0.4 * wide ) ) + 0.040 * exp( -off / ( 0.9 + wide ) ) )
                   * smoothstep( -0.5, 1.0, dist - t ) * smoothstep( 0.0, 1.5, t );
        }
        vec3  o = vec3( 0.0, 1.5, 11.2 ) - vEye;
        float t = dot( o, dir ), off = length( o - dir * t );
        sum += vec3( 0.62, 0.80, 1.0 ) * 0.13 * exp( -off / 1.3 ) * smoothstep( -3.0, 1.0, dist - t )
               * smoothstep( 0.0, 4.0, t );
        col += sum * veil;
    }

    col -= 0.62 * max( col - 0.68, 0.0 ) * step( vPart, 0.5 );
    fragColor = vec4( max( col, 0.0 ), 1.0 );
}
