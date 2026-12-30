#version 330 core
/*****************************************************************************\
 *                              PaperLanterns.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Paper lanterns, the kind that is folded flat and opens like a fan: a wedge of coloured tissue comes out of the
 *  heart of every ball, spreads round its axis, sector by sector, and is a whole ball of hundreds of glowing cells
 *  itself when the old one has vanished below it.
 *
 *  Large ones here, small ones there.
 *
 *  Why it works: such a ball is a pile of round leaves glued together at points that alternate from leaf to leaf.
 *  When
 *  it opens, the leaves stand like meridians round the axis and part between the glue points into lens-shaped
 *  cells,
 *  which fill the ball without a gap: where one row of cells is widest, the next one is closed.  Every pixel's look
 *  downward is cut exactly with the ball and with the two covers of the open bundle; the cells are drawn at the
 *  place
 *  that is hit, in their true perspective, and shine from within.  The younger lantern always hangs above the older
 *  one.
 *  No ball is large enough to reach the heart of its neighbour, and while a ball opens it rights itself until its
 *  knot
 *  stands in its midst; there the next one begins, as a knot on a knot, so nothing ever pops up on a stranger's
 *  back.
 *  A bend that keeps angles makes them of unequal size.
 *
 *  The music: the beat's energy opens the lanterns (integrated); the swell makes them glow; the slow bass deepens
 *  the
 *  cells.
 *
 *  Knobs: sizeP how large, leafP how many leaves, leanP how far the axes lean, schemeP the palette.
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
uniform float leafP;   ///< Leaf knob, 0..1.
uniform float leanP;   ///< Lean knob, 0..1.
uniform float schemeP; ///< Scheme knob, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

uniform vec3 startSeed;       ///< Three random numbers of this appearance.
const float  Tau = 6.2831853; ///< A full turn.

/**  More room between light and dark: what is bright stays, what lies in the middle grows deeper and purer.
 *
 * @param c  The lit colour. (in)
 *
 * @return
 *   The same with more contrast.
 *
 * The show's own exposure lifts the whole picture afterwards, so its lights shine instead of standing there grey.
 **/
vec3 richer( vec3 c )
{
    float l = luma( c ), m = 0.5 * ( l + max( c.r, max( c.g, c.b ) ) );
    return max( mix( vec3( l ), c, 1.12 ), 0.0 ) * ( 0.46 + 0.62 * smoothstep( 0.05, 0.95, m ) );
}

/**  Turns a colour round the grey axis, as palOf() does with the harmony.
 *
 * @param c  The colour. (in)
 * @param a  The angle. (in)
 *
 * @return
 *   The turned colour.
 **/
vec3 hueTurn( vec3 c, float a )
{
    float ca = cos( a ), sa = sin( a );
    vec3  g = vec3( 0.57735027 );
    return max( c * ca + cross( g, c ) * sa + g * dot( g, c ) * ( 1.0 - ca ), 0.0 );
}

/**  Takes the glare out of a pale colour: it grows a little deeper and more coloured, so that it stays a colour in
 * the light.
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The colour, deeper where it was pale.
 **/
vec3 deeper( vec3 c )
{
    // palOf() turns its colours a little with the harmony, sometimes quickly; the power would make a leap of it, so the
    // turn is taken out first and put back afterwards
    float turn0 = 0.10 * sin( hueP );
    c = hueTurn( c, -turn0 );
    float k = smoothstep( 0.35, 0.80, luma( c ) );
    return hueTurn( pow( clamp( c, 0.0, 1.0 ), vec3( 1.0 + 2.1 * k ) ) * mix( 1.0, 0.76, k ), turn0 );
}

/**  How large a lantern is.
 *
 * @param age  Its age in generations, 0..2. (in)
 *
 * @return
 *   Its radius.
 **/
float ballAt( float age )
{
    return 0.88 * pow( smoothstep( 0.0, 1.0, age ), 0.62 );
}

/**  How far a lantern has opened.
 *
 * @param age  Its age in generations, 0..2. (in)
 *
 * @return
 *   The bundle's angle, a quarter to a full turn (a little more when it is closed to a ball).
 **/
