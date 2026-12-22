#version 330 core
/*****************************************************************************\
 *                              SupplyFall.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SUPPLY FALL: a freighter lets its cargo down to a settlement by parachute, in the last light.
 *
 *  Pod after pod under great striped canopies, swinging a little on their lines, more of them above and below as far as
 * one can see.  High up the sky is black with stars and the freighter stands in the sun; along the horizon the evening
 * burns; far down lie the clouds, and through their gaps the land with the settlement's lights.
 *
 *    sceneTime     -> the falling (the camera falls with them; they pass each other slowly), the swinging, the clouds'
 * way audioSpectrum -> the pods' windows, the light in the cloth: every canopy follows one band (light only) audioSwell
 * -> the evening light (light only) audioKick     -> the pods' lamps, the cloth (light only) audioChromaHue-> the
 * canopies' colours, through hueP
 *
 *  Per entry: viewP 0 among them, 1 from above, 2 from below, against the sky; tintP the evening's hue; sizeP the
 * canopies' size.  Models: Tools/shipyard/ways.py, canopy, as often as the entry's instances, and a ship.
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
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
uniform float dyeP;  ///< How the cloths are striped: 0 gores of two colours, 1 rings, 2 one colour with a band.

in vec2  vUV;     ///< Material texture coordinate.
in vec3  vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
in vec3  vPos;    ///< Position relative to the camera, along the world's axes.
in vec3  vLocal;  ///< Position in the model's own frame.
in float vPart;   ///< 0 the sky, 1 the first model, 2 the second.
in float vId;     ///< Which canopy this is.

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

/**  Three pseudo-random numbers 0..1 from one.
 *
 * @param n  The number. (in)
 *
 * @return
 *   The three.
 **/
vec3 dice( float n )
{
    vec3 p = fract( vec3( n ) * vec3( 0.1031, 0.1030, 0.0973 ) );
    p += dot( p, p.yzx + 33.33 );
    return fract( ( p.xxy + p.yzz ) * p.zyx );
}

