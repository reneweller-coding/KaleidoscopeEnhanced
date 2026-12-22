#version 330 core
/*****************************************************************************\
 *                               UnderDeck.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  UNDER DECK: the way behind the station's walls, where the pipes run and nobody asks questions.
 *
 *  A grating over black water, mains as thick as a man, valves, cables, steam where a flange gives.  A lamp every eight
 * metres, not all of them good.  A well with a ladder goes up into cold light; and in a recess, behind a curtain, with
 * a string of small lamps and all its tins in a row, somebody lives.
 *
 *  The way is one model of ninety-six metres, laid end to end and bent along a curve, without an end.
 *
 *    sceneTime     -> the camera's way (a steady walk), the steam
 *    sceneProgress -> a little of it
 *    audioSpectrum -> dials and boxes, bay by bay one band (light only)
 *    audioSwell    -> the lamps (light only)
 *    audioKick     -> the lamps, the strips over the bulkheads (light only)
 *
 *  Per entry: viewP 0 at eye height, 1 low over the grating, 2 slowly past the one who lives there; tintP the hue of
 * the lamps. Model: Tools/shipyard/below.py, crawlway, metres, four instances.
 *
 *  @author René Weller
 */

out vec4 fragColor; ///< The pixel's colour (output).

uniform float          time;                  ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float          sceneTime;             ///< Seconds since this activation (starts at 0).
uniform float          sceneProgress;         ///< Progress through this scene's solo time, 0..1.
uniform float          audioKick;             ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float          audioSwell;            ///< Slow loudness envelope, 0..1 (seconds).
uniform float          audioSpectrum[32];     ///< Spectrum bands, 0..1.
uniform float          audioSpectrumSlow[32]; ///< The spectrum over half a second.
uniform sampler2DArray texMeshMaterial;       ///< The model's material (base colour, roughness and own light, normals).
uniform int            texMeshMaterialLayers; ///< Number of layers in texMeshMaterial.

uniform float tintP; ///< Hue of the nebula or the light, radians.
uniform float viewP; ///< Which of the scene's camera places (see the file description of the .frag).

in vec2  vUV;     ///< Material texture coordinate.
in vec3  vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
in vec3  vPos;    ///< Position relative to the camera, along the world's axes.
in vec3  vLocal;  ///< Position in the model's own frame.
in float vPart;   ///< 0 the sky, 1 the first model, 2 the second.
in vec3  vEye;    ///< The camera's place in the world.
in float vAlong;  ///< Where along the way this piece of it begins, metres.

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

/**  The way's course.
 *
 * @param s  Metres along it. (in)
 *
 * @return
 *   The place of its floor there: it follows the bend of the station's wall and goes round what stands in its way.
 **/
vec3 course( float s )
{
    return vec3( 5.6 * sin( 0.050 * s ) + 2.0 * sin( 0.083 * s + 1.0 ), 0.9 * sin( 0.031 * s + 2.0 ), s );
}

/**  Which way is which at a place of the way.
 *
 * @param s      Metres along it. (in)
 * @param ahead  Along it (unit). (out)
 * @param side   Across it (unit). (out)
 * @param up     Up (unit). (out)
 **/
