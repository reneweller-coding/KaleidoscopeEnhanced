#version 330 core
/*****************************************************************************\
 *                              UnderTheIce.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  UNDER THE ICE: a town hangs head down from the ice of a moon, over a sea a hundred kilometres deep.
 *
 *  Eight drums like great bells, windows all round, domes at their feet; between them tubes; the stays go up into the
 * ice, which lets a little of the day through and creaks.  Boats go round, with lamps, for it is dark.  Far below there
 * is a glow where the moon is warm.
 *
 *    sceneTime     -> the boats, what drifts in the water, our way
 *    audioSpectrum -> the boats' lamps, each its own band; the glow of the small life in the water
 *    audioSwell    -> the light in the ice, the warm glow below
 *    audioKick     -> the windows (light only)
 *
 *  Per entry: viewP 0 the whole town, 1 up from the deep, 2 by the berths; tintP the hue of the water.  Models:
 *  Tools/shipyard/reaches.py, ice_town, divers (a kit).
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

/**  How near a ray comes to a line between two points.
 *
 * @param d  The ray's direction (unit); it starts at the origin. (in)
 * @param a  One end. (in)
 * @param b  The other. (in)
 * @param t  How far along the ray that is. (out)
 * @param m  How far along the line, 0 at a, 1 at b. (out)
 *
 * @return
 *   The distance.
 **/
