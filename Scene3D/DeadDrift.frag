#version 330 core
/*****************************************************************************\
 *                               DeadDrift.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  DEAD DRIFT: a freighter without power, grown over with its own ice, and one window with a light in it.
 *
 *  Its tanks burst and the water came out and froze as it went: trees of ice stand on the hull, sheets lie on its back,
 *  beards hang under the holds.  Nothing answers.  Three small craft go round it and feel along it with their lamps.
 * Under the bridge there is a light on.
 *
 *    sceneTime     -> the searchers' round, their lamps' way over the hull, the slow roll of the wreck
 *    sceneProgress -> how near the camera goes
 *    audioSwell    -> the starlight in the ice (light only)
 *    audioKick     -> the searchlights (light only)
 *    audioSpectrum -> each searchlight one band; the window breathes with the lows (light only)
 *
 *  Per entry: viewP 0 the whole ship, 1 past the trees of ice, 2 from behind one of the searchers; tintP the hue of the
 * sky; paneXP, paneYP, paneZP where on the ship the lit window is.  Models: Tools/shipyard/dark.py, cold_ship, and a
 * shuttle, as often as the entry's instances.  Any other ship of the yard can drift here as well (the ships' stories,
 * Tools/ship_stories.py): she has no ice, but the rime.
 *
 *  @author René Weller
 */

out vec4 fragColor; ///< The pixel's colour (output).

uniform float          time;                   ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float          sceneTime;              ///< Seconds since this activation (starts at 0).
uniform float          audioKick;              ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float          audioSwell;             ///< Slow loudness envelope, 0..1 (seconds).
uniform float          audioSpectrumSlow[32];  ///< The spectrum over half a second.
uniform int            meshInstances;          ///< Number of instances the scene draws (the entry's instances).
uniform sampler2DArray texMeshMaterial; ///< The model's material (base colour, roughness and own light, normals).
uniform sampler2DArray texMeshMaterial2;       ///< The second model's material.
uniform int            texMeshMaterialLayers;  ///< Number of layers in texMeshMaterial.
uniform int            texMeshMaterialLayers2; ///< Number of layers in texMeshMaterial2.

uniform float tintP;  ///< Hue of the nebula or the light, radians.
uniform float paneXP; ///< Where the lit window is, in the file's own units: athwart.
uniform float paneYP; ///< The same, upwards.
uniform float paneZP; ///< The same, forward.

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

/**  One layer of round stars, one at a jittered place in some of the cells of a raster on the sphere.
 *
 * @param d      View direction (unit). (in)
 * @param k      Cells across a radian. (in)
 * @param share  Share of the cells that hold a star. (in)
 * @param px     Width of a pixel in radians. (in)
 *
 * @return
 *   The light of the layer.
 **/
vec3 starLayer( vec3 d, float k, float share, float px )
{
    vec3  cell = floor( d * k );
    vec3  h = vec3( hash13( cell + 3.1 ), hash13( cell + 11.7 ), hash13( cell + 23.3 ) );
    vec3  c = normalize( cell + 0.5 + ( h - 0.5 ) * 0.5 ) * k;
    vec3  q = abs( c - cell - 0.5 );
    float r = clamp( 1.5 * px * k, 0.05, 0.22 );
    float whole = 1.0 - smoothstep( 0.5 - 1.6 * r, 0.5 - r, max( q.x, max( q.y, q.z ) ) ); // not across a cell's wall
    vec3  e = d * k - c;
    float s = exp( -3.0 * dot( e, e ) / ( r * r ) ) * whole * step( hash13( cell + 41.9 ), share );
    float m = hash13( cell + 57.3 );
    return s * ( 0.12 + 1.5 * m * m * m * m ) * mix( vec3( 1.0, 0.80, 0.62 ), vec3( 0.72, 0.84, 1.0 ), h.x );
}

/**  The starry sky: two layers of stars and the glow of the galaxy's band.
 *
 * @param d   View direction (unit). (in)
 * @param px  Width of a pixel in radians. (in)
 *
 * @return
 *   The light of the sky.
 **/
vec3 stars( vec3 d, float px )
{
    float band = exp( -10.0 * pow( dot( d, normalize( vec3( 0.35, 0.82, -0.28 ) ) ) - 0.10, 2.0 ) );
    float dust = fbm( d * 4.0 + 3.0, px * 4.0 );
    vec3  col = starLayer( d, 46.0, 0.30, px ) + starLayer( d, 110.0, 0.16 + 0.34 * band, px ) * 0.6;
    return col + vec3( 0.050, 0.052, 0.068 ) * band * smoothstep( 0.25, 0.85, dust );
}

/**  A bright nebula: folded clouds in two colours with dark lanes, thinning out to the starry sky.
 *
 * @param d     View direction (unit). (in)
 * @param warm  Colour of the dense parts. (in)
 * @param cold  Colour of the thin parts. (in)
 * @param px    Width of a pixel in radians. (in)
 *
 * @return
 *   The light of the sky in this direction.
 **/
