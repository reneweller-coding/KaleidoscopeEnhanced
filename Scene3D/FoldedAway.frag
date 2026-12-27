#version 330 core
/*****************************************************************************\
 *                              FoldedAway.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  FOLDED AWAY: those who left.  A city that has seen enough of space folds itself up and is gone.
 *
 *  First its towers sink into the drawing of the city, until it is a leaf with streets of light on it.  Then half is
 * laid over half, along and across, five times, each fold slowly and to the end.  What is left at last is no larger
 * than a window, then a point, and the stars stand where it stood.
 *
 *    sceneProgress -> the sinking and the folding
 *    sceneTime     -> the city's slow turning
 *    audioSpectrum -> the streets' light, each ring of the city one band
 *    audioSwell    -> the light in the creases
 *    audioKick     -> the windows (light only)
 *
 *  Per entry: viewP 0..2 how the city lies before us; tintP the hue of the sky and of the creases; sizeP the city.
 * Models: Tools/shipyard/glide.py, the city hulls.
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

uniform float viewP; ///< Which of the scene's camera places (see the file description of the .frag).
uniform float tintP; ///< Hue of the nebula or the light, radians.
uniform float sizeP; ///< Size of the craft, 1 = as staged.

in vec2       vUV;     ///< Material texture coordinate.
in vec3       vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
in vec3       vPos;    ///< Position relative to the camera, along the world's axes.
in vec3       vLocal;  ///< Position in the model's own frame.
in float      vPart;   ///< 0 the sky, 1 the first model, 2 the second.
flat in float vSunk;   ///< How far the towers have sunk, 0..1.
flat in vec2  vHalf;   ///< Half the city's width and length, its length being 1.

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

/**  How loud the music is at a place along a row that holds the whole spectrum, from the lows to the highs.
 *
 * @param u  The place, 0..1. (in)
 *
 * @return
 *   The slowed level there, 0..1, smooth from band to band.
 **/
float bandAt( float u )
{
    float x = clamp( u, 0.0, 0.999 ) * 25.0;
    int   i = int( x );
    return clamp( 1.5 * mix( audioSpectrumSlow[i], audioSpectrumSlow[i + 1], fract( x ) ), 0.0, 1.0 );
}

const int   Folds = 5;                        ///< How often the city is folded.
const float Size = 134.0;                     ///< Its length, tens of metres.
const vec3  Place = vec3( 0.0, -3.0, 158.0 ); ///< Where its middle is.

/**  How the city lies before us: its own axes in the world.
 *
 * @return
 *   The turning; columns are its width, its up and its length.
 **/
mat3 lies()
{
    float a = viewP > 1.5 ? 0.5 - 0.010 * sceneTime : viewP > 0.5 ? 1.2 + 0.012 * sceneTime
                                                                  : -0.7 + 0.012 * sceneTime;
    float b = viewP > 1.5 ? 0.95 : viewP > 0.5 ? 0.50
                                               : 0.72,
          c = cos( a ), s = sin( a ), d = cos( b ), e = sin( b );
    // turned about up by a, then tipped towards us by b
    return mat3( c, -e * s, -d * s, 0.0, d, -e, s, e * c, d * c );
}

/**  How far the folding is: below 0 the towers still sink, then a fold for every whole number.
 *
 * @return
 *   -1 .. Folds + 1.
 **/
float folding()
{
    float p = clamp( ( sceneProgress - 0.10 ) / 0.20, 0.0, 1.0 ) - 1.0;
    return p + clamp( ( sceneProgress - 0.30 ) / 0.62, 0.0, 1.0 ) * float( Folds + 1 );
}

/**  Where a place lies in the city's outline (a rounded slab, Tools/shipyard/glide.py, outline).
 *
 * @param q  The place, city lengths from the middle. (in)
 *
 * @return
 *   0 in the middle, 1 on the edge.
 **/
float round_( vec2 q )
{
    vec2 a = pow( abs( q ) / vHalf, vec2( 3.4 ) );
    return pow( a.x + a.y, 1.0 / 3.4 );
}

/**  The city as a drawing: its streets as lines of light, its gardens or, from below, the bare dark leaf.
 *
 * @param q      The place, city lengths from the middle. (in)
 * @param green  The upper side, with the gardens. (in)
 * @param foot   Width of a pixel there, city lengths. (in)
 * @param tone   The colour of the light. (in)
 *
 * @return
 *   Its colour; the lines shine by themselves.
 **/
