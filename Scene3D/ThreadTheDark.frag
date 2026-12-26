#version 330 core
/*****************************************************************************\
 *                              ThreadTheDark.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  THREAD THE DARK: the leap, seen by someone who goes with her.
 *
 *  The stars draw together ahead until all of them stand in one point, and the point runs out into a line.  There is
 *  nothing else then: no sky, no direction, only the bright thread and the freighter on it like a bead, lit from within
 * by what she hangs on.
 *
 *    sceneProgress -> her speed, the sky's drawing in, the thread; the camera's way
 *    audioSpectrum -> the light that runs along the thread, band by band; the bays of cargo (light only)
 *    audioSwell    -> the vanes, the thread (light only)
 *    audioKick     -> the thread, the vanes (light only)
 *
 *  Per entry: viewP 0 from astern and above, 1 from abeam, 2 low over the cargo looking ahead; tintP the hue of the
 * sky, the thread is its opposite.  Model: Tools/shipyard/route.py, drum_hauler.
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

in vec2  vUV;     ///< Material texture coordinate.
in vec3  vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
in vec3  vPos;    ///< Position relative to the camera, along the world's axes.
in vec3  vLocal;  ///< Position in the model's own frame, metres.
in vec3  vWorld;  ///< Position in the scene, metres.
in vec3  vTint;   ///< What the paint is multiplied by: every cargo drum has a colour of its own.
in float vLamp;   ///< Factor for the piece's own lamps.
in float vPart;   ///< 0 the sky, 1 the first model, 2 the second.

const float Unit = 0.1; ///< World units to a metre.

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

/**  The two colours of a scene's sky.
 *
 * @param hue   Its hue in radians. (in)
 * @param cold  The colour of the thin parts. (out)
 *
 * @return
 *   The colour of the dense parts.
 **/
vec3 skyColours( float hue, out vec3 cold )
{
    cold = hsv2rgb( vec3( hue / 6.2831853 + 0.42, 0.55, 0.55 ) );
    return hsv2rgb( vec3( hue / 6.2831853, 0.62, 1.0 ) );
}

/**  What the picture's brightest parts of the sky are held down to, so that lamps stay brighter than clouds.
 *
 * @param c  The light of the sky. (in)
 *
 * @return
 *   The same, its peaks softened.
 **/
vec3 calmed( vec3 c )
{
    return c - 0.62 * max( c - 0.68, 0.0 );
}

/**  How much of the thread there is.
 *
 * @return
 *   0 none yet .. 1 all of it.
 **/
float threaded()
{
    return smoothstep( 0.44, 0.66, sceneProgress );
}

/**  The light on the thread at a place of it.
 *
 * @param z  The place, metres along the course from the ship's middle. (in)
 *
 * @return
 *   The strength: slow swellings run from ahead to astern, each stretch as loud as its band.
 **/