float nearest( vec3 d, vec3 a, vec3 b, out float t, out float m )
{
    vec3  u = b - a;
    float uu = dot( u, u ), ud = dot( u, d ), ad = dot( a, d ), au = dot( a, u );
    m = clamp( ( ud * ad - au ) / max( uu - ud * ud, 1e-3 ), 0.0, 1.0 );
    t = max( ad + m * ud, 0.0 );
    return length( a + u * m - d * t );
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

const int Boats = 24; ///< How many boats are out.

/**  Where one of the boats is.
 *
 * @param i  Which one. (in)
 * @param d  Where it heads (unit). (out)
 *
 * @return
 *   Its place, tens of metres; the ice is at 0.
 *
 * All go round the town, each on its own circle, always at one pace.
 **/
vec3 boat( int i, out vec3 d )
{
    float n = float( i ), a = fract( n * 0.6180 + 0.21 ), b = fract( n * 0.7549 + 0.43 ),
          c = fract( n * 0.5698 + 0.77 );
    float way = c > 0.42 ? 1.0 : -1.0, r = 31.0 + 26.0 * b,
          u = 6.2831853 * a + way * ( 1.15 + 0.5 * c ) / r * sceneTime;
    d = way * vec3( cos( u ), 0.0, -sin( u ) );
    return vec3( r * sin( u ), -7.0 - 44.0 * fract( n * 0.4142 + 0.1 ), r * cos( u ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float dist = length( vPos );
    vec3  dir = vPos / max( dist, 1e-4 ), v = -dir;
    float px = clamp( length( fwidth( dir ) ), 1e-4, 0.01 );
    vec3  hue = mix( hsv2rgb( vec3( tintP / 6.2831853, 0.72, 1.0 ) ), vec3( 0.20, 0.55, 0.66 ), 0.45 ), col,
          eye = vWorld - vPos, P = vWorld;
    float end = vPart < 0.5 ? 1e6 : dist;
    // What the water itself sends: day from above, warmth from the deep.
    vec3 water = hue * mix( 0.085, 0.36 + 0.14 * audioSwell, smoothstep( -0.6, 0.8, dir.y ) );
    water += vec3( 1.0, 0.36, 0.12 ) * ( 0.05 + 0.10 * audioSwell ) * pow( max( -dir.y, 0.0 ), 2.0 );
    float reach = 92.0;
    if ( vPart < 0.5 )
    {
        col = water;
        if ( dir.y > 0.015 )
        {
            // The ice from below: hanging keels, cracks that let the day in.
            end = ( 0.9 - eye.y ) / dir.y;
            P = eye + dir * end;
            float f = px * end / dir.y, f1 = fbm( vec3( P.xz * 0.030, 2.0 ), f * 0.030 ),
                  f2 = fbm( vec3( P.xz * 0.13, 5.0 ), f * 0.13 ), f3 = fbm( vec3( P.xz * 0.6, 8.0 ), f * 0.6 );
            float crack = exp( -abs( f1 + 0.12 * ( f2 - 0.5 ) - 0.5 ) * 70.0 / ( 1.0 + 6.0 * f * 0.030 ) )
                          + 0.45 * exp( -abs( f2 - 0.5 + 0.1 * ( f3 - 0.5 ) ) * 42.0 / ( 1.0 + 9.0 * f * 0.13 ) );
            vec3  ice = hue * ( 0.10 + 0.55 * f2 * f2 + 0.25 * f3 * f2 )
                        + mix( hue, vec3( 0.75, 0.95, 1.0 ), 0.6 ) * crack * ( 0.42 + 0.35 * audioSwell );
            float r = length( P.xz );
            ice += vec3( 1.0, 0.76, 0.46 ) * 0.34 * exp( -r * r / 1500.0 ) * ( 0.5 + f2 );
            col = mix( water, ice, exp( -end / ( 1.35 * reach ) ) );
        }
        else if ( dir.y < -0.02 )
        {
            // The bottom one cannot see, only where it is warm.
            float e = ( -210.0 - eye.y ) / dir.y;
            vec3  p = eye + dir * e;
            float f = px * e / -dir.y, h = fbm( vec3( p.xz * 0.016, 3.0 ), f * 0.016 ),
                  g = fbm( vec3( p.xz * 0.05 + 0.004 * sceneTime, 6.0 ), f * 0.05 );
            col += vec3( 1.0, 0.34, 0.10 ) * ( 0.5 + 0.7 * audioSwell )
                   * smoothstep( 0.52, 0.74, h + 0.2 * ( g - 0.5 ) ) * exp( -e / 260.0 );
        }
    }
    else
    {
        bool  craft_ = vPart > 1.5;
        Skin  k = craft_ ? skin( texMeshMaterial2, texMeshMaterialLayers2 )
                         : skin( texMeshMaterial, texMeshMaterialLayers );
        float foot = px * dist, moss = craft_ ? 0.0 : smoothstep( 0.50, 0.66, fbm( vWorld * 0.7, foot * 0.7 ) );
        k.base = mix( k.base, vec3( 0.16, 0.24, 0.17 ), 0.55 * moss ); // what grows on a hull in the sea
        k.rough = mix( k.rough, 0.9, moss );
        col = k.base * ( hue * 0.55 + 0.10 ) * ( 0.3 + 1.2 * k.shade );
        col += lit( k, v, vec3( 0.0, 1.0, 0.0 ), hue * ( 1.8 + 0.8 * audioSwell ) );
        col += lit( k, v, normalize( vec3( -0.6, 0.1, -0.8 ) ), mix( hue, vec3( 0.8 ), 0.5 ) * 1.7 );
        col += lit( k, v, vec3( 0.0, -1.0, 0.0 ), vec3( 1.0, 0.42, 0.16 ) * 0.50 * ( 0.6 + audioSwell ) );
        for ( int i = 0; i < Boats; ++i )
        {
            vec3  h, at = boat( i, h ) + h * 2.2, d = at - vWorld;
            float r2 = dot( d, d );
            if ( r2 > 900.0 )
                continue;
            float e = clamp( 1.6 * audioSpectrumSlow[i], 0.0, 1.0 ),
                  cone = smoothstep( 0.70, 0.95, dot( -d, h ) / sqrt( r2 + 0.01 ) );
            col += lit( k, v, d / sqrt( r2 + 0.01 ),
                        vec3( 0.95, 1.0, 0.92 ) * cone * ( 0.8 + 2.2 * e ) * smoothstep( 900.0, 200.0, r2 )
                            / ( 1.0 + r2 / 160.0 ) );
        }
        col += k.lamps * mix( vec3( 1.0 ), vec3( 1.0, 0.72, 0.42 ), 0.6 ) * ( craft_ ? 1.2 : 2.6 + 0.8 * audioKick );
        col = mix( water, col, exp( -dist / reach ) );
    }
    // The boats' beams in the water.
    for ( int i = 0; i < Boats; ++i )
    {
        vec3  h, at = boat( i, h ) + h * 2.0 - eye;
        float s, m, l = nearest( dir, at, at + h * 17.0, s, m ), wide = 0.30 + 3.4 * m + 0.7 * px * s,
                    e = clamp( 1.6 * audioSpectrumSlow[i], 0.0, 1.0 );
        if ( s < end && s > 0.5 )
            col += vec3( 0.80, 1.0, 0.92 ) * ( 0.24 + 0.55 * e ) * exp( -l * l / ( wide * wide ) ) * ( 1.0 - m )
                   * ( 0.25 + 0.75 / ( 1.0 + 6.0 * m ) ) * exp( -s / reach ) * smoothstep( 0.5, 6.0, s );
    }
    // Small life: round specks in eight sheets that lie across our view.
    float ahead = smoothstep( 0.15, 0.40, dir.z );
    for ( int i = 0; i < 8; ++i )
    {
        float f = fract( float( i ) * 0.125 - 0.007 * sceneTime ), z = 3.0 + 46.0 * f, s = z / max( dir.z, 0.05 );
        vec2  p = eye.xy + dir.xy * s + vec2( 0.10 * sceneTime, 0.05 * sceneTime ) + 9.7 * float( i );
        float cell = 2.2 + 3.0 * f;
        vec2  c = floor( p / cell ), g = p / cell - c;
        vec3  h = vec3( hash13( vec3( c, float( i ) ) ), hash13( vec3( c, float( i ) + 20.0 ) ),
                        hash13( vec3( c, float( i ) + 40.0 ) ) );
        float r = length( g - 0.25 - 0.5 * h.xy ) * cell, w = 0.030 + 0.030 * h.z, soft = max( w, 1.3 * px * s ),
              e = bandAt( h.x );
        if ( s < end )
            col += mix( hue, vec3( 0.7, 1.0, 0.8 ), 0.6 ) * ( 0.14 + 1.1 * e * step( 0.6, h.z ) )
                   * smoothstep( soft, 0.2 * soft, r ) * min( w * w / ( soft * soft ), 1.0 )
                   * smoothstep( 0.0, 0.15, f ) * smoothstep( 1.0, 0.8, f ) * ahead;
    }
    fragColor = vec4( max( col, 0.0 ), 1.0 );
}
