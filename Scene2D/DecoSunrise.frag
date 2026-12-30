#version 330 core
/*****************************************************************************\
 *                              DecoSunrise.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Hills and valleys of suns in lacquer, chrome and mother-of-pearl: they come up from far away as small as
 *  buttons, ride over a long swell that runs through the whole land, roll past each other to the left and to the
 *  right, grow to giants as high as half the picture and sink away in front.
 *
 *  Why it works: the rows stand at distances that shrink by the same factor from row to row, and so do the suns;
 *  when the way
 *  forward has gone on by one row, the picture is the same again.  So it never ends, and there are always tiny,
 *  middle and
 *  giant suns in it.  Every sun is a whole wheel, rolling on the row before it; just its upper part is seen.  Who
 *  stands
 *  before whom is fixed for ever: the nearer row, and in a row the larger wheel.  No row stays a line: a swell, one
 *  long wave in the
 *  measure in which all rows are alike, lifts and sinks the wheels, so that they gather to hills with a lit and a
 *  shaded side; colours
 *  go in drifts over many wheels, not by the row.
 *
 *  The music: the beat's energy brings the rows nearer, rolls the wheels and drives the long wave (integrated); the
 *  swell lets every sun
 *  rise a little higher in its turn; the slow bass rounds their bodies.
 *
 *  Knobs: sizeP how closely the rows stand, raysP how many rays, plainP how many suns stay plain, schemeP the
 *  palette.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;      ///< Seconds since this scene was activated.
uniform float sceneAdvance;   ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue; ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                              ///< 0..1 level.
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioBassSlow;  ///< The low band over about a second, 0..1: geometry may follow it (rule V7d).

uniform float sizeP;   ///< Size knob, 0..1.
uniform float raysP;   ///< Rays knob, 0..1.
uniform float plainP;  ///< Plain knob, 0..1.
uniform float schemeP; ///< Scheme knob, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

// ---- shared building blocks (texture pool, noise, shapes) ----
/**  Pseudo-random number 0..1 from a float.
 *
 * @param n  The input value. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash11( float n )
{
    return fract( sin( n * 127.1 ) * 43758.5453 );
}
/**  Pseudo-random number 0..1 from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash21( vec2 p )
{
    vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.x + p3.y ) * p3.z );
}
/**  Pseudo-random 2D vector (each 0..1) from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   Two pseudo-random numbers 0..1.
 **/
vec2 hash22( vec2 p )
{
    vec3 p3 = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.xx + p3.yz ) * p3.zy );
}
/**  Mirror-repeat in the shader (the engine's textures mirror, the editor's repeat -- doing it here makes both
 * identical).
 *
 * @param uv  The coordinate, any range. (in)
 *
 * @return
 *   The coordinate mirror-repeated into 0..1.
 *
 * Identity inside [0,1].
 **/
vec2 mirrorUV( vec2 uv )
{
    return 1.0 - abs( fract( uv * 0.5 ) * 2.0 - 1.0 );
}
/**  The photo at a mip level: lod 0 is full detail, ~4 a soft field, ~7 broad masses.
 *
 * @param uv   Coordinate in the photo (mirror-repeated outside 0..1). (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The cross-faded photo colour (RGB).
 **/
vec3 imgLod( vec2 uv, float lod )
{
    uv = mirrorUV( uv );
    return ( interpolation * textureLod( tex0, uv, lod ) + ( 1.0 - interpolation ) * textureLod( tex1, uv, lod ) ).rgb;
}
/**  Luminance of a colour (Rec. 601 weights).
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The luminance.
 **/
float luma( vec3 c )
{
    return dot( c, vec3( 0.299, 0.587, 0.114 ) );
}
/**  2D rotation matrix.
 *
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The rotation matrix.
 **/
mat2 rot2( float a )
{
    float c = cos( a ), s = sin( a );
    return mat2( c, -s, s, c );
}
/**  Centred coordinates: y in -0.5..0.5, x scaled by the aspect.
 *
 * @return
 *   The pixel's centred coordinate (y in -0.5..0.5, x scaled by the aspect).
 **/
