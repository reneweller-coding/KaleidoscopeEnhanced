#version 330 core
/*****************************************************************************\
 *                             CloudHarbour.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CLOUD HARBOUR: a port that floats in the upper air of a giant, over a sea of cloud without a floor.
 *
 *  Seven great lifting bodies carry three decks and a keel a kilometre deep.  Below there is cloud, and under it more
 *  cloud; towers of it stand along the horizon and take the low sun.  Shuttles come up out of the haze to their berths
 * and drop away again.
 *
 *    sceneTime     -> the camera's slow round, the clouds' passing, the shuttles
 *    audioSpectrum -> the decks' windows, every storey a band (light only)
 *    audioSwell    -> the sun's light in the clouds (light only)
 *    audioKick     -> the running lights (light only)
 *
 *  Per entry: sunP the sun's height, tintP the air's hue, viewP 0 the whole harbour, 1 from under its decks.  Models:
 *  Tools/shipyard/sites.py, cloud_harbour, and a shuttle, as often as the entry has instances.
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

uniform float tintP; ///< Hue of the nebula or the light, radians.
uniform float sunP;  ///< Height of the sun over the horizontal, radians.

in vec2  vUV;     ///< Material texture coordinate.
in vec3  vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
in vec3  vPos;    ///< Position relative to the camera, along the world's axes.
in vec3  vLocal;  ///< Position in the model's own frame.
in float vPart;   ///< 0 the sky, 1 the first model, 2 the second.
in float vHigh;   ///< The camera's height over the harbour's middle.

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

/**  Direction to the sun.
 *
 * @return
 *   The direction (unit).
 **/
vec3 sun()
{
    return normalize( vec3( -0.62, tan( sunP ), 0.78 ) );
}

/**  The colours of the air: at the horizon, overhead and in the depth.
 *
 * @param low   At the horizon. (out)
 * @param high  Overhead. (out)
 * @param deep  Under the clouds. (out)
 **/
void air( out vec3 low, out vec3 high, out vec3 deep )
{
    float hue = tintP / 6.2831853, day = smoothstep( -0.05, 0.45, sunP );
    low = mix( hsv2rgb( vec3( hue, 0.58, 0.98 ) ), hsv2rgb( vec3( hue + 0.03, 0.32, 0.95 ) ), day );
    high = mix( hsv2rgb( vec3( hue + 0.55, 0.50, 0.24 ) ), hsv2rgb( vec3( hue + 0.50, 0.42, 0.50 ) ), day );
    deep = hsv2rgb( vec3( hue - 0.05, 0.72, 0.24 ) );
}

/**  Height of the clouds' top at a place, by the big shapes alone.
 *
 * @param p  The place, in units of the cloud sea. (in)
 *
 * @return
 *   0 the troughs .. 1 the towers.
 **/
float top( vec2 p )
{
    vec3  q = vec3( p, 0.010 * time );
    float a = valueNoise3( q * 0.36 ), b = abs( 2.0 * valueNoise3( q * 0.95 + 7.0 ) - 1.0 ),
          c = abs( 2.0 * valueNoise3( q * 2.30 + 3.0 ) - 1.0 );
    return 0.50 * a * a * ( 3.0 - 2.0 * a ) + 0.34 * b + 0.16 * c + 0.22 * smoothstep( 0.62, 0.90, a );
}

/**  The clouds' small puffs in space: domes with soft creases between them, down to the size of a pixel.
 *
 * @param q     The place, its height in y. (in)
 * @param foot  Width of a pixel there. (in)
 *
 * @return
 *   How thick the cloud is there, about 0 .. 1.
 **/
