#version 330 core
/*****************************************************************************\
 *                         SpaceElevatorTransit.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SPACE ELEVATOR TRANSIT: the ride itself -- beside a car on its way between the stars and the ground.
 *
 *  The car hangs in the middle of the picture, six decks of lit windows with people in them; behind it the tower's
 * frames go by, other cars pass on the far rails, now and then a station's collar opens and closes round everything.
 * Some entries stay in the black, some come down: the sky takes colour, the clouds rise to meet the car.
 *
 *    sceneTime     -> the ride (a constant pace), the cars that pass
 *    sceneProgress -> how deep in the air we are (entries with airP)
 *    audioSpectrum -> the lit rooms: every stretch of the tower follows one band (light only)
 *    audioSwell    -> windows and the sky (light only)
 *    audioKick     -> the frames' lamps (light only)
 *
 *  Per entry: viewP 0 beside the car, 1 from above it down the tower, 2 from under it up the tower; dirP 1 up, -1 down;
 *  airP 1 for a way through the air; kindP the world, sunP the sun's height.  Models: Tools/shipyard/works.py, ladder.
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

uniform float kindP; ///< The world below: 0 with seas, 2 a dry one.
uniform float airP;  ///< How deep into the air the way leads, 0..1.
uniform float dirP;  ///< Which way the car goes: 1 up, -1 down.
uniform float sunP;  ///< Height of the sun over the horizontal, radians.

in vec2  vUV;     ///< Material texture coordinate.
in vec3  vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
in vec3  vPos;    ///< Position relative to the camera, along the world's axes.
in vec3  vLocal;  ///< Position in the model's own frame.
in float vPart;   ///< 0 the sky, 1 the first model, 2 the second.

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

/**  A planet seen from space: land, sea and cloud or the bands of a giant, its night side with the lights of towns,
 * the thin air along its limb.
 *
 * @param d     View direction (unit). (in)
 * @param c     Direction to the planet's centre (unit). (in)
 * @param sr    Sine of its angular radius (1: the camera stands on it). (in)
 * @param sun   Direction to its sun (unit). (in)
 * @param turn  Its rotation in radians. (in)
 * @param kind  0 a world with seas, 1 a banded giant, 2 a dry one. (in)
 * @param px    Width of a pixel in radians. (in)
 *
 * @return
 *   Its light (rgb) and how much of the sky it covers (a).
 **/