vec2 screenP()
{
    return ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( resolution.x / resolution.y, 1.0 );
}
// ---- materials and palettes (29.12.2026) ----
/**  One colour of the scene's palette.
 *
 * @param role  0 the dark ground, 1 the main colour, 2 the second (always of another hue than the main one, so that
 *              no picture is of one colour), 3 the accent (use little of it), 4 the light one; between two whole
 *              numbers their mixture. (in)
 *
 * @return
 *   The colour, linear enough to be multiplied by a light.
 *
 * Fifteen palettes of five colours each, made to go together; the knob schemeP chooses one for as long as the scene
 * runs.  The harmony turns all of them a little (at most 0.016 of the circle).
 **/
vec3 palOf( float role )
{
    const vec3 P[75] = vec3[75](
        vec3( 0.02, 0.04, 0.10 ), vec3( 0.05, 0.22, 0.52 ), vec3( 0.86, 0.62, 0.22 ), vec3( 0.80, 0.16, 0.12 ),
        vec3( 0.96, 0.90, 0.76 ), vec3( 0.03, 0.09, 0.10 ), vec3( 0.02, 0.45, 0.47 ), vec3( 0.95, 0.42, 0.30 ),
        vec3( 0.99, 0.78, 0.30 ), vec3( 0.97, 0.93, 0.84 ), vec3( 0.07, 0.02, 0.12 ), vec3( 0.32, 0.08, 0.50 ),
        vec3( 0.88, 0.16, 0.46 ), vec3( 1.00, 0.68, 0.20 ), vec3( 0.98, 0.86, 0.80 ), vec3( 0.06, 0.03, 0.03 ),
        vec3( 0.62, 0.13, 0.08 ), vec3( 0.10, 0.56, 0.60 ), vec3( 0.97, 0.55, 0.18 ), vec3( 0.97, 0.90, 0.76 ),
        vec3( 0.02, 0.04, 0.09 ), vec3( 0.01, 0.40, 0.36 ), vec3( 0.58, 0.24, 0.82 ), vec3( 1.00, 0.70, 0.34 ),
        vec3( 0.96, 0.95, 0.86 ), vec3( 0.03, 0.03, 0.10 ), vec3( 0.10, 0.14, 0.46 ), vec3( 0.96, 0.26, 0.12 ),
        vec3( 0.12, 0.70, 0.72 ), vec3( 0.97, 0.96, 0.92 ), vec3( 0.04, 0.03, 0.12 ), vec3( 0.14, 0.17, 0.62 ),
        vec3( 0.98, 0.44, 0.62 ), vec3( 0.18, 0.66, 0.86 ), vec3( 0.92, 0.95, 1.00 ), vec3( 0.10, 0.03, 0.04 ),
        vec3( 0.58, 0.05, 0.14 ), vec3( 0.13, 0.30, 0.42 ), vec3( 0.93, 0.55, 0.50 ), vec3( 0.98, 0.90, 0.84 ),
        vec3( 0.07, 0.02, 0.05 ), vec3( 0.66, 0.16, 0.24 ), vec3( 0.28, 0.68, 0.70 ), vec3( 1.00, 0.78, 0.26 ),
        vec3( 0.97, 0.94, 0.88 ), vec3( 0.02, 0.05, 0.14 ), vec3( 0.10, 0.36, 0.66 ), vec3( 0.98, 0.56, 0.18 ),
        vec3( 0.99, 0.84, 0.40 ), vec3( 0.90, 0.95, 0.96 ), vec3( 0.06, 0.02, 0.07 ), vec3( 0.46, 0.10, 0.34 ),
        vec3( 0.24, 0.62, 0.60 ), vec3( 0.98, 0.76, 0.34 ), vec3( 0.95, 0.90, 0.92 ), vec3( 0.04, 0.02, 0.09 ),
        vec3( 0.22, 0.15, 0.48 ), vec3( 0.95, 0.68, 0.24 ), vec3( 0.14, 0.72, 0.70 ), vec3( 0.98, 0.94, 0.86 ),
        vec3( 0.02, 0.08, 0.12 ), vec3( 0.08, 0.42, 0.56 ), vec3( 0.96, 0.36, 0.22 ), vec3( 0.62, 0.86, 0.80 ),
        vec3( 0.96, 0.98, 0.94 ), vec3( 0.01, 0.06, 0.06 ), vec3( 0.02, 0.37, 0.29 ), vec3( 0.97, 0.68, 0.24 ),
        vec3( 0.18, 0.36, 0.92 ), vec3( 0.98, 0.95, 0.84 ), vec3( 0.03, 0.05, 0.08 ), vec3( 0.09, 0.37, 0.50 ),
        vec3( 0.90, 0.48, 0.22 ), vec3( 0.46, 0.82, 0.96 ), vec3( 0.95, 0.92, 0.86 ) );
    int   s = clamp( int( schemeP * 14.999 ), 0, 14 ) * 5;
    float r = clamp( role, 0.0, 3.9999 );
    int   k = int( r );
    vec3  c = mix( P[s + k], P[s + k + 1], r - float( k ) );
    // the harmony's turn: round the grey axis, small, so that the palette stays itself
    float a = 0.10 * sin( hueP ), ca = cos( a ), sa = sin( a );
    vec3  g = vec3( 0.57735027 );
    return max( c * ca + cross( g, c ) * sa + g * dot( g, c ) * ( 1.0 - ca ), 0.0 );
}

