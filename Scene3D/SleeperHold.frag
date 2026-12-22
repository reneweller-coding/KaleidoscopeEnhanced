#version 330 core
/*****************************************************************************\
 *                              SleeperHold.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SLEEPER HOLD: six hundred people asleep in the cold, for the whole of the way.
 *
 *  Cans of glass in four storeys on both sides of an aisle, in every one somebody behind rime.  A light at the foot of
 * each says that all is well.  Mist lies on the floor.  One has the watch, with a trolley and a lamp, and will be old
 * when they wake.
 *
 *    sceneTime     -> the camera's way (a residual drift), the mist
 *    sceneProgress -> the camera's way along the aisle
 *    audioSpectrum -> the cans: along the aisle from the low bands to the high ones and again, the louder the higher up
 * they light audioSwell    -> the lamps over the aisle, the mist (light only) audioKick     -> the light in the cans
 * (light only)
 *
 *  Per entry: viewP 0 along the aisle, 1 from the third walk down on it, 2 close along the glass; tintP the hue of the
 * cold. Model: Tools/shipyard/below.py, sleeper_hall, metres.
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

/**  How bright a can is: its place along the aisle picks the band, and the louder that is the more storeys light up.
 *
 * @param p  A place at the can. (in)
 *
 * @return
 *   The factor.
 **/
float awake( vec3 p )
{
    float slot = floor( ( p.z + 61.75 ) / 1.5 ), storey = clamp( floor( p.y / 3.0 ), 0.0, 3.0 );
    float e = loud( 1 + int( mod( slot * 0.5, 22.0 ) ) );
    return 0.38 + 0.88 * smoothstep( 0.20 * storey - 0.10, 0.20 * storey + 0.34, e ) + 0.50 * audioKick;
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
        vec3  P = vLocal, ice = hsv2rgb( vec3( tintP / 6.2831853, 0.36, 1.0 ) );
        float pane = onSheet( vec4( 1536.0, 768.0, 768.0, 512.0 ) ),
              run = onSheet( vec4( 2688.0, 2560.0, 384.0, 384.0 ) ),
              tile = onSheet( vec4( 1536.0, 1536.0, 1536.0, 512.0 ) ),
              swell = 0.66 + 0.45 * audioSwell + 0.36 * audioKick;
        col = k.base * ice * 0.120 * ( 0.25 + 1.3 * k.shade ) * swell;
        for ( int s = -1; s < 2; s += 2 ) // the cans on either side light what lies before them
        {
            vec3  l = vec3( 3.55 * float( s ), clamp( P.y, 1.2, 10.5 ), P.z ) - P;
            float r = length( l );
            vec3  a = vec3( 3.55 * float( s ), P.y, P.z );
            float e = 0.25
                      * ( awake( a - vec3( 0.0, 0.0, 3.0 ) ) + awake( a + vec3( 0.0, 0.0, 3.0 ) )
                          + awake( vec3( a.x, 1.0, a.z - 1.0 ) ) + awake( vec3( a.x, 1.0, a.z + 1.0 ) ) );
            col += lit( k, v, normalize( l + vec3( 0.0, 0.05, 0.0 ) ), ice * 1.55 * e / ( 0.40 * r + 1.0 ) )
                   * smoothstep( 0.02, 0.30, r );
        }
        float near = 12.0 * floor( ( P.z + 56.0 ) / 12.0 + 0.5 ) - 56.0;
        vec3  over = vec3( 0.0, 12.0, clamp( P.z, near - 1.7, near + 1.7 ) ) - P;
        float o2 = dot( over, over );
        col += lit( k, v, over / sqrt( o2 ), mix( ice, vec3( 0.55, 0.75, 1.0 ), 0.5 ) * 26.0 * swell / ( o2 + 9.0 ) );
        vec3  watch = vec3( 1.70, 1.25, -11.80 ) - P; // the one who has the watch, and the lamp
        float w2 = dot( watch, watch );
        col += lit( k, v, watch / sqrt( w2 ), vec3( 1.0, 0.86, 0.66 ) * 2.4 / ( w2 + 0.9 ) );
        if ( tile > 0.5 )
        {
            vec3  r = reflect( dir, vec3( 0.0, 1.0, 0.0 ) ); // a wet floor: the walls of cans stand in it
            float t = max( 3.5 - ( r.x > 0.0 ? P.x : -P.x ), 0.0 ) / max( abs( r.x ), 1e-3 );
            vec3  q = P + r * t;
            float in_ = smoothstep( 0.36, 0.20, abs( fract( ( q.z + 61.75 ) / 1.5 ) - 0.5 ) )
                        * smoothstep( 0.3, 0.7, mod( q.y, 3.0 ) ) * smoothstep( 2.5, 2.0, mod( q.y, 3.0 ) )
                        * step( q.y, 12.0 );
            col += ice * 0.26 * awake( q ) * in_ * exp( -t / 26.0 )
                   * ( 0.12 + 0.88 * pow( 1.0 - max( v.y, 0.0 ), 3.0 ) );
        }
        if ( pane > 0.5 )
        {
            float face = max( dot( k.n, v ), 0.0 );
            vec3  seen = mix( k.lamps, dot( k.lamps, vec3( 0.36 ) ) * ice * 1.1, 0.35 );
            col = seen * 1.35 * awake( P ) + ice * 0.10 * pow( 1.0 - face, 3.0 );
            vec3 back = reflect( dir, k.n );
            col += vec3( 0.7, 0.85, 1.0 ) * 0.25 * pow( max( dot( back, normalize( over ) ), 0.0 ), 60.0 ) * swell;
        }
        else
            col += k.lamps * ( run * 0.95 + ( 1.0 - run ) * 0.75 );
        col = mix( col, ice * 0.055 * swell, 1.0 - exp( -dist / 60.0 ) );
    }
    {
        // The mist on the floor: thick below the knee, drifting.
        float t0 = dir.y < 0.0 ? max( ( 1.6 - vEye.y ) / min( dir.y, -1e-3 ), 0.0 ) : 0.0, sum = 0.0;
        for ( int i = 0; i < 6; ++i )
        {
            float t = mix( t0, dist, ( float( i ) + 0.6 ) / 6.0 );
            vec3  q = vEye + dir * t;
            float n = fbm( q * vec3( 0.55, 1.2, 0.55 ) + vec3( 0.10, 0.0, -0.16 ) * time, px * t * 0.55 );
            sum += exp( -max( q.y, 0.0 ) / 0.42 ) * smoothstep( 0.25, 0.75, n ) * max( dist - t0, 0.0 ) / 6.0;
        }
        vec3 ice = hsv2rgb( vec3( tintP / 6.2831853, 0.36, 1.0 ) );
        col = mix( col, ice * 0.30 * ( 0.60 + 0.45 * audioSwell + 0.20 * audioKick ), 1.0 - exp( -0.30 * sum ) );
    }

    col -= 0.62 * max( col - 0.68, 0.0 ) * step( vPart, 0.5 );
    fragColor = vec4( max( col, 0.0 ), 1.0 );
}