const vec3 Sun = vec3( 0.455, 0.055, 0.889 ); ///< Direction to the sun (unit), just over the edge of the world.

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
    vec3  gold = hsv2rgb( vec3( 0.075 + 0.05 * sin( tintP ), 0.62, 1.0 ) ),
          rose = hsv2rgb( vec3( 0.93 + 0.05 * cos( tintP ), 0.52, 0.85 ) ), blue = hsv2rgb( vec3( 0.61, 0.70, 0.55 ) );
    float y = d.y + 0.045,
          to = max( dot( normalize( vec3( d.x, 0.0, d.z ) ), normalize( vec3( Sun.x, 0.0, Sun.z ) ) ), 0.0 ),
          up = max( y, 0.0 );
    float glow = 0.35 + 0.65 * to * to, swell = 0.72 + 0.36 * audioSwell + 0.14 * audioKick;
    vec3  air = gold * 0.95 * exp( -up * 15.0 ) * glow + rose * 0.55 * exp( -up * 6.5 ) * ( 0.45 + 0.55 * to )
                + blue * 0.55 * exp( -up * 2.5 );
    float a = max( dot( d, Sun ), 0.0 );
    if ( y > 0.0 )
    {
        vec3 col = stars( d, px ) * smoothstep( 0.10, 0.50, y ) + air;
        return ( col
                 + vec3( 1.0, 0.86, 0.66 )
                       * ( 6.0 * smoothstep( 0.99985, 0.99993, a ) + 0.7 * pow( a, 220.0 ) + 0.35 * pow( a, 14.0 ) ) )
               * swell;
    }
    // Clouds far below, two decks of them, lit from the side; between them the land in the dusk.
    float t = 1.0 / max( -y, 0.012 );
    vec2  s = d.xz * t + vec2( 0.012, 0.020 ) * time;
    float f = px * t / max( -y, 0.02 );
    float c1 = fbm( vec3( s * 1.3, 0.010 * time ), f * 1.3 ),
          c2 = fbm( vec3( s * 1.3 - normalize( Sun.xz ) * 0.07, 0.010 * time ), f * 1.3 );
    float thick = smoothstep( 0.40, 0.66, c1 ), side = clamp( ( c1 - c2 ) * 7.0 + 0.35, 0.0, 1.3 );
    float land = fbm( vec3( s * 0.8 + 9.0, 3.0 ), f * 0.8 );
    vec3  col = mix( vec3( 0.035, 0.055, 0.105 ), vec3( 0.095, 0.080, 0.075 ), smoothstep( 0.44, 0.56, land ) );
    float town = smoothstep( 0.60, 0.84, fbm( vec3( s * 21.0, 5.0 ), f * 21.0 ) )
                 * smoothstep( 0.52, 0.68, fbm( vec3( s * 2.2 + 3.0, 1.0 ), f * 2.2 ) );
    col += vec3( 1.0, 0.70, 0.36 ) * town * 0.9;
    col = mix( col, blue * 0.44 + rose * 0.24 + ( gold * 0.80 + rose * 0.30 ) * side * ( 0.45 + 0.6 * glow ),
               thick * 0.94 );
    return mix( col, air, exp( -max( -y, 0.0 ) * 7.0 ) ) * swell;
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
        Skin  k = vPart > 1.5 ? skin( texMeshMaterial2, texMeshMaterialLayers2 )
                              : skin( texMeshMaterial, texMeshMaterialLayers );
        vec3  gold = hsv2rgb( vec3( 0.075 + 0.05 * sin( tintP ), 0.45, 1.0 ) ),
              rose = hsv2rgb( vec3( 0.93 + 0.05 * cos( tintP ), 0.45, 0.85 ) ), sky = vec3( 0.20, 0.27, 0.44 );
        float run = onSheet( vec4( 2688.0, 2560.0, 384.0, 384.0 ) ), swell = 0.80 + 0.32 * audioSwell;
        vec3  fill = mix( rose * 0.50 + gold * 0.24, sky * 1.7, 0.5 + 0.5 * k.n.y ) * swell;
        col = k.base * fill * ( 0.45 + 1.4 * k.shade ) + lit( k, v, Sun, gold * 3.4 * swell )
              + lit( k, v, normalize( vec3( -0.35, 0.45, -0.82 ) ), ( rose * 0.9 + sky * 1.6 ) * swell ); // and the
                                                                                                          // pink of the
                                                                                                          // sky across
                                                                                                          // from it
        if ( vPart < 1.5 )
        {
            vec3  h = dice( vId + 19.3 );
            int   band = 1 + int( h.x * 20.0 );
            float e = clamp( 1.5 * ( 0.8 * audioSpectrumSlow[band] + 0.2 * audioSpectrum[band] ), 0.0, 1.0 );
            if ( onSheet( vec4( 2304.0, 0.0, 768.0, 768.0 ) ) > 0.5 ) // the cloth
            {
                vec2  q = ( vec2( vUV.x, 1.0 - vUV.y ) * 3072.0 - vec2( 2310.0, 6.0 ) ) / 756.0;
                float gore = floor( q.x * 24.0 ), hue = hueP / 6.2831853 + ( h.y < 0.45 ? 0.02 : h.y < 0.7 ? 0.10
                                                                                             : h.y < 0.85  ? 0.52
                                                                                                           : 0.40 )
                                                        + 0.03 * h.z;
                float ring = q.y * 5.0, w = fwidth( ring ) + 1e-4;
                float odd = dyeP < 0.5   ? mod( gore, 2.0 )
                            : dyeP < 1.5 ? smoothstep( -w, w, abs( fract( ring ) - 0.5 ) - 0.25 )
                                         : 1.0 - smoothstep( 0.0, w, abs( ring - 3.4 ) - 0.45 );
                vec3 dye = mix( hsv2rgb( vec3( hue, 0.80, 0.95 ) ),
                                h.z < 0.6 ? vec3( 0.94, 0.90, 0.82 ) : hsv2rgb( vec3( hue + 0.11, 0.70, 0.95 ) ), odd );
                float seam = dot( k.base, vec3( 0.33 ) ) * 3.0, side = dot( k.n, Sun );
                float through = max( -side, 0.0 ); // the sun shines through it
                col = dye * seam * ( fill * 0.8 + gold * swell * ( 1.05 * max( side, 0.0 ) + 0.95 * through ) );
                col += dye * dye * seam * ( 0.05 + 0.42 * e + 0.12 * audioKick );
            }
            else
                col += k.lamps * ( 1.4 + 1.2 * e + run * ( 0.8 + 0.9 * audioKick ) );
            col = mix( col, rose * 0.34 + gold * 0.20,
                       ( 1.0 - exp( -max( dist - 40.0, 0.0 ) / 620.0 ) ) * exp( -max( dir.y, 0.0 ) * 3.0 ) );
        }
        else
            col = mix( col, vec3( 0.0 ), 0.0 ) + k.lamps * organ( vLocal, 14.0 ) * ( 1.6 + run * 0.8 );
    }

    col -= 0.62 * max( col - 0.68, 0.0 ) * step( vPart, 0.5 );
    fragColor = vec4( max( col, 0.0 ), 1.0 );
}