vec3 nebula( vec3 d, vec3 warm, vec3 cold, float px )
{
    vec3  drift = vec3( 0.0035 * time, 0.0, -0.0025 * time );
    vec3  q = d * 1.7 + drift;
    vec3  w = vec3( fbm( q, px * 1.7 ), fbm( q + 5.2, px * 1.7 ), fbm( q + 9.7, px * 1.7 ) ) - 0.5;
    float n = fbm( d * 2.3 + 1.9 * w + drift, px * 3.0 );
    float lane = fbm( d * 3.6 - 1.4 * w + 17.0, px * 5.0 );
    float dens = smoothstep( 0.34, 0.78, n );
    vec3  col = mix( cold, warm, smoothstep( 0.42, 0.74, n ) ) * dens * ( 0.35 + 0.95 * n );
    col *= mix( 0.16, 1.0, smoothstep( 0.34, 0.60, lane ) );
    col += warm * pow( smoothstep( 0.56, 0.86, n ), 2.0 ) * 0.7;
    return col + stars( d, px ) * ( 1.0 - 0.75 * dens );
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

/**  Where the searchers are.
 *
 * @param i  Which. (in)
 *
 * @return
 *   Its place.
 **/
vec3 craft( int i )
{
    float k = float( i ), a = 0.9 + 2.25 * k + ( i == 1 ? -0.018 : 0.021 ) * sceneTime;
    return vec3( ( 104.0 + 10.0 * k ) * sin( a ), 38.0 - 34.0 * k + 5.0 * sin( 0.05 * time + k ),
                 ( 128.0 - 8.0 * k ) * cos( a ) );
}

/**  Where its light points.
 *
 * @param i  Which. (in)
 *
 * @return
 *   A place on the hull, moving slowly along it.
 **/
vec3 aim( int i )
{
    float k = float( i ), t = sceneTime;
    return vec3( 8.0 * sin( 0.13 * t + k ), 6.0 * sin( 0.10 * t + 2.0 * k ), ( i == 1 ? -38.0 : i == 0 ? 44.0
                                                                                                       : 0.0 )
                                                                                 + 48.0 * sin( 0.075 * t + 2.1 * k ) );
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

const vec3 Star = vec3( 0.620, 0.420, -0.663 ); ///< Direction to the nearest sun, light years off (unit).

/**  A searchlight's strength.
 *
 * @param i  Which. (in)
 *
 * @return
 *   The factor.
 **/
float power( int i )
{
    int b = 2 + 5 * i;
    return 0.80 + 0.60 * clamp( 1.6 * audioSpectrumSlow[b], 0.0, 1.0 ) + 0.60 * audioKick;
}

/**  What lies behind the craft.
 *
 * @param d   View direction (unit). (in)
 * @param px  Width of a pixel in radians. (in)
 *
 * @return
 *   The light of the sky.
 **/
vec3 backdrop( vec3 d, float px )
{
    vec3 warm = hsv2rgb( vec3( tintP / 6.2831853, 0.62, 1.0 ) ),
         cold = hsv2rgb( vec3( tintP / 6.2831853 + 0.42, 0.55, 0.55 ) );
    return nebula( d, mix( warm, vec3( 0.4 ), 0.4 ), cold, px ) * ( 0.36 + 0.24 * audioSwell );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float dist = length( vPos );
    vec3  dir = vPos / max( dist, 1e-4 ), v = -dir;
    float px = clamp( length( fwidth( dir ) ), 1e-4, 0.01 );
    vec3  pane = vec3( paneXP, paneYP, paneZP ), col;
    if ( vPart < 0.5 )
        col = backdrop( dir, px );
    else
    {
        Skin  k = vPart > 1.5 ? skin( texMeshMaterial2, texMeshMaterialLayers2 )
                              : skin( texMeshMaterial, texMeshMaterialLayers );
        vec3  warm = hsv2rgb( vec3( tintP / 6.2831853, 0.62, 1.0 ) ),
              cold = hsv2rgb( vec3( tintP / 6.2831853 + 0.42, 0.55, 0.55 ) );
        vec3  P = vEye + vPos;
        float ice = vPart < 1.5 ? onSheet( vec4( 2304.0, 2944.0, 768.0, 128.0 ) ) : 0.0, foot = px * dist,
              run = onSheet( vec4( 2688.0, 2560.0, 384.0, 384.0 ) );
        if ( vPart < 1.5 )
        {
            // Rime on what is not ice yet, thickest where the hull lies open to the sky.
            vec3  q = vLocal * 245.0;
            float rime = smoothstep( 0.42, 0.66, fbm( q * 0.22, foot * 0.22 ) * 0.75 + 0.30 * k.shade ) * ( 1.0 - ice );
            k.base = mix( k.base, vec3( 0.46, 0.54, 0.62 ) * ( 0.6 + 0.6 * fbm( q * 1.3, foot * 1.3 ) ), 0.75 * rime );
            k.rough = mix( k.rough, 0.85, rime );
            k.metal *= 1.0 - rime;
            if ( ice > 0.5 )
            {
                k.base = vec3( 0.34, 0.46, 0.56 ) * ( 0.7 + 0.6 * fbm( q * 0.6, foot * 0.6 ) );
                k.rough = 0.22;
                k.metal = 0.0;
                k.n = normalize(
                    k.n
                    + 0.5
                          * ( vec3( valueNoise3( q * 1.1 ), valueNoise3( q * 1.1 + 5.0 ), valueNoise3( q * 1.1 + 9.0 ) )
                              - 0.5 )
                          * ( 1.0 - smoothstep( 0.2, 0.9, foot ) ) );
            }
        }
        float star = 0.80 + 0.45 * audioSwell;
        col = k.base * ( cold * 0.40 + 0.035 ) * ( 0.30 + 1.3 * k.shade ) * star
              + lit( k, v, Star, vec3( 1.10, 1.30, 1.65 ) * star );
        col += ice * vec3( 0.16, 0.30, 0.42 ) * 0.22 * pow( 1.0 - max( dot( k.n, v ), 0.0 ), 2.0 ) * star;
        for ( int i = 0; i < 3; ++i )
        {
            if ( i >= meshInstances )
                break;
            vec3  o = craft( i ), axis = normalize( aim( i ) - o ), r = P - o, l = -normalize( r );
            float s = dot( r, axis ), wide = 1.0 + 0.135 * s, off = length( r - axis * s ),
                  soft = 1.0 - smoothstep( 0.55 * wide, 1.12 * wide, off );
            float light = soft * smoothstep( 5.0, 12.0, s ) * power( i ) * 9000.0 / ( 5000.0 + s * s );
            col += lit( k, v, l, vec3( 2.5, 2.65, 2.8 ) * light );
            if ( ice > 0.5 ) // it goes into the ice and comes out blue
                col += vec3( 0.22, 0.46, 0.66 ) * light * 0.62
                       * ( 0.30 + 0.70 * max( dot( v, -l ), 0.0 ) + 0.5 * max( -dot( k.n, l ), 0.0 ) );
        }
        if ( vPart < 1.5 )
        {
            float home = 1.0 - smoothstep( 0.012, 0.020, length( vLocal - pane ) );
            float breath = 0.80 + 0.14 * sin( 0.6 * time ) + 0.35 * audioSpectrumSlow[1];
            col += k.lamps * ( home * 3.4 * breath + 0.004 );
            col += k.base * vec3( 1.0, 0.62, 0.28 ) * 3.6 * breath * exp( -length( vLocal - pane ) / 0.022 );
        }
        else
            col += k.lamps * ( 0.9 + run * 0.9 );
    }
    float far = vPart < 0.5 ? 1e5 : dist;
    {
        float roll = 0.35 + 0.014 * sceneTime, c = cos( roll ), s = sin( roll ); // the hull's (DeadDrift.vert)
        vec3  q = pane * 245.0, o = vec3( c * q.x - s * q.y, s * q.x + c * q.y, q.z ) - vEye; // the window, as one sees
                                                                                              // it from afar
        float t = dot( o, dir ), off = length( o - dir * t );
        col += vec3( 1.0, 0.62, 0.28 ) * ( 0.80 + 0.14 * sin( 0.6 * time ) + 0.35 * audioSpectrumSlow[1] )
               * ( 0.34 * exp( -off / 1.6 ) + 0.08 * exp( -off / 7.0 ) ) * smoothstep( -13.0, -5.0, far - t )
               * smoothstep( 0.0, 20.0, t );
    }
    for ( int i = 0; i < 3; ++i ) // the beams in the splinters and the dust round the wreck
    {
        if ( i >= meshInstances )
            break;
        vec3  o = craft( i ) - vEye, e = aim( i ) - vEye;
        float t, m, len = length( e - o ), off = nearest( dir, o, mix( o, e, 1.25 ), t, m ),
                    wide = 1.0 + 0.135 * m * 1.25 * len;
        float grain = 0.55 + 0.9 * fbm( ( vEye + dir * t ) * 0.13 + 0.02 * time, px * t * 0.13 );
        col += vec3( 0.72, 0.86, 1.0 ) * power( i ) * exp( -off * off / ( 0.55 * wide * wide ) )
               * ( 0.62 / ( 0.6 + 0.16 * wide ) ) * grain * smoothstep( 0.0, 0.06, m )
               * ( 1.0 - smoothstep( 0.55, 1.0, m ) ) * smoothstep( -4.0, 4.0, far - t ) * smoothstep( 3.0, 24.0, t );
    }

    col -= 0.62 * max( col - 0.68, 0.0 ) * step( vPart, 0.5 );
    fragColor = vec4( max( col, 0.0 ), 1.0 );
}