vec3 plan( vec2 q, bool green, float foot, vec3 tone )
{
    float e = round_( q ), much = bandAt( clamp( e, 0.0, 1.0 ) );
    float f1 = fbm( vec3( q * 26.0, 3.0 ), foot * 26.0 ), f2 = fbm( vec3( q * 140.0, 5.0 ), foot * 140.0 );
    vec3  c = green ? mix( vec3( 0.10, 0.20, 0.07 ), vec3( 0.34, 0.30, 0.14 ), smoothstep( 0.42, 0.60, f1 ) )
                          * ( 0.6 + 0.8 * f2 )
                    : mix( vec3( 0.040, 0.050, 0.085 ), vec3( 0.075, 0.080, 0.120 ), f1 ) * ( 0.7 + 0.6 * f2 );
    // Ring streets, cross streets, and the footprints of the towers.
    float w = 0.0007, soft = w + foot, thin = w / soft, r = abs( fract( e * 9.0 ) - 0.5 ) / 9.0 * vHalf.x, s = 1.0;
    vec2  g = q * 44.0, i = floor( g );
    vec2  h = abs( fract( g ) - 0.5 );
    s = min( hash13( vec3( i.x, floor( i.y / 3.0 ), 1.0 ) ) > 0.35 ? ( 0.5 - h.x ) / 44.0 : 1.0,
             hash13( vec3( floor( i.x / 3.0 ), i.y, 2.0 ) ) > 0.35 ? ( 0.5 - h.y ) / 44.0 : 1.0 );
    float big = hash13( vec3( i, 7.0 ) ),
          ring = big > 0.72 ? abs( length( h ) - 0.16 - 0.16 * fract( big * 17.0 ) ) / 44.0 : 1.0;
    float line_ = 1.1 * exp( -r * r / ( soft * soft ) ) + 0.55 * exp( -s * s / ( soft * soft ) )
                  + 0.9 * exp( -ring * ring / ( soft * soft ) );
    return c + tone * line_ * ( 0.25 + 0.75 * thin ) * ( green ? 0.55 : 0.95 ) * ( 0.35 + 1.3 * much ) * step( e, 1.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float dist = length( vPos );
    vec3  dir = vPos / max( dist, 1e-4 ), v = -dir;
    float px = clamp( length( fwidth( dir ) ), 1e-4, 0.01 );
    vec3  cold, warm = skyColours( tintP, cold ), col, Sun = normalize( vec3( -0.55, 0.62, -0.42 ) );
    vec3  crease = mix( warm, vec3( 1.0, 0.92, 0.80 ), 0.45 );
    float p = folding();
    if ( vPart < 0.5 )
    {
        col = calmed( nebula( dir, warm, cold, px ) * ( 0.62 + 0.26 * audioSwell ) );
        if ( p >= 0.0 && p < float( Folds + 1 ) )
        {
            // The leaf as it is now: a rectangle about mid, and one fold under way.
            int  now = min( int( p ), Folds );
            vec2 half_ = vHalf, mid = vec2( 0.0 ), to;
            vec2 folds[Folds]; // which way each crease runs (0 across the width), and where it lies
            for ( int i = 0; i < now; ++i )
            {
                int k = half_.x > half_.y ? 0 : 1;
                folds[i] = vec2( float( k ), mid[k] );
                half_[k] *= 0.5;
                mid[k] -= half_[k];
            }
            int   k = half_.x > half_.y ? 0 : 1, o = 1 - k;
            float f = now < Folds ? smoothstep( 0.04, 0.92, p - float( now ) ) : 0.0, a = 3.14159265 * f,
                  gone = smoothstep( float( Folds ), float( Folds ) + 0.92, p );
            to = mid;
            to[k] -= 0.5 * half_[k];
            float grow = Size * sizeP * exp2( 0.36 * ( float( now ) + f ) ) * ( 1.0 - gone );
            mat3  M = lies();
            vec2  c = mix( mid, to, f );
            // The ray in the leaf's own frame.
            vec3  e = ( vec3( 0.0 ) - Place ) * M / max( grow, 1e-3 ) + vec3( c.x, 0.0, c.y ), d = dir * M;
            float foot = px * length( Place ) / max( grow, 1e-3 ), best = 1e6;
            for ( int i = 0; i < 2; ++i ) // the half that lies, the half that comes over
            {
                float ca = i == 0 ? 1.0 : cos( a ), sa = i == 0 ? 0.0 : sin( a ),
                      ek = k == 0 ? e.x - mid.x : e.z - mid.y, dk = k == 0 ? d.x : d.z;
                float lift = i == 0 ? 0.0 : 0.0012 * f, dn = d.y * ca - dk * sa,
                      s = -( ( e.y - lift ) * ca - ek * sa ) / ( abs( dn ) < 1e-5 ? 1e-5 : dn );
                float x = ( ek + dk * s ) * ca + ( e.y - lift + d.y * s ) * sa; // along the half, from the crease
                vec2  q;
                q[k] = mid[k] + x;
                q[o] = k == 0 ? e.z + d.z * s : e.x + d.x * s;
                if ( s <= 0.0 || s > best + 1e-4 || ( now < Folds && ( i == 0 ? x > 0.0 : x < 0.0 ) )
                     || ( now == Folds && i == 1 ) || abs( q[k] - mid[k] ) > half_[k]
                     || abs( q[o] - mid[o] ) > half_[o] )
                    continue;
                bool top = dn < 0.0;
                vec2 in_ = q, seen = q;
                for ( int j = now - 1; j >= 0; --j ) // through all its layers: is there anything of the city at this
                                                     // place?
                {
                    int   m = int( folds[j].x + 0.5 );
                    float r = 2.0 * folds[j].y - in_[m];
                    if ( abs( r ) < abs( in_[m] ) )
                        in_[m] = r;
                }
                if ( now > 0 && top ) // what one sees from above came over with the last fold
                {
                    int m = int( folds[now - 1].x + 0.5 );
                    seen[m] = 2.0 * folds[now - 1].y - seen[m];
                }
                float there = round_( in_ ), cover = smoothstep( 1.0 + foot * 3.0, 1.0, there );
                if ( cover <= 0.0 )
                    continue;
                best = s;
                vec3 n = M * ( k == 0 ? vec3( -sa, ca, 0.0 ) : vec3( 0.0, ca, -sa ) ) * ( top ? 1.0 : -1.0 );
                vec3 leaf = plan( seen, now == 0 && top, foot / max( abs( dn ), 0.15 ), crease );
                leaf = leaf * ( 0.45 + 0.9 * max( dot( n, Sun ), 0.0 ) ) + 0.10 * cold * pow( 1.0 - abs( dn ), 3.0 );
                // Light along the crease that is being made, along the old ones, and round the edge.
                vec2  b = half_ - abs( q - mid );
                float line_ = foot * 1.2 + 0.0012, old = now > 0 ? min( b.x, b.y ) : 1.0;
                leaf += crease * ( 0.75 * exp( -old / line_ ) + 0.6 * exp( -max( 1.0 - there, 0.0 ) * 0.25 / line_ ) );
                leaf += crease * ( 0.6 + 1.0 * audioSwell ) * 4.0 * f * ( 1.0 - f )
                        * ( 1.3 * exp( -abs( x ) / ( 2.0 * line_ ) )
                            + 0.35 * exp( -abs( x ) * 22.0 / half_[k] * 0.25 ) );
                col = mix( col, leaf + crease * 1.4 * gone * gone, cover );
            }
        }
    }
    else
    {
        Skin  k = skin( texMeshMaterial, texMeshMaterialLayers );
        float band = onSheet( vec4( 1536.0, 384.0, 768.0, 384.0 ) );
        col = k.base * ( cold * 0.22 + warm * 0.12 + 0.07 ) * ( 0.3 + 1.2 * k.shade );
        col += lit( k, v, Sun, vec3( 1.0, 0.95, 0.87 ) * 2.3 );
        col += lit( k, v, normalize( vec3( 0.6, 0.2, -0.8 ) ), mix( cold, vec3( 0.55, 0.62, 0.78 ), 0.5 ) * 0.9 );
        col += k.lamps * organ( vLocal.zxy * vec3( 1.0, 0.6, 0.0 ), 20.0 ) * 1.05 * ( 1.0 - 0.45 * band );
        // The drawing comes through while the towers sink.
        float foot = px * dist / ( Size * sizeP ), there = round_( vLocal.xz ), drawn = smoothstep( 0.35, 0.96, vSunk );
        vec3  n = lies()[1],
              leaf = plan( vLocal.xz, true, foot * 1.5, crease ) * ( 0.45 + 0.9 * max( dot( n, Sun ), 0.0 ) );
        leaf += crease * 0.6 * exp( -max( 1.0 - there, 0.0 ) * 0.25 / ( foot * 1.2 + 0.0012 ) );
        col = mix( col, leaf, drawn );
    }
    // The last of it: a star that flares once, softly, and goes out.
    float flare = smoothstep( 0.85, 0.925, sceneProgress ) * smoothstep( 0.970, 0.930, sceneProgress ),
          a = acos( clamp( dot( dir, normalize( Place ) ), -1.0, 1.0 ) );
    col += crease * flare * ( 0.9 * exp( -a * 70.0 ) + 0.16 * exp( -a * 9.0 ) );
    fragColor = vec4( max( col, 0.0 ), 1.0 );
}