float spreadAt( float age )
{
    return 1.60 + ( Tau - 1.40 ) * smoothstep( 0.10, 0.90, age );
}

/**  A lantern of one generation.
 *
 * @param g     Its place in the lattice. (in)
 * @param e     0 the present generation, 1 the one before. (in)
 * @param t     The clock. (in)
 * @param age   Its age, 0..2. (out)
 * @param who   Its number. (out)
 * @param born  When it began, in the clock's time. (out)
 *
 * @return
 *   Its middle.
 **/
vec2 lanternAt( vec2 g, int e, float t, out float age, out float who, out float born )
{
    vec2  h = hash22( g + 37.0 );
    float rate = 0.88 + 0.24 * h.x, off = 9.0 * h.y, ph = t * rate + off, num = float( int( floor( ph ) ) - e );
    age = ph - num;
    born = ( num - off ) / rate;
    who = hash21( g + 4.7 * num );
    return g + 0.5 + 0.11 * ( hash22( g + 6.7 ) - 0.5 );
}

/**  How large the knot at a lantern's pole is: all of it when it is born, then a small bead.
 *
 * @param r  The lantern's radius. (in)
 *
 * @return
 *   The knot's radius as a share of the lantern's.
 **/
float knotAt( float r )
{
    return clamp( 0.070 / max( r, 1e-3 ), 0.080, 0.98 );
}

/**  A lantern's own axes in the picture: the first two span the leaves' fan, the third is the axis it opens round.
 *
 * @param who  Its number. (in)
 * @param age  Its age in generations; it rights itself while it opens. (in)
 *
 * @return
 *   The three axes as columns.
 **/
mat3 axesOf( float who, float age )
{
    float az = Tau * fract( who * 7.0 ) + ( who < 0.5 ? 0.05 : -0.05 ) * sceneTime,
          tilt = 0.02
                 + mix( 0.55, 1.00, leanP ) * ( 0.7 + 0.4 * fract( who * 13.0 ) )
                       * ( 1.0 - smoothstep( 0.25, 1.0, age ) );
    vec3  a = vec3( sin( tilt ) * cos( az ), sin( tilt ) * sin( az ), cos( tilt ) ),
          e1 = normalize( cross( vec3( 0.0, 1.0, 0.0 ), a ) );
    return mat3( e1, cross( a, e1 ), a );
}

/**  What a look straight down meets of a lantern.
 *
 * @param q       The place from its middle, its radius 1. (in)
 * @param M       Its axes. (in)
 * @param spread  How far it has opened. (in)
 * @param knot    How large its knot is. (in)
 * @param P       The place that is met, in the picture's axes. (out)
 *
 * @return
 *   0 nothing, 1 the ball's leaves, 2 the first cover, 3 the second cover.
 **/
int meets( vec2 q, mat3 M, float spread, float knot, out vec3 P )
{
    float rr = dot( q, q );
    P = vec3( q, 0.0 );
    if ( rr >= 1.0 )
        return 0;
    float zo = sqrt( 1.0 - rr ), best = -2.0;
    P.z = zo;
    if ( spread >= Tau || length( q - M[2].xy ) < knot )
        return 1;
    vec3  o = P * M; // in the lantern's axes
    float a = atan( o.y, o.x );
    a = a < 0.0 ? a + Tau : a;
    if ( a < spread )
        return 1;
    int what = 0;
    for ( int k = 0; k < 2; ++k )
    {
        // the cover is the half disc in the direction b, bounded by the axis
        float b = k == 0 ? 0.0 : spread;
        vec3  d = M[0] * cos( b ) + M[1] * sin( b ), n = M[1] * cos( b ) - M[0] * sin( b );
        if ( abs( n.z ) < 1e-3 )
            continue;
        vec3 w = vec3( q, -dot( q, n.xy ) / n.z );
        if ( dot( w, w ) < 1.0 && dot( w, d ) > 0.0 && w.z > best )
        {
            best = w.z;
            P = w;
            what = 2 + k;
        }
    }
    return what;
}

