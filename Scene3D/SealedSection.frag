#version 330 core
/*****************************************************************************\
 *                             SealedSection.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SEALED SECTION: they have shut the doors, and everybody who was on the dock is still on it.
 *
 *  Crews, families from the berths, people who only wanted to buy something.  They sit round the heaters on what they
 * had with them; blankets hang over ropes; there is a queue at the water, and one wall is covered with notes to those
 * one has lost.  Over the great door the sign has said the same for days.
 *
 *    sceneTime     -> the camera's way (a residual drift), the smoke
 *    sceneProgress -> the camera's way through them
 *    audioSpectrum -> the heaters: each follows one band (light only)
 *    audioSwell    -> the few lamps under the roof (light only)
 *    audioKick     -> the heaters, the red lamps along the walls (light only)
 *
 *  Per entry: viewP 0 through the midst of them towards the door, 1 from a crane high up, 2 round one of the heaters;
 * tintP the hue of the light that is left.  Model: Tools/shipyard/below.py, sealed_dock, metres.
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

const int  Heaters = 10; ///< How many heaters they have.
const vec3 Burning[5] = vec3[5]( vec3( -15.0, 11.0, -34.0 ), vec3( -5.0, 11.0, -22.0 ), vec3( 5.0, 11.0, -10.0 ),
                                 vec3( 15.0, 11.0, 2.0 ), vec3( -15.0, 11.0, 50.0 ) ); ///< The lamps under the roof
                                                                                       ///< that still burn (sealed_dock
                                                                                       ///< in Tools/shipyard/below.py,
                                                                                       ///< mirrored in x).

/**  A heater (HEATERS in Tools/shipyard/below.py; the file is mirrored in x).
 *
 * @param i  Which. (in)
 * @param c  Its light. (out)
 *
 * @return
 *   The middle of its fire.
 **/