/**  A base colour drawn through with the photo: its light and shade as a calm grain, a breath of its hues; clean
 * where richOf() makes blotches.
 *
 * @param base  The material's colour. (in)
 * @param uv    The place in the photo: give every piece its own, carried along with it. (in)
 * @param lod   The level: 2 fine drawing, 4 soft clouds. (in)
 * @param k     How much of it, 0..1: 0.3 a finish, 0.6 a figured stone. (in)
 *
 * @return
 *   The colour.
 **/
vec3 matGrain( vec3 base, vec2 uv, float lod, float k )
{
    vec3  c = mix( imgLod( uv, lod ), imgLod( uv, lod + 2.0 ), 0.4 );
    float l = luma( c ), m = max( luma( imgLod( vec2( 0.5 ), 9.0 ) ), 0.05 );
    float x = ( l - m ) / ( l + m ); // -1..1, 0 at the photo's mean
    vec3  hue = c / max( l, 0.03 );
    return base * ( 1.0 + 1.1 * k * x ) * mix( vec3( 1.0 ), clamp( hue, 0.4, 1.8 ), 0.45 * k );
}

/**  The normal of a surface seen from above.
 *
 * @param slope  How it rises to the right and upward. (in)
 *
 * @return
 *   The normal, z toward the viewer.
 **/
vec3 matNormal( vec2 slope )
{
    return normalize( vec3( -slope, 1.0 ) );
}

/**  How steeply a rounded edge falls: the slope toward an edge at the distance d, 0 beyond the width.
 *
 * @param d  The distance to the edge, positive inside. (in)
 * @param w  The rounding's width. (in)
 *
 * @return
 *   The slope, 0..2.5.
 *
 * Times the way away from the edge it gives matNormal() its slope.
 **/
float matRound( float d, float w )
{
    float x = 1.0 - clamp( d / max( w, 1e-4 ), 0.0, 1.0 );
    return min( x / sqrt( max( 1.0 - x * x, 0.13 ) ), 2.5 );
}

/**  What a shining surface reflects: a room of the photo's own soft light and two long windows, upper left and right.
 *
 * @param n      The normal. (in)
 * @param rough  0 a mirror, 1 a dull sheen. (in)
 *
 * @return
 *   The light.
 **/
vec3 matRoom( vec3 n, float rough )
{
    vec3 r = reflect( vec3( 0.0, 0.0, -1.0 ), n );
    vec3 c = imgLod( 0.5 + 0.42 * r.xy, 5.5 + 1.5 * rough );
    c = mix( vec3( luma( c ) ), c, 0.65 ); // a passing red patch must not tint every white
    float up = 0.5 + 0.5 * dot( r.xy, vec2( -0.5, 0.86 ) );
    vec2  q = rot2( 0.42 ) * r.xy;
    float w = 0.05 + 0.3 * rough;
    float win = smoothstep( 0.15 + w, 0.15 - w * 0.5, abs( q.x + 0.42 ) )
                * smoothstep( 0.62 + w, 0.62 - w, abs( q.y - 0.22 ) );
    float low = smoothstep( 0.07 + w, 0.07 - w * 0.5, abs( q.x - 0.66 ) )
                * smoothstep( 0.5 + w, 0.5 - w, abs( q.y + 0.1 ) );
    return c * ( 0.25 + 0.6 * up ) + vec3( 1.0, 0.97, 0.92 ) * ( 1.5 * win + 0.45 * low ) / ( 1.0 + 1.6 * rough );
}