float runs( float z )
{
    float u = z / 210.0 + 0.55 * sceneTime, i = floor( u ), f = smoothstep( 0.0, 1.0, u - i );
    int   a = 1 + ( int( i ) * 5 + 4000 ) % 21, b = 1 + ( int( i + 1.0 ) * 5 + 4000 ) % 21;
    // (far off the stretches lie closer than pixels: there it is their mean)
    float e = mix( mix( audioSpectrumSlow[a], audioSpectrumSlow[b], f ), audioSpectrumSlow[8],
                   smoothstep( 1500.0, 5000.0, abs( z ) ) );
    return 0.55 + 1.1 * clamp( 1.5 * e, 0.0, 1.0 ) + 0.25 * audioKick;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float dist = length( vPos );
    vec3  dir = vPos / max( dist, 1e-4 ), v = -dir;
    float px = clamp( length( fwidth( dir ) ), 1e-4, 0.01 );
    vec3  cold, warm = skyColours( tintP, cold ), col, P = vWorld;
    float th = threaded(), b = 0.965 * smoothstep( 0.08, 0.58, sceneProgress );
    vec3  field = hsv2rgb( vec3( tintP / 6.2831853 + 0.5, 0.42, 1.0 ) ), eye = vWorld - vPos / Unit;
    if ( vPart < 0.5 )
    {
        // The sky as her speed draws it together (the course is +z), going out as it does.
        float c = dir.z, gain = sqrt( 1.0 - b * b ) / ( 1.0 - b * c ),
              c0 = clamp( ( c - b ) / ( 1.0 - b * c ), -1.0, 1.0 );
        vec3  rest = vec3( dir.xy / max( length( dir.xy ), 1e-5 ) * sqrt( 1.0 - c0 * c0 ), c0 );
        float shift = log( gain );
        col = nebula( rest, warm, cold, px * max( gain, 0.4 ) ) * ( 0.60 + 0.34 * audioSwell + 0.14 * audioKick )
              * clamp( gain * gain, 0.10, 2.2 );
        col *= mix( vec3( 1.0 ), shift > 0.0 ? vec3( 0.60, 0.82, 1.35 ) : vec3( 1.35, 0.64, 0.40 ),
                    clamp( abs( shift ) * 0.8, 0.0, 1.0 ) );
        col = calmed( col ) * ( 1.0 - 0.985 * smoothstep( 0.40, 0.62, sceneProgress ) );
    }
    else
    {
        Skin k = skin( texMeshMaterial, texMeshMaterialLayers );
        k.base *= vTint;
        float run = onSheet( vec4( 2688.0, 2560.0, 384.0, 384.0 ) );
        float vane = onSheet( vec4( 1536.0, 384.0, 768.0, 384.0 ) ), r = length( vLocal.xy );
        col = k.base * ( cold * 0.22 * ( 1.0 - th ) + field * ( 0.035 + 0.11 * th ) + 0.012 )
              * ( 0.30 + 1.4 * k.shade );
        col += lit( k, v, normalize( vec3( -0.52, 0.58, -0.30 ) ),
                    mix( warm, vec3( 1.0 ), 0.6 ) * 1.3 * ( 1.0 - 0.94 * smoothstep( 0.30, 0.60, sceneProgress ) ) );
        col += lit( k, v, vec3( 0.0, 0.0, 1.0 ), mix( vec3( 0.7, 0.9, 1.3 ), field, 0.5 ) * 1.5 * b );
        // What hangs on the thread is lit from its own axis, and past the bow and stern from there.
        vec3  in_ = vec3( -P.xy, 0.0 ) / max( r, 1.0 );
        float bare = max( dot( k.n, in_ ), 0.0 ) * smoothstep( 0.0, 0.35, k.shade );
        col += k.base * field * th * runs( P.z )
               * ( 2.4 * bare * exp( -r / 120.0 ) + 0.34 * exp( -r / 90.0 )
                   + 0.55 * pow( 1.0 - abs( dot( k.n, v ) ), 3.0 ) );
        col += k.lamps * vLamp * mix( organ( vLocal / 80.0, 1.0 ), 1.0 + 0.4 * audioKick, run ) * ( 1.0 - 0.35 * th );
        col += vane * field * ( 0.18 + 0.50 * smoothstep( 0.15, 0.55, sceneProgress ) )
               * ( 0.55 + 0.45 * audioSwell + 0.30 * audioKick );
    }
    // The point ahead, and the thread it runs out into: far ahead to far astern, through the ship.
    float s, f, off = nearest( dir, vec3( 0.0, 0.0, -9000.0 ) - eye, vec3( 0.0, 0.0, 60000.0 ) - eye, s, f );
    float z = mix( -9000.0, 60000.0, f ), free = smoothstep( -30.0, 30.0, ( vPart < 0.5 ? 1e6 : dist / Unit ) - s );
    float wide = 3.0 + 1.1 * s * px;
    col += field * th * runs( z ) * free
           * ( 1.1 * exp( -off * off / ( wide * wide ) ) + 0.26 * exp( -off / ( 16.0 + 0.035 * s ) ) );
    float ang = acos( clamp( dir.z, -1.0, 1.0 ) );
    col += mix( vec3( 0.8, 0.9, 1.2 ), field, th ) * smoothstep( 0.18, 0.56, sceneProgress )
           * ( vPart < 0.5 ? 1.0 : 0.0 ) * ( 0.75 * exp( -ang * 26.0 ) + 0.20 * exp( -ang * 7.0 ) );

    fragColor = vec4( max( col, 0.0 ), 1.0 );
}
