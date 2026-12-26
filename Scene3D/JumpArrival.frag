#version 330 core
/*****************************************************************************\
 *                              JumpArrival.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  JUMP ARRIVAL: a freighter falls out of the jump and sheds its speed in three dumps.
 *
 *  An empty sky; then the ship is there, drawn out along its course and snapping to its own length.  It still runs
 * close to light: the stars crowd together ahead of the bow, blue, and are thin and red astern.  Three times the vanes
 * load and throw speed away -- a wave of light runs down the hull and out into the dark -- and each time the stars
 * slide back towards their places, until the ship drifts in under a quiet sky.
 *
 *  The crowding is the aberration of light worked out for the ship's speed, so the sky moves the way it would.
 *
 *    sceneProgress -> the story: arrival, three dumps (light), the speed that runs out evenly
 *    sceneTime     -> the watcher's slow way round her, once in some twenty minutes
 *    audioSpectrum -> the lit decks: every section of a hull follows one band (light only)
 *    audioSwell    -> windows and the vanes' glow (light only)
 *    audioKick     -> the nebula, the lit decks, the vanes while they are loaded (light only)
 *
 *  Per entry: viewP the camera (0 off the bow, 1 from astern, 2 from below), tintP the colour of the field.
 *
 *  @author René Weller
 */

out vec4 fragColor; ///< The pixel's colour (output).

uniform float          time;                  ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float          sceneProgress;         ///< Progress through this scene's solo time, 0..1.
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
in vec3  vCraft;  ///< The ship's middle relative to the camera.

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

/**  The three dumps.
 *
 * @param p  The scene's progress. (in)
 * @param i  Which one, 0..2. (in)
 *
 * @return
 *   x: how far it has run, 0..1; y: its light, rising and falling smoothly.
 **/
vec2 dump( float p, int i )
{
    float u = ( p - 0.31 - 0.19 * float( i ) ) / 0.15;
    float s = clamp( u, 0.0, 1.0 );
    return vec2( s * s * ( 3.0 - 2.0 * s ), 16.0 * s * s * ( 1.0 - s ) * ( 1.0 - s ) );
}

/**  The ship's speed in parts of light speed.
 *
 * @param p  The scene's progress. (in)
 *
 * @return
 *   The speed: 0 before the arrival (the watcher is at rest there), then falling in one long, even run.  The dumps
 *   show as light alone: with a step of the speed in each of them the whole sky rushed and stopped three times
 *   over, and she seemed to fly in bursts (26.12.2026).
 **/
float speed( float p )
{
    float x = max( p - 0.165, 0.0 ) / 0.34;
    return 0.90 * smoothstep( 0.075, 0.165, p ) * ( 0.16 + 0.84 / ( 1.0 + x * x ) );
}

/**  The sky as the ship's speed bends and tints it, with the waves the dumps throw off.
 *
 * @param d   View direction (unit). (in)
 * @param px  Width of a pixel in radians. (in)
 *
 * @return
 *   The light of the sky.
 **/
vec3 backdrop( vec3 d, float px )
{
    float b = speed( sceneProgress );
    float c = d.z;                                      // the course is +z
    float gain = sqrt( 1.0 - b * b ) / ( 1.0 - b * c ); // Doppler factor, also the scale of angles
    float c0 = clamp( ( c - b ) / ( 1.0 - b * c ), -1.0, 1.0 );
    vec2  side = d.xy / max( length( d.xy ), 1e-5 );
    vec3  rest = vec3( side * sqrt( 1.0 - c0 * c0 ), c0 );
    vec3  field = hsv2rgb( vec3( tintP / 6.2831853, 0.55, 1.0 ) );
    // Thin gas behind the stars: it shows how the whole sky is drawn towards the bow and let go again.
    vec3  col = nebula( rest, field * 0.30, vec3( 0.10, 0.12, 0.17 ), px * gain )
                * ( 0.68 + 0.58 * audioSwell + 0.22 * audioKick ) * clamp( gain * gain, 0.12, 4.0 );
    float shift = log( gain );
    col *= mix( vec3( 1.0 ), shift > 0.0 ? vec3( 0.55, 0.78, 1.45 ) : vec3( 1.45, 0.62, 0.36 ),
                clamp( abs( shift ) * 0.9, 0.0, 1.0 ) );

    vec3  s = normalize( vCraft );
    float ang = acos( clamp( dot( d, s ), -1.0, 1.0 ) );
    float t = ( sceneProgress - 0.135 ) / 0.045; // the arrival's flash
    col += field * exp( -t * t ) * ( 0.9 * exp( -ang * 5.0 ) + 0.12 );
    for ( int i = 0; i < 3; ++i )
    {
        vec2  e = dump( sceneProgress, i );
        float r = 0.12 + 1.9 * e.x, w = 0.05 + 0.20 * e.x;
        float ring = exp( -pow( ( ang - r ) / w, 2.0 ) ) * smoothstep( 0.0, 0.25, ang );
        col += field * e.y * ( 0.42 * ring / ( 1.0 + 2.0 * r ) + 0.30 * exp( -ang * 4.0 ) );
    }
    return col;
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
        Skin k = skin( texMeshMaterial, texMeshMaterialLayers );
        k.lamps *= organ( vLocal, 14.0 );
        vec3  field = hsv2rgb( vec3( tintP / 6.2831853, 0.55, 1.0 ) );
        float b = speed( sceneProgress );
        col = k.base * vec3( 0.075, 0.085, 0.11 ) * ( 0.35 + 1.4 * k.shade );
        col += lit( k, v, normalize( vec3( 0.62, 0.48, 0.45 ) ), vec3( 2.5, 2.4, 2.25 ) );
        col += lit( k, v, vec3( 0.0, 0.0, 1.0 ), vec3( 0.7, 1.0, 1.9 ) * 1.3 * b ); // the crowded stars ahead light the
                                                                                    // bow
        float vane = onSheet( vec4( 1536.0, 384.0, 768.0, 384.0 ) );
        float load = 0.0;
        for ( int i = 0; i < 3; ++i )
        {
            vec2  e = dump( sceneProgress, i );
            float front = mix( 0.70, -0.70, clamp( ( e.x - 0.04 ) / 0.92, 0.0, 1.0 ) );
            float wave = exp( -pow( ( vLocal.z - front ) / 0.13, 2.0 ) );
            col += field * e.y * ( 0.12 + 0.88 * wave ) * ( 0.35 + 0.65 * k.shade );
            load += e.y;
        }
        load += 0.7 * exp( -pow( ( sceneProgress - 0.16 ) / 0.07, 2.0 ) );
        float charge = 0.5 + 0.5 * smoothstep( 0.05, 0.25, b );
        col += vane * field * ( load * ( 1.5 + 0.6 * audioKick ) + 0.10 * charge )
               + vane * k.lamps * ( 0.8 + 2.6 * load + 0.4 * audioSwell );
        float t = ( sceneProgress - 0.12 ) / 0.05;
        col += field * 1.6 * exp( -t * t );
        float drive = onSheet( vec4( 2304.0, 2560.0, 384.0, 384.0 ) );
        col += ( 1.0 - vane ) * k.lamps * ( 1.35 + 0.35 * audioSwell + 0.6 * drive );
    }
    fragColor = vec4( max( col, 0.0 ), 1.0 );
}