/**  Lacquer, glaze, polished stone: the colour under a clear shining coat.
 *
 * @param base   The colour. (in)
 * @param n      The normal. (in)
 * @param rough  0 lacquer, 0.4 china, 1 matt paint. (in)
 *
 * @return
 *   The lit colour.
 **/
vec3 matGloss( vec3 base, vec3 n, float rough )
{
    float dif = max( dot( n, normalize( vec3( -0.45, 0.6, 0.75 ) ) ), 0.0 );
    float f = 0.16 + 0.84 * pow( 1.0 - clamp( n.z, 0.0, 1.0 ), 3.0 );
    return base * ( 0.30 + 1.05 * dif ) + matRoom( n, rough ) * f * ( 1.0 - 0.75 * rough ) * 1.5;
}

/**  Metal: only the room's light, in the metal's colour.
 *
 * @param tint   The metal's colour: palOf(4) silver, (1.0, 0.76, 0.36) gold, (0.95, 0.55, 0.38) copper. (in)
 * @param n      The normal. (in)
 * @param rough  0 polished, 1 brushed. (in)
 *
 * @return
 *   The lit colour.
 **/
vec3 matMetal( vec3 tint, vec3 n, float rough )
{
    vec3 room = matRoom( n, rough );
    return tint * ( 0.10 + 0.8 * room + 0.35 * vec3( luma( room ) ) );
}

/**  The colours of a thin film (soap, nacre, beetle, tempered steel).
 *
 * @param path  The film's thickness times the view's cosine, in turns of green light: 0.8..3 is colourful. (in)
 *
 * @return
 *   The colour, mean 0.5.
 **/
vec3 matFilm( float path )
{
    return 0.5 - 0.5 * cos( 6.2831853 * path * vec3( 0.84, 1.0, 1.2 ) );
}

/**  A pale thing's shade takes the colour of what stands round it: ivory lit, blue or rose where the lamp does not
 * reach, never the grey of a dirty white.
 *
 * @param col  The lit colour. (in)
 *
 * @return
 *   The colour.
 *
 * And the shade of gold and yellow goes to orange and copper, as a painter has it, not to a muddy olive.  Other colours
 * and full light are left as they are.
 **/
vec3 matShade( vec3 col )
{
    float hi = max( col.r, max( col.g, col.b ) ),
          pale = 1.0 - smoothstep( 0.14, 0.40, ( hi - min( col.r, min( col.g, col.b ) ) ) / max( hi, 1e-3 ) );
    vec3  round1 = palOf( 1.0 );
    float gold = smoothstep( 0.52, 0.68, col.g / max( col.r, 1e-3 ) )
                 * ( 1.0 - smoothstep( 0.98, 1.10, col.g / max( col.r, 1e-3 ) ) )
                 * smoothstep( 0.30, 0.60, ( col.r - col.b ) / max( col.r, 1e-3 ) );
    col *= mix( vec3( 1.0 ), vec3( 1.10, 0.80, 0.86 ), gold * ( 1.0 - smoothstep( 0.22, 0.78, hi ) ) );
    return col
           * mix( vec3( 1.0 ), min( round1 / max( luma( round1 ), 0.02 ), 2.6 ),
                  0.34 * pale * smoothstep( 0.02, 0.16, hi ) * ( 1.0 - smoothstep( 0.42, 0.82, hi ) ) );
}

/**  The last step of a scene of materials: like finish(), but light colours stay light (white comes out at 0.9, not
 * at 0.74).
 *
 * @param col  The picture. (in)
 **/
void matFinish( vec3 col )
{
    vec3 t = matShade( max( col, 0.0 ) * ( 0.94 + 0.1 * audioLevel ) );
    t /= 1.0 + 0.12 * max( t.r, max( t.g, t.b ) );
    float over = max( max( t.r, max( t.g, t.b ) ) - 0.8, 0.0 );
    t = mix( t, vec3( luma( t ) ), 0.35 * over / ( 0.3 + over ) );
    fragColor = vec4( clamp( t / ( 1.0 + 0.4 * over ), 0.0, 1.0 ), 1.0 );
}

const float  Tau = 6.2831853; ///< A turn.
uniform vec3 startSeed;       ///< Three random numbers of this appearance.
const float  Wide = 0.80;     ///< From wheel to wheel in a row, in the row's own measure.

