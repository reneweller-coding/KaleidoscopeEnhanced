#version 330 core
/*****************************************************************************\
 *                              StationDock.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  STATION DOCK: a glide along the dock inside a star station's wheel, where the ships are worked.
 *
 *  The wheel turns for weight, so the floor is the inside of its rim: before and behind it climbs until the ceiling
 * hides it.  Down one side stand the berths -- the great round seals, their numbers, the ribbed ramps, the towers with
 * the lines that feed a ship, the boards with her name; down the other the bars, chandlers and lodgings with their
 * signs.  Carriers with cans pass in both lanes, people stand about in twos and threes.
 *
 *    sceneProgress -> the way along the hall (steady; a residual drift goes on under the crossfade)
 *    audioSpectrum -> the shop fronts, signs and windows, every seven metres a band (light only)
 *    audioSwell    -> lamps and the pale air (light only)
 *    audioKick     -> the ceiling's light, the signs and the lit fronts (light only)
 *    audioChromaHue-> the signs' glow, through hueP
 *
 *  Per entry: viewP the camera, dirP which way, nightP the watch, hazeP the mist.  The hall is one model
 *  (Tools/shipyard/interiors.py) in metres round the wheel's axis; its traffic is
 *  driven along here.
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

uniform float nightP; ///< The watch: 0 mainday with all lamps lit, 1 alterday, when a third burns and the signs rule.
uniform float hazeP;  ///< Mist in the cold air, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

in vec2  vUV;     ///< Material texture coordinate.
in vec3  vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
in vec3  vPos;    ///< Position relative to the camera, along the world's axes.
in vec3  vLocal;  ///< Position in the model's own frame.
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

/**  The light the lamps under the ceiling throw on a spot.
 *
 * @param k  The surface. (in)
 * @param v  Direction to the viewer (unit). (in)
 *
 * @return
 *   The reflected light of the nearest rows; a row fades in and out of the sum with its distance.
 **/
vec3 ceilingLight( Skin k, vec3 v )
{
    float a = vLocal.x / 400.0;
    vec3  up = vec3( cos( a ), -sin( a ), 0.0 ), along = vec3( sin( a ), cos( a ), 0.0 ),
          across = vec3( 0.0, 0.0, -1.0 );
    float row = floor( vLocal.x / 16.0 );
    vec3  sum = vec3( 0.0 );
    for ( int i = -1; i <= 2; ++i )
    {
        float r = row + float( i );
        float ds = ( r + 0.5 ) * 16.0 - vLocal.x;
        float near = 1.0 - smoothstep( 0.9, 1.5, abs( ds ) / 16.0 );
        float on = mix( 1.0, 0.22 + 0.78 * step( 0.66, hash13( vec3( r, 3.0, 9.0 ) ) ), nightP );
        for ( int j = 0; j < 4; ++j )
        {
            float x = ( float( j ) - 0.5 * float( 4 - 1 ) ) * 20.0;
            vec3  l = along * ds + across * ( x - vLocal.y ) + up * ( 37.5 - vLocal.z );
            float d = length( l );
            l /= max( d, 0.5 );
            float cone = smoothstep( 0.15, 0.85, l.x * up.x + l.y * up.y );
            float fall = near * on * cone / ( 1.0 + d * d / 420.0 );
            sum += lit( k, v, l, vec3( 1.95, 2.08, 2.33 ) * fall );
        }
    }
    return sum;
}

/**  The colour of the signs' glow at a place along the shops.
 *
 * @param s  Metres along the hall. (in)
 *
 * @return
 *   The colour, passing smoothly from one front to the next.
 **/
vec3 signGlow( float s )
{
    float c = floor( s / 14.0 ), f = smoothstep( 0.2, 0.8, fract( s / 14.0 ) );
    vec3  a = hsv2rgb( vec3( hash13( vec3( c, 1.0, 5.0 ) ) + hueP * 0.05, 0.65, 1.0 ) );
    vec3  b = hsv2rgb( vec3( hash13( vec3( c + 1.0, 1.0, 5.0 ) ) + hueP * 0.05, 0.65, 1.0 ) );
    return mix( a, b, f );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    if ( vPart < 0.5 )
    {
        fragColor = vec4( 0.0, 0.0, 0.0, 1.0 ); // no sky in here: the ceiling hides both ends
        return;
    }
    Skin  k = skin( texMeshMaterial, texMeshMaterialLayers );
    float d = length( vPos );
    vec3  v = -vPos / max( d, 1e-3 );
    float open = 0.25 + 0.75 * k.shade;
    vec3  day = vec3( 0.80, 0.90, 1.05 ) * mix( 1.0, 0.55, nightP );

    vec3 col = k.base * open * day * ( 0.72 * ( 0.80 + 0.35 * audioSwell + 0.14 * audioKick ) );
    col += ceilingLight( k, v ) * mix( 1.0, 0.85, nightP ) * ( 0.80 + 0.35 * audioSwell + 0.14 * audioKick );

    // The signs: their own light, and what they throw on the floor and the fronts across from them.
    float sign = onSheet( vec4( 1536.0, 384.0, 768.0, 384.0 ) ), board = onSheet( vec4( 1536.0, 0.0, 768.0, 384.0 ) );
    vec3  neon = signGlow( vLocal.x ) * ( 0.55 + 0.32 * audioKick + 0.55 * audioSwell );
    float spill = exp( -max( 47.0 - vLocal.y, 0.0 ) / 11.0 ) * exp( -max( vLocal.z, 0.0 ) / 10.0 ) * ( 1.0 - sign );
    col += k.base * open * neon * spill * mix( 0.55, 1.35, nightP );

    // Fronts, signs and windows: every seven metres of the hall listen to a band of their own; the ceiling lamps do
    // not.
    float overhead = onSheet( vec4( 2688.0, 2560.0, 384.0, 384.0 ) );
    vec3  lamps = k.lamps * ( 1.15 + 0.45 * audioSwell ) * mix( organ( vLocal, 1.0 / 7.0 ), 0.95, overhead );
    lamps *= 1.0 + sign * ( 0.9 + 0.55 * audioKick ) + board * 0.5;
    lamps *= mix( 1.0, 0.82, nightP * ( 1.0 - sign ) );
    col += lamps;

    // Cold air with a mist in it: the far end of the hall goes pale and takes the lamps' colour.
    float mist = 1.0 - exp( -d * mix( 0.0012, 0.0062, hazeP ) );
    vec3  air = mix( vec3( 0.20, 0.235, 0.29 ), vec3( 0.050, 0.060, 0.085 ), nightP )
                * ( 0.66 + 0.56 * audioSwell + 0.18 * audioKick );
    col = mix( col, air + neon * 0.05 * spill, mist );
    fragColor = vec4( max( col, 0.0 ), 1.0 );
}