float puffs( vec3 q, float foot )
{
    float h = 0.0, a = 0.50, k = 1.9;
    q.y -= 0.020 * time;
    for ( int i = 0; i < 4; ++i )
    {
        float keep = 1.0 - smoothstep( 0.25, 0.7, foot * k ), x = 2.0 * valueNoise3( q * k + 11.0 * float( i ) ) - 1.0;
        h += a * mix( 0.45, sqrt( x * x + 0.02 ), keep );
        a *= 0.52;
        k *= 2.07;
    }
    return h;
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
    vec3 low, high, deep, s = sun();
    air( low, high, deep );
    float a = max( dot( d, s ), 0.0 );
    float swell = 0.78 + 0.30 * audioSwell + 0.12 * audioKick; // the light of all of it
    vec3  tone = mix( vec3( 1.0, 0.62, 0.32 ), vec3( 1.0, 0.93, 0.80 ), smoothstep( 0.0, 0.5, sunP ) );
    float e = max( d.y, 0.0 );
    vec3  sky = mix( low, high, 1.0 - exp( -3.4 * e ) );
    float veil = fbm( vec3( d.xz / ( e + 0.16 ) * 0.9 + 0.006 * time, 2.0 ), px * 0.9 / ( e + 0.16 ) );
    sky = mix( sky, low * 1.10 + 0.08, 0.40 * smoothstep( 0.48, 0.78, veil ) * exp( -1.2 * e ) );
    sky += tone * ( 5.0 * pow( a, 3500.0 ) + 0.55 * pow( a, 60.0 ) + 0.30 * pow( a, 7.0 ) );
    // The cloud sea: along the ray until it dips under the tops; the steps grow with the distance.
    vec3  col = sky;
    float roof = 3.2 + 0.010 * vHigh; // how far under us the highest tops lie
    if ( d.y < 0.16 )
    {
        float t = 0.0, hit = -1.0, before = 0.0, was = 1.0;
        vec2  wind = vec2( 0.055, 0.020 ) * time;
        for ( int i = 0; i < 44; ++i )
        {
            t = 1.2 * pow( 1.115, float( i ) ) + 0.18 * float( i );
            float next = 1.2 * pow( 1.115, float( i + 1 ) ) + 0.18 * float( i + 1 );
            if ( d.y * next + roof + 1.4 > 3.2 * ( 1.0 + 0.020 * next ) )
                continue; // not even the next step can reach the highest top
            float y = d.y * t + roof + 1.4 - 2.6 * top( d.xz * t + wind ) * ( 1.0 + 0.020 * t );
            if ( y < 0.0 )
            {
                hit = mix( before, t, was / max( was - y, 1e-4 ) );
                break;
            }
            before = t;
            was = y;
        }
        if ( hit > 0.0 )
        {
            // vapour: from the tops' skin inwards, a dozen thin slices, each lit by what stands between it and the sun
            float step_ = 0.042 + 0.013 * hit, foot = max( px * hit, 0.30 * step_ ), // nothing finer than a slice
                left = 1.0, z = hit - 5.0 * step_;
            vec3 sum = vec3( 0.0 ), cool = mix( high, low, 0.55 ) * 1.05 + deep * 0.25, warm = low * 0.25 + tone * 1.05;
            for ( int i = 0; i < 16; ++i )
            {
                vec2  p = d.xz * z + wind;
                float grow = 1.0 + 0.020 * z, h = top( p ), y = ( d.y * z + roof + 1.4 ) / grow;
                if ( ( 2.6 * h - y ) * 1.7 + 1.5 <= 0.0 )
                {
                    z += step_; // clear air whatever the puffs say
                    continue;
                }
                vec3  q = vec3( p.x, y, p.y );
                float puff = puffs( q, foot ),
                      dens = clamp( ( 2.6 * h - y ) * 1.7 + 0.25 + 2.4 * ( puff - 0.48 ), 0.0, 1.0 );
                if ( dens > 0.0 )
                {
                    float near = puff - puffs( q + s * 0.20, foot ), wide = h - top( p + s.xz * 0.70 );
                    float face = smoothstep( 0.0, 1.0, 0.44 + 1.25 * near + 0.80 * wide + 0.30 * ( h - 0.45 ) );
                    float cut = left * ( 1.0 - exp( -dens * 0.75 ) );
                    vec3  dim = cool
                                * ( 0.42 + 0.60 * smoothstep( 0.2, 2.2, y ) + 0.95 * ( puff - 0.40 )
                                    + 0.55 * near ); // the shaded side keeps its folds
                    sum += cut
                           * ( mix( max( dim, deep * 0.4 ), warm, face )
                               + tone * 0.55 * pow( a, 5.0 ) * ( 1.0 - dens ) );
                    left -= cut;
                    if ( left < 0.003 )
                        break; // nothing shines through any more
                }
                z += step_;
            }
            sum += left * mix( cool, low, 0.30 ) * 0.70; // what is under it: more haze
            col = mix( sky, sum, exp( -0.026 * hit ) * ( 1.0 - smoothstep( 0.02, 0.16, d.y ) ) );
        }
    }
    col *= swell;
    return col - 0.62 * max( col - 0.68, 0.0 ); // the bright air keeps its drawing on a loud passage
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float dist = length( vPos );
    vec3  dir = vPos / max( dist, 1e-4 ), v = -dir;
    float px = clamp( length( fwidth( dir ) ), 1e-4, 0.01 );
    vec3  col;
    if ( vPart < 0.5 )
        col = backdrop( dir, px );
    else
    {
        Skin k = vPart > 1.5 ? skin( texMeshMaterial2, texMeshMaterialLayers2 )
                             : skin( texMeshMaterial, texMeshMaterialLayers );
        k.lamps *= organ( vLocal, 12.0 );
        vec3 low, high, deep, s = sun();
        air( low, high, deep );
        vec3  tone = mix( vec3( 1.0, 0.62, 0.34 ), vec3( 1.0, 0.94, 0.82 ), smoothstep( 0.0, 0.5, sunP ) );
        float upward = 0.5 + 0.5 * k.n.y;
        col = k.base * mix( deep * 1.2 + low * 0.45, high * 0.70 + low * 0.70, upward ) * ( 0.30 + 1.3 * k.shade )
              * ( 0.80 + 0.30 * audioSwell );
        col += lit( k, v, s, tone * 3.3 );
        float run = onSheet( vec4( 2688.0, 2560.0, 384.0, 384.0 ) ),
              drive = onSheet( vec4( 2304.0, 2560.0, 384.0, 384.0 ) );
        float dusk = 1.0 - 0.55 * smoothstep( 0.05, 0.6, sunP );
        col += k.lamps * dusk * ( 1.3 + 0.4 * audioSwell + run * ( 0.9 + 0.7 * audioKick ) + drive );
        col = mix( col, low * ( 0.78 + 0.30 * audioSwell ), 1.0 - exp( -dist / 520.0 ) );
    }
    fragColor = vec4( max( col, 0.0 ), 1.0 );
}