/**  A wheel's radius and how far it has risen, in its row's measure.
 *
 * @param i  Its number in the row; the even ones are the large ones and stand in front. (in)
 * @param k  The row's number. (in)
 * @param t  The clock. (in)
 *
 * @return
 *   The radius, the rise.
 **/
vec2 wheelOf( float i, float k, float t )
{
    vec2  h = hash22( vec2( mod( i, 128.0 ), mod( k, 128.0 ) ) + 5.0 );
    float big = mod( i, 2.0 ) < 0.5 ? 1.0 : 0.0;
    return vec2( mix( 0.44, 0.575, big ) + 0.080 * ( h.x - 0.5 ),
                 ( 0.030 + 0.035 * clamp( audioSwell, 0.0, 1.0 ) )
                     * sin( 0.35 * t * ( 0.8 + 0.4 * h.x ) + Tau * h.y ) );
}

/**  The long swell of the land: hills and valleys that run through all rows.
 *
 * @param x   Sideways, in the row's own measure. (in)
 * @param l   The logarithm of the row's measure: the way into the depth. (in)
 * @param t   The clock. (in)
 * @param up  How steeply it rises to the right there. (out)
 *
 * @return
 *   How far a wheel stands above its row's line; -0.40 to 0.10, so that no wheel ever outgrows the first row that
 *   is asked.
 **/
float swellOf( float x, float l, float t, out float up )
{
    float a = 0.95 * x + 1.50 * l - 0.42 * t, b = 0.52 * x - 0.85 * l + 0.23 * t + 2.0;
    up = 0.155 * 0.95 * cos( a ) + 0.095 * 0.52 * cos( b );
    return -0.15 + 0.155 * sin( a ) + 0.095 * sin( b );
}

/**  The way the wheels of a row have rolled, in steps from wheel to wheel.
 *
 * @param k  The row's number. (in)
 * @param t  The clock. (in)
 *
 * @return
 *   The way, growing to the right in even rows.
 **/