void lie( float s, out vec3 ahead, out vec3 side, out vec3 up )
{
    ahead = normalize( course( s + 0.5 ) - course( s - 0.5 ) );
    side = normalize( cross( vec3( 0.0, 1.0, 0.0 ), ahead ) );
    up = cross( ahead, side );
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

/**  How well a lamp burns; one in five is nearly gone, and all of them breathe a little.
 *
 * @param s  Its place along the way, metres. (in)
 *
 * @return
 *   The factor.
 **/
float burns( float s )
{
    float h = hash13( vec3( floor( s / 8.0 + 0.01 ), 3.0, 1.0 ) );
    return ( h < 0.20 ? 0.22 : 0.72 + 0.35 * h ) * ( 1.0 + 0.10 * sin( 0.7 * time + 40.0 * h ) )
           * ( 0.66 + 0.34 * audioSwell + 0.42 * audioKick );
}

/**  The steam that blows out of the flanges.
 *
 * @param d     View direction (unit). (in)
 * @param dist  How far the ray goes. (in)
 * @param px    Width of a pixel in radians. (in)
 * @param s     How far along the way the camera is. (in)
 *
 * @return
 *   How thick it is.
 **/
float steam( vec3 d, float dist, float px, float s )
{
    float leak[4] = float[4]( -37.8, -14.0, 7.4, 34.8 ), sum = 0.0, base = 96.0 * floor( ( s + 38.0 ) / 96.0 );
    for ( int i = 0; i < 6; ++i )
    {
        float at = base + leak[i % 4] + 96.0 * float( i / 4 );
        if ( at < s - 3.0 || at > s + 42.0 )
            continue;
        vec3 ahead, side, up;
        lie( at, ahead, side, up );
        vec3  o = course( at ) + side * 1.75 + up * 1.05 - vEye, j = normalize( -side + 0.55 * up + 0.10 * ahead );
        float blow = ( 0.55 + 0.45 * sin( 0.31 * time + 2.4 * at ) ) * smoothstep( 41.0, 32.0, at - s );
        for ( int k = 0; k < 6; ++k )
        {
            float f = ( float( k ) + 0.5 ) / 6.0;
            vec3  c = o + j * 2.3 * f + up * 0.75 * f * f;
            float t = max( dot( c, d ), 0.0 ), r = 0.10 + 0.62 * f, off = length( c - d * t );
            if ( off < 2.0 * r )
            {
                float n = fbm( ( vEye + d * t ) * 2.1 - j * 2.2 * time, px * t * 2.1 );
                sum += exp( -off * off / ( 0.5 * r * r ) ) * smoothstep( 0.30, 0.72, n ) * ( 1.0 - 0.75 * f ) * blow
                       * smoothstep( -0.25, 0.35, dist - t ) * smoothstep( 0.4, 1.8, t );
            }
        }
    }
    return sum;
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
        vec3 P = vLocal, sodium = mix( vec3( 1.0, 0.66, 0.34 ), hsv2rgb( vec3( tintP / 6.2831853, 0.45, 1.0 ) ), 0.45 ),
             ahead, side, up;
        float s = vAlong + P.z, run = onSheet( vec4( 2688.0, 2560.0, 384.0, 384.0 ) );
        lie( s, ahead, side, up );
        col = k.base * ( sodium * 0.32 + vec3( 0.060, 0.080, 0.100 ) ) * ( 0.25 + 1.3 * k.shade )
              * ( 0.75 + 0.35 * audioSwell );
        for ( int i = -1; i < 2; ++i ) // the lamps of the way: the nearest three
        {
            float z = 8.0 * ( floor( ( s - 2.0 ) / 8.0 + 0.5 ) + float( i ) ) + 2.0;
            vec3  q = vec3( 0.25, 3.02, z - s ) - vec3( P.xy, 0.0 );
            q.z -= clamp( q.z, -0.55, 0.55 );
            float r2 = dot( q, q ), well = 1.0 - smoothstep( 3.5, 1.5, abs( mod( z + 48.0, 96.0 ) - 66.0 ) );
            vec3  l = ( side * q.x + up * q.y + ahead * q.z ) / sqrt( r2 );
            col += lit( k, v, l,
                        sodium * 13.0 * burns( z ) * well * smoothstep( 12.0, 7.0, abs( z - s ) ) / ( r2 + 1.0 ) );
        }
        float z = mod( s + 48.0, 96.0 ) - 48.0;
        {
            vec3  q = vec3( -3.0, 1.95, clamp( P.z, -21.0, -15.0 ) ) - P; // the string of small lamps in the recess
            float r2 = dot( q, q );
            col += lit( k, v, ( side * q.x + up * q.y + ahead * q.z ) / sqrt( r2 ),
                        vec3( 1.0, 0.58, 0.24 ) * 2.6 * ( 0.8 + 0.3 * audioSwell + 0.25 * audioKick ) / ( r2 + 0.35 )
                            * smoothstep( 9.0, 5.0, abs( z + 18.0 ) ) );
            float in_ = smoothstep( 2.6, 1.2, abs( z - 18.0 ) ) * smoothstep( 1.75, 1.05, abs( P.x ) ); // cold light
                                                                                                        // down the well
            col += lit( k, v, normalize( up + 0.05 * side ), vec3( 0.55, 0.80, 1.0 ) * 2.6 * in_ )
                   + k.base * vec3( 0.55, 0.80, 1.0 ) * 0.5 * in_ * smoothstep( 2.6, 5.0, P.y );
            col += k.base * vec3( 0.55, 0.80, 1.0 ) * 1.10 * exp( -length( vec2( 0.6 * P.x, z - 18.0 ) ) / 2.6 )
                   * ( 0.3 + k.shade );
            float lock = min( abs( z ), 48.0 - abs( z ) ); // the red strips over the bulkheads
            col += k.base * vec3( 1.0, 0.14, 0.06 ) * 1.5 * exp( -length( vec2( lock, P.y - 2.3 ) ) / 0.9 )
                   * ( 0.7 + 0.5 * audioKick );
        }
        int   band = 1 + int( hash13( vec3( floor( s / 1.3 ), 5.0, 2.0 ) ) * 21.0 );
        float lampion = run * step( 2.8, P.y ) * step( abs( P.x - 0.25 ), 0.2 );
        col += k.lamps
               * mix( ( 0.55 + 1.5 * loud( band ) ) * ( 1.0 - 0.3 * run ),
                      1.35 * burns( 8.0 * floor( ( s - 2.0 ) / 8.0 + 0.5 ) + 2.0 ), lampion );
        col = mix( col, sodium * 0.030 * ( 0.8 + 0.5 * audioSwell ), 1.0 - exp( -dist / 46.0 ) );
    }
    {
        float s = sceneTime, p = sceneProgress - 0.5,
              here = viewP > 1.5   ? 167.0 + 8.0 * p + 0.045 * s
                     : viewP > 0.5 ? 70.0 + 10.0 * p + 1.0 * s
                                   : 104.0 + 10.0 * p + 1.15 * s;
        vec3  sodium = mix( vec3( 1.0, 0.66, 0.34 ), hsv2rgb( vec3( tintP / 6.2831853, 0.45, 1.0 ) ), 0.45 );
        float thick = 1.0 - exp( -0.62 * steam( dir, dist, px, here ) );
        col = mix( col, sodium * 0.40 * ( 0.55 + 0.35 * audioSwell + 0.30 * audioKick ) + vec3( 0.02, 0.03, 0.035 ),
                   thick );
        for ( int i = 0; i < 4; ++i ) // the air round the lamps, and in the well
        {
            float z = 8.0 * ( floor( ( here - 2.0 ) / 8.0 + 0.5 ) + float( i ) ) + 2.0,
                  well = 1.0 - smoothstep( 3.5, 1.5, abs( mod( z + 48.0, 96.0 ) - 66.0 ) );
            vec3  ahead, side, up;
            lie( z, ahead, side, up );
            vec3  o = course( z ) + side * 0.25 + up * 2.95 - vEye;
            float t = dot( o, dir ), off = length( o - dir * t );
            col += sodium * burns( z ) * well * ( 0.10 * exp( -off / 0.5 ) + 0.030 * exp( -off / 1.6 ) )
                   * smoothstep( -0.8, 1.2, dist - t ) * smoothstep( 0.0, 2.5, t ) * smoothstep( 27.0, 18.0, z - here )
                   * smoothstep( -3.9, -1.0, z - here );
            float at = 96.0 * floor( ( here + 34.0 ) / 96.0 ) + 18.0 + 96.0 * float( i / 2 );
            if ( i % 2 == 0 )
            {
                lie( at, ahead, side, up );
                float m, off2 = nearest( dir, course( at ) - vEye, course( at ) + up * 9.0 - vEye, t, m );
                col += vec3( 0.55, 0.80, 1.0 ) * 0.13 * exp( -off2 * off2 / 0.8 ) * smoothstep( -0.8, 1.2, dist - t )
                       * smoothstep( 0.6, 4.0, t ) * exp( -t / 40.0 );
            }
        }
    }

    col -= 0.62 * max( col - 0.68, 0.0 ) * step( vPart, 0.5 );
    fragColor = vec4( max( col, 0.0 ), 1.0 );
}