vec4 globe( vec3 d, vec3 c, float sr, vec3 sun, float turn, float kind, float px )
{
    float b = dot( d, c );
    float off = sqrt( max( 1.0 - b * b, 0.0 ) ); // how far the ray passes the centre
    float cover = ( 1.0 - smoothstep( sr - px, sr + px, off ) ) * step( 0.0, b );
    vec3  foot = normalize( d * b - c + 1e-6 ); // the limb's point under this direction
    vec3  air = kind < 0.5 ? vec3( 0.28, 0.55, 1.0 ) : kind < 1.5 ? vec3( 0.95, 0.75, 0.5 )
                                                                  : vec3( 0.9, 0.5, 0.3 );
    float up = max( off - sr, 0.0 ) / ( 0.018 * sr );
    float day = smoothstep( -0.22, 0.35, dot( foot, sun ) );
    vec3  halo = air * exp( -up * 1.3 ) * day * step( 0.0, b ) * 0.85;
    if ( cover <= 0.0 )
        return vec4( halo, 0.0 );

    float s = sqrt( max( sr * sr - min( off, sr ) * min( off, sr ), 0.0 ) );
    float t = b - s;
    vec3  n = normalize( d * t - c );
    float face = max( dot( n, -d ), 0.03 );
    float f = px * t / ( sr * face ); // a pixel's width on the globe, in radii
    float ct = cos( turn ), st = sin( turn );
    vec3  g = vec3( ct * n.x + st * n.z, 0.92 * n.y + 0.39 * ( ct * n.z - st * n.x ),
                    0.92 * ( ct * n.z - st * n.x ) - 0.39 * n.y );
    float light = dot( n, sun );
    float lit = smoothstep( -0.08, 0.35, light ) * ( 0.25 + 0.75 * max( light, 0.0 ) );
    vec3  col;
    if ( kind > 0.5 && kind < 1.5 )
    {
        float w = fbm( g * vec3( 3.0, 9.0, 3.0 ), f * 9.0 ) - 0.5;
        float band = 0.5 + 0.5 * sin( 26.0 * g.y + 5.0 * w );
        float fine = fbm( vec3( g.x * 4.0, g.y * 46.0 + 3.0 * w, g.z * 4.0 ), f * 46.0 );
        col = mix( vec3( 0.62, 0.42, 0.28 ), vec3( 0.88, 0.78, 0.62 ), band ) * ( 0.65 + 0.7 * fine );
        col *= lit;
    }
    else
    {
        float h = fbm( g * 2.1 + 4.0, f * 2.1 );
        float rough = fbm( g * 11.0, f * 11.0 );
        float land = smoothstep( 0.50, 0.53, h + 0.10 * ( rough - 0.5 ) );
        vec3  soil = mix( vec3( 0.16, 0.24, 0.10 ), vec3( 0.46, 0.36, 0.22 ), smoothstep( 0.35, 0.65, rough ) );
        vec3  sea = vec3( 0.012, 0.055, 0.12 );
        if ( kind > 1.5 )
        {
            soil = mix( vec3( 0.42, 0.20, 0.11 ), vec3( 0.66, 0.42, 0.25 ), rough );
            sea = soil * 0.55;
        }
        col = mix( sea, soil, land );
        vec3  w = vec3( fbm( g * 3.0 + 0.004 * time, f * 3.0 ), fbm( g * 3.0 + 8.0, f * 3.0 ), 0.5 ) - 0.5;
        float cloud = smoothstep( 0.50, 0.74, fbm( g * vec3( 5.0, 8.0, 5.0 ) + 3.2 * w + 21.0, f * 8.0 ) );
        cloud *= kind > 1.5 ? 0.35 : 0.92;
        col = mix( col, vec3( 0.86, 0.89, 0.93 ), cloud ) * lit;
        float glint = pow( max( dot( reflect( d, n ), sun ), 0.0 ), 60.0 ) * ( 1.0 - land ) * ( 1.0 - cloud );
        col += vec3( 1.0, 0.86, 0.66 ) * glint * 0.6 * ( kind > 1.5 ? 0.0 : 1.0 );
        // towns: clusters along the coasts, only at night
        float town = smoothstep( 0.60, 0.80, fbm( g * 38.0, f * 38.0 ) )
                     * smoothstep( 0.48, 0.66, fbm( g * 7.0 + 31.0, f * 7.0 ) );
        col += vec3( 1.0, 0.66, 0.30 ) * town * land * ( 1.0 - cloud ) * ( 1.0 - smoothstep( -0.12, 0.05, light ) )
               * 0.8;
    }
    float rim = pow( 1.0 - face, 3.0 );
    col = mix( col, air * day * 0.9, 0.75 * rim );
    return vec4( mix( halo, col, cover ), cover );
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

/**  The world at the ladder's foot, from black space down into its air.
 *
 * @param d     View direction (unit). (in)
 * @param px    Width of a pixel in radians. (in)
 * @param high  Sine of the globe's angular radius as seen from space: small from high up. (in)
 * @param air   How deep in the air we are: 0 space, 1 above the clouds in daylight. (in)
 * @param sun   Direction to the sun (unit). (in)
 * @param kind  The world (see globe). (in)
 *
 * @return
 *   The light of the sky.
 **/
vec3 descent( vec3 d, float px, float high, float air, vec3 sun, float kind )
{
    float sr = mix( high, 0.9965, pow( air, 0.55 ) );
    vec3  blue = kind > 1.5 ? vec3( 0.80, 0.46, 0.26 ) : vec3( 0.20, 0.42, 0.86 );
    vec3  pale = kind > 1.5 ? vec3( 0.95, 0.74, 0.52 ) : vec3( 0.66, 0.80, 0.96 );
    vec4  g = globe( d, vec3( 0.0, -1.0, 0.0 ), sr, sun, 0.4 + 0.002 * time, kind, px );
    float dip = 1.5707963 - asin( sr );
    float over = asin( clamp( d.y, -1.0, 1.0 ) ) + dip; // above the horizon, radians
    float s = max( dot( d, sun ), 0.0 );
    float day = smoothstep( -0.20, 0.30, sun.y + 0.25 );
    vec3  col = stars( d, px ) * ( 1.0 - air ) * ( 1.0 - g.a ) + g.rgb;
    // the air: a thin bright line from space, a whole sky from inside
    float thick = mix( 0.020, 0.55, air * air );
    vec3  haze = mix( pale, blue, smoothstep( 0.0, thick, over ) ) * day;
    float veil = smoothstep( 0.0, 1.0, air );
    col = mix( col, haze * ( 0.30 + 0.62 * exp( -max( over, 0.0 ) / max( 0.6 * thick, 0.01 ) ) ),
               veil * exp( -max( over, 0.0 ) * mix( 0.12, 6.0, ( 1.0 - air ) * ( 1.0 - air ) ) ) * step( 0.0, over ) );
    // the clouds near by, as a level sheet far below; they take the globe's place as we come down
    if ( over < 0.0 && air > 0.001 )
    {
        float down = sin( min( -over, 1.5707963 ) ); // the sheet ends where the globe does
        float t = min( mix( 5.0, 1.6, air ) / max( down, 1e-3 ), 200.0 );
        vec2  p = normalize( d.xz + 1e-5 ) * cos( asin( down ) ) * t + vec2( 0.010, 0.004 ) * time;
        float foot = px * t / max( down, 0.02 );
        float a = fbm( vec3( p * 0.55, 1.0 + 0.004 * time ), foot * 0.55 ),
              b = fbm( vec3( p * 1.9 + 4.0 * a, 5.0 ), foot * 1.9 );
        float dens = smoothstep( 0.40, 0.66, 0.62 * a + 0.38 * b );
        float edge = fbm( vec3( ( p + sun.xz * 0.35 ) * 0.55, 1.0 + 0.004 * time ), foot * 0.55 );
        float relief = clamp( 0.72 + 3.2 * ( a - edge ), 0.25, 1.35 );
        vec3  sea = kind > 1.5 ? vec3( 0.42, 0.22, 0.12 ) : vec3( 0.045, 0.15, 0.27 );
        vec3  deck = mix( sea, pale * 1.05 * relief, dens ) * ( 0.25 + 0.85 * day );
        deck = mix( deck, pale * 0.92 * day, 1.0 - exp( -t * 0.045 ) );
        col = mix( col, deck, veil );
    }
    vec3  tone = mix( vec3( 1.0, 0.55, 0.25 ), vec3( 1.0, 0.95, 0.86 ), smoothstep( -0.05, 0.25, sun.y ) );
    float open = 1.0 - g.a * step( over, 0.0 );
    return col
           + tone * open
                 * ( 7.0 * pow( s, 9000.0 ) + ( 0.35 + 0.35 * air ) * pow( s, 90.0 ) + 0.22 * air * pow( s, 9.0 ) );
}

/**  How deep in the air the car is now.
 *
 * @return
 *   0 in space .. 1 above the clouds.
 **/
float depth()
{
    float p = smoothstep( 0.0, 1.0, sceneProgress );
    return airP * ( dirP >= 0.0 ? 1.0 - p : p );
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
    vec3 sun = normalize( vec3( -0.55, sin( sunP ), 0.75 ) );
    return descent( d, px, 0.900, depth(), sun, kindP ) * ( 0.70 + 0.38 * audioSwell + 0.20 * audioKick );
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
        k.lamps *= organ( vLocal, 0.022 );
        vec3  sun = normalize( vec3( -0.55, sin( sunP ), 0.75 ) );
        float air = depth();
        float day = smoothstep( -0.25, 0.10, sun.y );
        vec3  below = kindP > 1.5 ? vec3( 0.34, 0.20, 0.12 ) : vec3( 0.13, 0.22, 0.36 );
        vec3  open = mix( vec3( 0.13, 0.14, 0.17 ), kindP > 1.5 ? vec3( 0.42, 0.30, 0.22 ) : vec3( 0.26, 0.34, 0.46 ),
                          air );
        col = k.base * ( open + below * max( 0.35 - 0.65 * k.n.y, 0.0 ) * ( 0.5 + 0.5 * day ) )
              * ( 0.35 + 1.4 * k.shade );
        col += lit( k, v, sun,
                    mix( vec3( 1.6, 0.9, 0.5 ), vec3( 3.6, 3.45, 3.2 ), smoothstep( -0.05, 0.25, sun.y ) ) * day );
        col += lit( k, v, normalize( vec3( 0.75, 0.25, -0.60 ) ), vec3( 0.34, 0.40, 0.52 ) + 0.5 * air ); // the lit
                                                                                                          // world's own
                                                                                                          // shine, from
                                                                                                          // the far
                                                                                                          // side

        float run = onSheet( vec4( 2688.0, 2560.0, 384.0, 384.0 ) ),
              rooms = onSheet( vec4( 2304.0, 768.0, 768.0, 768.0 ) );
        float climb = pow( 0.5 + 0.5 * cos( 6.2831853 * ( vLocal.y / 1500.0 - 0.13 * time ) ), 6.0 ); // the lamps, wave
                                                                                                      // after wave up
                                                                                                      // the tower
        col += k.lamps * ( 1.3 + 0.4 * audioSwell - 0.35 * rooms + run * ( 2.4 * climb * ( 0.7 + 0.6 * audioKick ) ) )
               * ( 1.0 - 0.45 * air );
        vec3 mist = kindP > 1.5 ? vec3( 0.80, 0.62, 0.44 ) : vec3( 0.56, 0.70, 0.88 );
        col = mix( col, mist * ( 0.55 + 0.35 * audioSwell ), air * ( 1.0 - exp( -dist / 260.0 ) ) );
    }
    fragColor = vec4( max( col, 0.0 ), 1.0 );
}