vec3 fire( int i, out vec3 c )
{
    vec2  at[Heaters] = vec2[Heaters]( vec2( 5.6, -34.0 ), vec2( -6.4, -27.0 ), vec2( 10.5, -14.0 ), vec2( -5.5, -9.0 ),
                                       vec2( -12.5, 3.0 ), vec2( 5.0, 8.0 ), vec2( -6.0, 21.0 ), vec2( 11.5, 27.0 ),
                                       vec2( 5.0, 40.0 ), vec2( -10.5, 41.0 ) );
    float breath = 1.0 + 0.10 * sin( ( 0.9 + 0.13 * float( i ) ) * time + 2.1 * float( i ) );
    c = vec3( 1.0, 0.46, 0.15 ) * ( 0.50 + 0.70 * loud( 1 + 2 * i ) + 0.40 * audioKick ) * breath;
    return vec3( at[i].x, 0.42, at[i].y );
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
        vec3  P = vLocal, pale = hsv2rgb( vec3( tintP / 6.2831853, 0.35, 1.0 ) ), red = vec3( 1.0, 0.10, 0.05 );
        float core = onSheet( vec4( 2304.0, 2560.0, 384.0, 384.0 ) ),
              run = onSheet( vec4( 2688.0, 2560.0, 384.0, 384.0 ) ),
              swell = 0.68 + 0.40 * audioSwell + 0.34 * audioKick,
              alarm = 0.62 + 0.20 * sin( 0.9 * time ) + 0.55 * audioKick;
        col = k.base * pale * 0.260 * ( 0.25 + 1.3 * k.shade ) * swell;
        col += lit( k, v, normalize( vec3( -0.25, 1.0, 0.30 ) ),
                    pale * 0.60 * swell * smoothstep( 0.1, 0.5, k.shade ) );
        for ( int i = 0; i < 5; ++i ) // the five lamps under the roof that still burn
        {
            vec3  l = Burning[i] - P;
            float r2 = dot( l, l ), down = l.y / sqrt( r2 );
            col += lit( k, v, l / sqrt( r2 ), pale * 170.0 * swell * smoothstep( 0.62, 0.95, down ) / ( r2 + 30.0 ) );
        }
        for ( int i = 0; i < Heaters; ++i )
        {
            vec3  c, l = fire( i, c ) + vec3( 0.0, 0.25, 0.0 ) - P;
            float r2 = dot( l, l );
            if ( r2 < 900.0 )
                col += ( lit( k, v, l / sqrt( r2 ), c * 15.0 / ( r2 + 1.8 ) )
                         + k.base * c * 3.2 / ( r2 + 8.0 ) * ( 0.3 + k.shade ) )
                       * ( 1.0 - smoothstep( 500.0, 900.0, r2 ) );
        }
        {
            // The red lamps along the walls, one to every twelve metres, and those of the great door.
            float z = 12.0 * floor( ( P.z + 58.0 ) / 12.0 + 0.5 ) - 58.0;
            for ( int s = -1; s < 2; s += 2 )
            {
                vec3  l = vec3( 16.6 * float( s ), 4.6, z ) - P;
                float r2 = dot( l, l );
                col += lit( k, v, l / sqrt( r2 ), red * 26.0 * alarm / ( r2 + 5.0 ) );
                l = vec3( 14.9 * float( s ), 8.0, 59.0 ) - P;
                r2 = dot( l, l );
                col += lit( k, v, l / sqrt( r2 ), red * 150.0 * alarm / ( r2 + 40.0 ) );
            }
            vec3  l = vec3( 0.0, 9.4, 58.0 ) - P;
            float r2 = dot( l, l );
            col += lit( k, v, l / sqrt( r2 ), red * 90.0 * ( 0.7 + 0.4 * audioKick ) / ( r2 + 40.0 ) );
        }
        if ( core > 0.5 )
        {
            vec3  c;
            int   mine = 0;
            float best = 1e9;
            for ( int i = 0; i < Heaters; ++i )
            {
                float r = length( fire( i, c ) - P );
                if ( r < best )
                {
                    best = r;
                    mine = i;
                }
            }
            fire( mine, c );
            col = k.lamps * dot( c, vec3( 0.9 ) ) * 1.25;
        }
        else
            col += k.lamps * mix( 0.85 + 0.15 * audioKick, 0.95 * swell, run );
        col = mix( col, ( pale * 0.050 + red * 0.020 * alarm ) * swell, 1.0 - exp( -dist / 85.0 ) );
    }
    {
        // Smoke and breath in the air: a glow round the fires, cones under the lamps that still burn.
        vec3 pale = hsv2rgb( vec3( tintP / 6.2831853, 0.35, 1.0 ) ), sum = vec3( 0.0 );
        for ( int i = 0; i < Heaters; ++i )
        {
            vec3  c, o = fire( i, c ) + vec3( 0.0, 0.3, 0.0 ) - vEye;
            float t = dot( o, dir ), off = length( o - dir * t );
            sum += c * ( 0.10 * exp( -off / 0.8 ) + 0.035 * exp( -off / 3.2 ) ) * smoothstep( -1.5, 1.0, dist - t )
                   * smoothstep( 0.0, 4.0, t ) * exp( -t / 70.0 );
        }
        for ( int i = 0; i < 5; ++i )
        {
            vec3  o = Burning[i] - vEye; // the cone of light under it, seen from the side
            float m, t, off = nearest( dir, o, o - vec3( 0.0, 11.0, 0.0 ), t, m ), wide = 0.9 + 6.0 * m;
            sum += pale * ( 0.7 + 0.5 * audioSwell ) * 0.17 * exp( -off * off / ( 0.45 * wide * wide ) )
                   / ( 0.7 + 0.35 * wide ) * smoothstep( -2.0, 3.0, dist - t ) * smoothstep( 1.0, 9.0, t )
                   * exp( -t / 90.0 );
        }
        float t = min( dist, 14.0 ),
              veil = 0.5
                     + 1.0
                           * smoothstep(
                               0.3, 0.75,
                               fbm( ( vEye + dir * t ) * 0.16 + vec3( 0.03, -0.04, 0.02 ) * time, px * t * 0.16 ) );
        col += sum * veil + pale * 0.010 * veil * ( 1.0 - exp( -dist / 40.0 ) ) * ( 0.7 + 0.5 * audioSwell );
    }

    col -= 0.62 * max( col - 0.68, 0.0 ) * step( vPart, 0.5 );
    fragColor = vec4( max( col, 0.0 ), 1.0 );
}