/**  How far a place lies outside a lantern's outline, roughly: the disc, or the sector of it that is open.
 *
 * @param q       The place from its middle, its radius 1. (in)
 * @param M       Its axes. (in)
 * @param spread  How far it has opened. (in)
 *
 * @return
 *   The distance, negative inside.
 **/
float outsideOf( vec2 q, mat3 M, float spread )
{
    float d = length( q ) - 1.0;
    if ( spread >= Tau )
        return d;
    // the bundle seen along its axis is a sector; the axis' own lean is taken from the plane through the middle
    vec3  o = vec3( q, -dot( q, M[2].xy ) / max( M[2].z, 0.2 ) ) * M;
    float h = 0.5 * spread, a = atan( o.y, o.x ) - h, r = length( o.xy );
    a = abs( a - Tau * floor( a / Tau + 0.5 ) ) - h;
    float side = a > 1.5707963 ? r : r * sin( max( a, -1.5 ) );
    return max( d, side );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float scale = mix( 1.60, 2.10, sizeP ), t = 0.070 * sceneTime + 0.095 * audioAdvance;
    // a bend that keeps angles: large lanterns here, small ones there
    const float KB = 1.6, AB = 0.34;
    vec2        p = screenP(), s = vec2( KB * p.x + 0.040 * sceneTime + Tau * startSeed.x, KB * p.y );
    float       e1 = exp( s.y ), ch = 0.5 * ( e1 + 1.0 / e1 ), sh = 0.5 * ( e1 - 1.0 / e1 );
    vec2        bent = vec2( 1.0 + AB * cos( s.x ) * ch, -AB * sin( s.x ) * sh );
    p = scale * ( p + AB / KB * vec2( sin( s.x ) * ch, cos( s.x ) * sh ) ) + vec2( 0.020, -0.017 ) * sceneTime;
    float wide = length( bent );
    mat2  back = mat2( bent.x, -bent.y, bent.y, bent.x ) / wide,
          there = mat2( bent.x, bent.y, -bent.y, bent.x ) / wide; // into the picture, and from it
    float px = scale * wide / resolution.y, age, who, born, b_age = 1.0, b_who = 0.0, b_born = -1e5, R = 1.0;
    vec2  base = floor( p );
    vec3  P, b_p = vec3( 0.0, 0.0, 1.0 );
    int   part = 0;
    for ( int j = -2; j <= 2; ++j )
        for ( int i = -2; i <= 2; ++i )
            for ( int e = 0; e < 2; ++e )
            {
                vec2  q = p - lanternAt( base + vec2( i, j ), e, t, age, who, born );
                float r = ballAt( age );
                if ( born < b_born || dot( q, q ) >= 4.0 * r * r )
                    continue;
                mat3 A = axesOf( who, age );
                q += r * A[2].xy; // the knot sits on the site, the ball hangs from it
                if ( dot( q, q ) >= r * r )
                    continue;
                int what = meets( q / r, A, spreadAt( age ), knotAt( r ), P );
                if ( what > 0 )
                {
                    part = what;
                    b_p = P;
                    b_age = age;
                    b_who = who;
                    b_born = born;
                    R = r;
                }
            }
    // the lanterns above throw their shadow
    float dark = 1.0;
    vec2  to_lamp = there * vec2( -0.075, 0.100 );
    for ( int j = -2; j <= 2; ++j )
        for ( int i = -2; i <= 2; ++i )
            for ( int e = 0; e < 2; ++e )
            {
                vec2  q = p - lanternAt( base + vec2( i, j ), e, t, age, who, born );
                float r = ballAt( age );
                if ( born <= b_born + 1e-3 || length( q ) > 2.0 * r + 0.32 )
                    continue;
                mat3  A = axesOf( who, age );
                float strong = smoothstep( 0.0, 0.10, age ),
                      over = outsideOf( ( q + to_lamp ) / r + A[2].xy, A, spreadAt( age ) ) * r;
                dark = min( dark, 1.0 - 0.68 * strong * smoothstep( 0.13, -0.10, over ) );
            }
    mat3  M = axesOf( b_who, b_age );
    float spread = spreadAt( b_age ), pw = px / R;
    // colours
    float turn = fract( 0.57 * b_born + 0.27 * b_who ), body = turn < 0.43 ? 1.0 : turn < 0.79 ? 2.0
                                                                               : turn < 0.88   ? 4.0
                                                                                               : 3.0;
    vec3  c = body == 4.0 ? mix( deeper( palOf( 4.0 ) ), deeper( palOf( 2.0 ) ), 0.38 ) : deeper( palOf( body ) ),
          c2 = mix( c, deeper( palOf( 4.0 ) ), 0.50 ), lit = vec3( 0.0 );
    vec3  o = b_p * M; // in the lantern's axes
    vec3  lamp = vec3( there * vec2( -0.48, 0.62 ), 0.62 );
    if ( part == 1 )
    {
        // which cell: the leaf's angle, and the height along the axis
        float fine = 0.70 + 0.55 * fract( b_who * 31.0 ), many = 2.0 * floor( mix( 14.0, 22.0, leafP ) * fine + 0.5 ),
              rows = floor( mix( 9.0, 13.0, leafP ) * fine ), low = acos( clamp( o.z, -1.0, 1.0 ) );
        float a = atan( o.y, o.x );
        a = a < 0.0 ? a + Tau : a;
        // the leaves stand evenly in the open bundle, however far it is open
        float x = a / min( spread, Tau ) * many, y = low / 3.14159265 * rows, row = floor( y ), fy = y - row;
        // rows of cells overlap: a row is closed where the next is widest
        float w1 = 0.5 + 0.5 * cos( 3.14159265 * fy ), w2 = 1.0 - w1; // half widths of the cells of this row and of the
                                                                      // next one
        float off = mod( row, 2.0 ), x1 = mod( x + off + 1.0, 2.0 ) - 1.0, x2 = mod( x + off, 2.0 ) - 1.0;
        float u, w, dy, id;
        if ( abs( x1 ) < w1 )
        {
            u = x1;
            w = w1;
            dy = fy;
            id = floor( 0.5 * ( x + off + 1.0 ) );
        }
        else
        {
            u = x2;
            w = w2;
            dy = fy - 1.0;
            id = floor( 0.5 * ( x + off ) ) + 40.0;
        }
        float leaf = min( spread, Tau ) / many * max( sin( low ), 0.02 ),
              show = smoothstep( 1.6 * pw, 4.5 * pw, leaf ); // a unit of x, in radii
        float wall = ( w - abs( u ) ) * leaf,
              dw = 1.5707963 * sin( 3.14159265 * abs( dy ) ) * leaf / ( 3.14159265 / rows );
        wall /= sqrt( 1.0 + dw * dw ); // to the nearest leaf
        vec3 round0 = normalize( cross( M[2], b_p ) ), south = cross( round0, b_p );
        // the cell: the leaves lean inward, one side of them catches the lamp, deep inside it glows
        float deep = smoothstep( 0.0, 0.75 * leaf, wall ), side_l = clamp( u / max( w, 0.05 ), -1.0, 1.0 );
        vec3  n = normalize(
            b_p - round0 * side_l * ( 0.85 + 0.35 * clamp( audioBassSlow, 0.0, 1.0 ) ) * ( 1.0 - 0.55 * deep ) * show );
        float dif = max( dot( n, lamp ), 0.0 ), body0 = max( dot( b_p, lamp ), 0.0 );
        vec3  paper = mix(
            c, c2, smoothstep( 0.35, 0.05, abs( low / 3.14159265 - 0.27 ) ) * step( 0.5, fract( b_who * 23.0 ) ) );
        paper = matGrain( paper, 0.5 + 0.3 * o.xy + b_who, 3.0, 0.15 );
        vec3  glow = paper * mix( vec3( 1.0 ), deeper( palOf( 4.0 ) ) / max( luma( palOf( 4.0 ) ), 0.2 ), 0.35 );
        float inside = 0.35 + 0.65 * pow( max( b_p.z, 0.0 ), 1.5 );
        lit = paper * ( 0.25 + 1.00 * dif );
        lit = mix( lit,
                   glow * ( 0.16 + ( 0.85 + 0.45 * clamp( audioSwell, 0.0, 1.0 ) ) * inside * ( 0.45 + 0.75 * body0 ) ),
                   deep * show * 0.68 );
        // the leaf's edge: a fine light line, whitest where the leaves are glued
        float line = smoothstep( 0.0065 + pw, 0.0065 - pw, wall );
        lit = mix( lit, mix( paper, deeper( palOf( 4.0 ) ), 0.55 ) * ( 0.30 + 0.95 * body0 ),
                   line * ( 0.35 + 0.65 * show ) * 0.85 );
        lit += matRoom( vec3( back * b_p.xy, b_p.z ), 0.5 ) * 0.10 * ( 1.0 - b_p.z );
        lit *= 0.58 + 0.42 * smoothstep( 0.0, 0.45, b_p.z );
        // beside the covers of an open bundle the leaves lie in shade
        if ( spread < Tau )
            lit *= 1.0 - 0.32 * smoothstep( 0.0, 0.5, Tau - spread ) * smoothstep( 0.35, 0.0, min( a, spread - a ) );
    }
    else if ( part > 1 )
    {
        // the last leaf of the open bundle: a half disc of the same tissue, pressed where it is glued to the next one
        float r = length( o ), b = part == 2 ? 0.0 : spread, along = dot( o.xy, vec2( cos( b ), sin( b ) ) ),
              rows = floor( mix( 9.0, 13.0, leafP ) * ( 0.70 + 0.55 * fract( b_who * 31.0 ) ) );
        // while the bundle closes, what is still seen of its last leaves takes the ball's own light: nothing vanishes
        // at the end
        float open = smoothstep( 0.0, 0.55, Tau - spread );
        vec3  n = ( M[1] * cos( b ) - M[0] * sin( b ) ) * ( part == 2 ? -1.0 : 1.0 ),
              leaf_c = matGrain( c, 0.5 + 0.3 * o.xz + b_who, 3.5, 0.15 );
        n *= n.z < 0.0 ? -1.0 : 1.0;
        float y = acos( clamp( o.z / max( r, 1e-3 ), -1.0, 1.0 ) ) / 3.14159265 * rows, fy = abs( fract( y ) - 0.5 ),
              fold = smoothstep( 0.10, 0.02, 0.5 - fy ) * smoothstep( 0.15, 0.5, r );
        n.xy = back * n.xy;
        lit = leaf_c
              * ( 0.42
                  + 0.55
                        * max( dot( normalize( n + vec3( 0.0, 0.0, 0.5 ) ), normalize( vec3( -0.45, 0.6, 0.75 ) ) ),
                               0.0 ) );
        lit = mix( lit, mix( leaf_c, deeper( palOf( 4.0 ) ), 0.55 ) * 0.95,
                   ( 0.5 * fold + 0.85 * smoothstep( 0.968 - pw, 0.968 + pw, r ) ) * open );
        lit *= 0.50 + 0.50 * smoothstep( 0.0, 0.38, along );
        lit = mix( leaf_c * ( 0.22 + 0.62 * max( dot( b_p / max( r, 1e-3 ), lamp ), 0.0 ) ), lit, open );
    }
    // the knot that holds the leaves at the pole
    vec2  k = b_p.xy - M[2].xy;
    float K = knotAt( R ), kr = length( k ) / K;
    if ( part > 0 )
    {
        lit *= 0.35 + 0.65 * smoothstep( 0.9, 1.9, kr );
        vec2 way = back * k / max( length( k ), 1e-4 );
        lit = mix( lit, matMetal( vec3( 1.0, 0.76, 0.36 ), matNormal( -way * 1.6 * pow( min( kr, 1.0 ), 2.0 ) ), 0.22 ),
                   smoothstep( 1.0, 1.0 - 2.0 * pw / K, kr ) );
    }
    float rim = 1.0 - length( b_p.xy );
    lit *= dark * ( part == 1 ? 0.75 + 0.25 * smoothstep( 0.0, 0.03, rim ) : 1.0 );
    matFinish( richer( 1.48 * lit ) );
}