float rolled( float k, float t )
{
    float h = hash11( mod( k, 128.0 ) + 3.0 );
    return ( mod( k, 2.0 ) < 0.5 ? 1.0 : -1.0 ) * ( 0.085 + 0.040 * h ) * t + 17.0 * h;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float       t = 0.45 * sceneTime + 0.85 * audioAdvance, step1 = mix( 0.36, 0.43, sizeP ),
                way = 0.165 * t + 50.0 * startSeed.y;
    float       tilt = 0.07 * sin( 0.023 * sceneTime + 0.7 );
    vec2        p = rot2( tilt ) * screenP();
    const float Far = 0.655; // the line where all rows would vanish, above the picture
    float       D = Far - p.y, px1 = 1.0 / resolution.y, x0 = 0.35 * sin( 0.017 * sceneTime + Tau * startSeed.x );
    float       k0 = ceil( way - log( D / 0.20 ) / step1 ), shade = 1.0, k = k0, i = 0.0, s = 1.0, R = 0.5, turn = 0.0;
    vec2        q = vec2( 0.0, 0.3 );
    float       slant = 0.0; // how the land rises where the wheel stands
    // from the nearest row backward: the first wheel over the place is seen, those before it shade it
    for ( int j = 0; j < 9; ++j )
    {
        float kj = k0 + float( j ), sj = exp( step1 * ( way - kj ) ), go = rolled( kj, t ),
              xr = ( p.x - x0 ) / ( sj * Wide ) - go, i1 = floor( xr + 0.5 );
        float i2 = i1 + ( xr > i1 ? 1.0 : -1.0 ), hide = 1e3;
        if ( mod( i1, 2.0 ) > 0.5 )
        {
            float a = i1;
            i1 = i2;
            i2 = a;
        } // the large one first
        bool hit = false;
        for ( int m = 0; m < 2 && !hit; ++m )
        {
            float im = m == 0 ? i1 : i2;
            float up;
            vec2  w = wheelOf( im, kj, t );
            w.y += swellOf( ( im + go ) * Wide, step1 * ( way - kj ), t, up );
            vec2  v = vec2( ( xr - im ) * Wide, 1.0 - w.y - D / sj ); // upward from the middle, in the row's measure
            float d = length( v ) - w.x;
            if ( d < 0.0 )
            {
                hit = true;
                q = v;
                R = w.x;
                i = im;
                s = sj;
                k = kj;
                turn = go * Wide / w.x;
                slant = up;
            }
            else
            {
                // the shade on what lies behind: narrow where they touch, wide on the side away from the lamp
                float near1 = smoothstep( 0.0, 0.05, d ),
                      soft = smoothstep( -0.02, 0.17, length( v - vec2( 0.05, -0.03 ) ) - w.x );
                shade *= mix( 0.55, 1.0, soft ) * mix( 0.70, 1.0, near1 );
            }
        }
        if ( hit )
            break;
    }
    float unit = R * s, px = px1 / unit, r = length( q ) / R, a = atan( q.x, q.y ) - turn,
          big = mod( i, 2.0 ) < 0.5 ? 1.0 : 0.0;
    vec2  o = q / max( length( q ), 1e-5 ), side = vec2( o.y, -o.x ); // outward, and the way of a growing angle
    mat2  back = rot2( -tilt );
    vec3  h = vec3( hash22( vec2( mod( i, 128.0 ), mod( k, 128.0 ) ) + 21.0 ),
                    hash21( vec2( mod( k, 128.0 ), mod( i, 128.0 ) ) + 3.0 ) );
    // colour goes in drifts over many wheels, with a stray one here and there
    float fam = sin( 0.62 * i + 0.95 * k ) + 0.55 * sin( 0.37 * k - 0.29 * i + 1.0 ) + 1.1 * ( h.z - 0.5 ) > 0.0 ? 0.0
                                                                                                                 : 1.0;
    vec3  A = palOf( fam < 0.5 ? 1.0 : 2.0 ), B = palOf( fam < 0.5 ? 2.0 : 1.0 ), light = 0.92 * palOf( 4.0 ),
          hot = palOf( 3.0 );
    A *= clamp( 0.16 / max( luma( A ), 0.01 ), 1.0, 1.7 );
    B *= clamp( 0.16 / max( luma( B ), 0.01 ), 1.0, 1.7 );
    vec3  chrome = mix( vec3( 0.90, 0.93, 1.0 ), palOf( 4.0 ), 0.4 );
    float lift = 0.75 + 0.55 * clamp( audioBassSlow, 0.0, 1.0 ),
          rays = 4.0 * floor( mix( 5.0, 8.0, raysP ) + 0.5 ) * ( big > 0.5 ? 1.0 : 0.5 );
    // four kinds of face: a shell of scales, rays, stair, star; inside a plain round moulding and a chrome hoop
    float kind = h.x < 0.14 + 0.20 * plainP ? 0.0 : h.x < 0.58 ? 1.0
                                                : h.x < 0.75   ? 2.0
                                                               : 3.0,
          edge1 = big > 0.5 ? 0.80 : 0.76;
    vec3  col, base;
    vec2  slope;
    float metal = 0.0, cut = 1.0, glow = 0.0;
    if ( r > edge1 )
    {
        // the moulding: a broad plain roll of lacquer, then the hoop
        const float Hoop = 0.955;
        if ( r < Hoop )
        {
            float y = ( r - edge1 ) / ( Hoop - edge1 );
            base = kind < 0.5 ? B : kind < 1.5 || kind > 2.5 ? A
                                                             : A * 0.55;
            if ( h.y < 0.11 )
                base = hot * 0.85; // the rare third colour
            slope = o * -( 2.0 * y - 1.0 ) * 1.05 * lift;
            cut = smoothstep( 0.0, 0.10, min( y, 1.0 - y ) );
        }
        else
        {
            float y = ( r - Hoop ) / ( 1.0 - Hoop );
            base = chrome;
            metal = 1.0;
            slope = o * -( 2.0 * y - 1.0 ) * mix( 0.4, 1.4, smoothstep( 2.0, 6.0, ( 1.0 - Hoop ) / px ) );
            cut = mix( 0.55, 1.0, smoothstep( 0.0, 0.25, min( y, 1.0 - y ) ) );
        }
    }
    else if ( kind < 0.5 )
    {
        // a shell of enamelled scales: they are born at the boss, grow, travel outward and slip under the moulding; the
        // inner lie on the outer
        float y = r / edge1, N = big > 0.5 ? 14.0 : 10.0, tier = Tau / N, T = log( max( y, 0.02 ) ) / tier - 0.17 * t,
              m = floor( T ), f = T - m, pt = px / ( tier * r );
        float x = 2.0 * fract( a / tier + 0.5 * mod( m, 2.0 ) ) - 1.0, round1 = sqrt( max( 1.0 - x * x, 0.0 ) ),
              e = 0.42 + 0.58 * round1 - f, low = 1.0;
        if ( e < 0.0 )
        {
            // past its end the next one is seen, in its shade
            low = mix( 0.42, 1.0, smoothstep( 0.0, 0.42, -e ) );
            m += 1.0;
            f -= 1.0;
            x = 2.0 * fract( a / tier + 0.5 * mod( m, 2.0 ) ) - 1.0;
            round1 = sqrt( max( 1.0 - x * x, 0.0 ) );
            e = 0.42 + 0.58 * round1 - f;
        }
        else
        {
            // the scale before it may have ended just short of here: its shade goes on
            float xu = 2.0 * fract( a / tier + 0.5 * mod( m + 1.0, 2.0 ) ) - 1.0,
                  ru = sqrt( max( 1.0 - xu * xu, 0.0 ) );
            low = mix( 0.42, 1.0, smoothstep( 0.0, 0.42, f + 0.58 - 0.58 * ru ) );
        }
        vec2  gone = o + side * 1.16 * x / max( round1, 0.2 ); // the way to its edge
        float lg = length( gone ), d = e / lg, clear1 = smoothstep( 0.20, 0.06, pt ),
              lip = smoothstep( 0.13 + pt, 0.13 - pt, d ) * smoothstep( 0.50, 0.32, e );
        vec3  skin = mod( m, 2.0 ) < 0.5 ? A : mix( A, light, 0.42 );
        base = mix( mix( A, light, 0.15 ), mix( skin, mod( m, 2.0 ) < 0.5 ? light : hot, lip ), clear1 );
        slope = ( side * -x * 0.70 + o * 0.20 - gone / lg * 1.15 * smoothstep( 0.24, 0.0, d ) ) * lift * clear1
                - o * 0.45 * y * y;
        cut = mix( 1.0,
                   low * mix( 0.45, 1.0, smoothstep( 0.0, 0.03 + 1.5 * pt, d ) )
                       * mix( 1.0, 0.70, smoothstep( 0.045, 0.0, abs( d - 0.15 ) ) ),
                   clear1 )
              * smoothstep( 0.0, 0.07, 1.0 - y ) * 1.12;
        // the boss they come from
        float yb = y / 0.20, in1 = smoothstep( 1.0 + 5.0 * px, 1.0 - 5.0 * px, yb );
        base = mix( base * mix( 0.45, 1.0, smoothstep( 1.0, 1.5, yb ) ), hot, in1 );
        slope = mix( slope, -o * 1.5 * yb * yb, in1 );
        cut = mix( cut, mix( 0.45, 1.0, smoothstep( 1.0, 0.75, yb ) ), in1 );
    }
    else if ( kind < 1.5 )
    {
        // rays, every one a roof with a ridge; light and dark in turn; a plain boss in the middle
        float sc = Tau / rays, b = a / sc, m = floor( b ), v = b - m - 0.5, sgn = v < 0.0 ? -1.0 : 1.0, len = sc * r;
        base = mod( m, 2.0 ) < 0.5
                   ? light * mix( vec3( 1.0 ), matFilm( 1.3 + 0.8 * r + 0.5 * sin( 2.0 * a + 6.0 * h.z ) ) * 1.8, 0.24 )
                   : B;
        slope = side * -sgn * 0.62 * lift;
        float ridge = abs( v ) * len, valley = ( 0.5 - abs( v ) ) * len;
        // at a ridge the pixel sees both faces: their normals' lights are mixed below
        cut = mix( 0.35, 1.0, smoothstep( 0.0, 1.6 * px, valley ) ) * mix( 0.72, 1.0, smoothstep( 0.0, 0.10, valley ) );
        metal = -0.5 * smoothstep( 1.2 * px, 0.0, ridge );
        cut *= mix( 0.45, 1.0, smoothstep( 0.0, 0.05, edge1 - r ) );
    }
    else if ( kind < 2.5 )
    {
        // a stair that glows more and more toward the middle, like the sky round a rising sun; its steps are born there
        // and run outward
        float y = r / edge1 * 4.0, run = y - 0.24 * t, m = floor( run ), f = run - m, c = mod( m, 4.0 );
        base = c > 2.5 ? A : c > 1.5 ? mix( A, light, 0.35 ) * 1.15
                         : c > 0.5   ? mix( light, hot, 0.28 ) * 1.12
                                     : mix( hot, light, 0.22 ) * 1.20;
        glow = 0.30 * ( 1.0 - 0.25 * y );
        slope = o * -matRound( ( 1.0 - f ) * edge1 / 4.0, 0.075 ) * 0.9 * lift;
        // every other step is reeded, the deeper the larger it stands before us
        float reeds = big > 0.5 ? 48.0 : 32.0, v = 2.0 * fract( reeds * a / Tau ) - 1.0,
              fine = mod( m, 2.0 ) * smoothstep( 0.035, 0.085, unit / 4.0 )
                     * smoothstep( 3.0, 8.0, Tau * r / reeds / px ) * smoothstep( 0.06, 0.16, f )
                     * smoothstep( 0.03, 0.12, 1.0 - f );
        slope -= side * v * 0.95 * fine;
        base *= mix( 1.0, mix( 0.42, 1.06, smoothstep( 1.0, 0.66, abs( v ) ) ), fine );
        cut = mix( 0.40, 1.0, smoothstep( 0.0, 0.055, f * edge1 / 4.0 ) )
              * mix( 0.6, 1.0, smoothstep( 0.0, 1.6 * px, ( 1.0 - f ) * edge1 / 4.0 ) );
    }
    else
    {
        // stars in stars, folded at the points
        float sc = Tau / ( rays * 0.5 ), b = a / sc, v = b - floor( b ) - 0.5, sgn = v < 0.0 ? -1.0 : 1.0, len = sc * r,
              y = r / edge1 + 0.34 * abs( v );
        float gy = length( vec2( 1.0 / edge1, 0.34 / len ) ), e1 = y - 0.50, e2 = y - 0.74, e3 = y - 0.98;
        base = mix( hot, light, smoothstep( -px, px, e1 / gy ) );
        base = mix( base, B, smoothstep( -px, px, e2 / gy ) );
        base = mix( base, A * 0.62, smoothstep( -px, px, e3 / gy ) );
        slope = side * -sgn * 0.52 * lift * smoothstep( px, -px, e3 / gy ) - o * 0.15;
        cut = mix( 0.35, 1.0, smoothstep( 0.0, 0.022, min( min( abs( e1 ), abs( e2 ) ), abs( e3 ) ) / gy ) )
              * mix( 0.70, 1.0, smoothstep( 0.0, 0.08, ( 0.5 - abs( v ) ) * len ) );
        metal = -0.5 * smoothstep( 1.2 * px, 0.0, min( abs( v ), 0.5 - abs( v ) ) * len ) * step( e3, 0.0 );
        cut *= mix( 0.45, 1.0, smoothstep( 0.0, 0.05, edge1 - r ) );
    }
    base = matGrain( base, 0.5 + 0.35 * q + h.xy, 3.4, 0.06 );
    vec3 nn = matNormal( back * ( slope + vec2( 0.0, 0.12 ) ) );
    if ( metal > 0.5 )
        col = matMetal( base, nn, mix( 0.75, 0.18, smoothstep( 3.0, 12.0, 0.045 / px ) ) );
    else
    {
        col = matGloss( base, nn, 0.06 ) * 1.12;
        if ( metal < -0.01 )
            col = mix( col, matGloss( base, matNormal( back * ( -slope + vec2( 0.0, 0.12 ) ) ), 0.06 ) * 1.12, -metal );
    }
    col = ( col + base * glow ) * cut;
    // the wheel's edge, the row before it, and more light at the crest than below
    col *= mix( 0.35, 1.0, smoothstep( 0.0, 1.8 * px, 1.0 - r ) ) * shade
           * mix( 0.86, 1.22, smoothstep( -0.25, 0.85, q.y / R ) ) * ( 1.0 + 1.7 * slant );
    // the middle tones lie low, so that the show's exposure leaves the lights their full strength
    col *= mix( 0.72, 1.0, smoothstep( 0.70, 1.40, luma( col ) ) );
    matFinish( col );
}
