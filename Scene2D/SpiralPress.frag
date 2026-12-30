#version 330 core
/*****************************************************************************\
 *                              SpiralPress.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Thick lacquered spirals wind out of many middles and press against each other until each has taken the shape its
 *  neighbours leave it; a thin gold wire holds them apart as in cloisonne.
 *
 *  Gadroons, reeds and inlaid lozenges run along the broad coils.  They stream through a great lens: a small coil
 *  comes in at one side, swells to a giant, winding more and more of itself on, and is squeezed small again at the
 *  other side.
 *
 *  Why it works: the places are the cells of a power diagram, whose straight seams move as those of pressed
 *  balloons do.
 *  No cell may press so hard that a neighbour's middle falls out of its own cell, so every spiral stays whole.
 *  Inside a
 *  cell a place is measured by how far it is on its way from the middle to the wall; the spiral is wound on that
 *  measure,
 *  so its first turns are round and its last ones follow the wall, round at the corners too.
 *  How many turns there are goes with the cell's size, continuously: a coil always keeps its thickness, and a
 *  swelling cell
 *  winds more of it on.  What runs along a coil is counted by the square of the turn, for so the length of a
 *  winding grows;
 *  a gadroon is as broad on the last turn as on the first.  The lens is a bend that keeps angles, so nothing is
 *  squashed in
 *  it.  The cell that presses harder bulges higher and shades its neighbours.
 *
 *  The music: the beat's energy winds the spirals (integrated); the swell makes the cells unequal; the slow bass
 *  makes
 *  the coils rounder.
 *
 *  Knobs: sizeP how many spirals, coilP how thick the coils, ropeP how many of them have a gadrooned coil, schemeP
 *  the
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
uniform float coilP;   ///< Coil knob, 0..1.
uniform float ropeP;   ///< Rope knob, 0..1.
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

/**  Satin, silk, straw, brushed metal: threads that shine across their run, so that the light travels when they turn.
 *
 * @param base   The colour. (in)
 * @param along  The threads' run in the picture (any length). (in)
 * @param n      The normal. (in)
 * @param lamp   Where the lamp stands, an angle; let it go round slowly with a clock or leave it at 2.2. (in)
 *
 * @return
 *   The lit colour.
 **/
vec3 matSatin( vec3 base, vec2 along, vec3 n, float lamp )
{
    vec3  t = normalize( vec3( along, 0.0 ) - n * dot( vec3( along, 0.0 ), n ) );
    vec3  l = normalize( vec3( cos( lamp ), sin( lamp ), 0.55 ) ), h = normalize( l + vec3( 0.0, 0.0, 1.0 ) );
    float s = dot( t, h ), sheen = pow( max( 1.0 - s * s, 0.0 ), 18.0 ), wide = pow( max( 1.0 - s * s, 0.0 ), 4.0 );
    float dif = max( dot( n, l ), 0.0 );
    return base * ( 0.10 + 0.25 * dif + 0.60 * wide ) + mix( base, vec3( 1.0, 0.96, 0.88 ), 0.4 ) * 0.6 * sheen;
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

/**  Lays a place in shade, but not in blackness: the light that is left comes from the colour itself.
 *
 * @param lit   The lit colour. (in)
 * @param col   The lacquer's colour. (in)
 * @param k     1 in the open, 0 in the deepest shade. (in)
 * @param rest  How much light is left there. (in)
 *
 * @return
 *   The shaded colour.
 **/
vec3 sink( vec3 lit, vec3 col, float k, float rest )
{
    return lit * mix( rest * ( 0.25 + 0.75 * col / max( max( col.r, col.g ), max( col.b, 1e-3 ) ) ), vec3( 1.0 ), k );
}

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
    return max( mix( vec3( l ), c, 1.12 ), 0.0 ) * ( 0.56 + 0.52 * smoothstep( 0.05, 0.95, m ) );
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

/**  Polished stone under one lamp: a clean light with a sharp edge and no room mirrored in it, so no face looks
 * smoky.
 *
 * @param base  The colour. (in)
 * @param n     The normal in the picture. (in)
 * @param wet   How strongly the lamp is mirrored, 0..1. (in)
 *
 * @return
 *   The lit colour.
 **/
vec3 polished( vec3 base, vec3 n, float wet )
{
    const vec3 Lamp = vec3( -0.424, 0.566, 0.707 );
    float      s = max( dot( reflect( vec3( 0.0, 0.0, -1.0 ), n ), Lamp ), 0.0 );
    return base * ( 0.24 + 0.10 * n.y + 1.08 * max( dot( n, Lamp ), 0.0 ) )
           + vec3( 1.0, 0.97, 0.92 ) * wet * ( 0.62 * smoothstep( 0.900, 0.955, s ) + 0.10 * s * s * s * s );
}

/**  How broad a coil is drawn where the wall cuts it.
 *
 * @param w  What the wall leaves of it, 1 a whole coil. (in)
 *
 * @return
 *   The breadth: all of it where much is left, nothing where little is.
 **/
float coilLeft( float w )
{
    return w * smoothstep( 0.20, 0.80, w );
}

/**  One spiral: where it lies and how strongly it presses.
 *
 * @param g  Its place in the lattice. (in)
 * @param t  The clock. (in)
 * @param w  How strongly it presses. (out)
 *
 * @return
 *   Its middle.
 **/
vec2 spiralAt( vec2 g, float t, out float w )
{
    vec2  h = hash22( g + 41.0 );
    float wave = sin( 0.23 * t + 1.9 * g.x + 2.7 * g.y + 3.0 * h.x )
                 + 0.35 * sin( t * ( 0.31 + 0.2 * h.y ) + Tau * h.x );
    w = 0.092 * ( 0.80 + 0.20 * clamp( audioSwell, 0.0, 1.0 ) ) * wave;
    return g + 0.5
           + 0.205 * vec2( cos( t * ( 0.36 + 0.3 * h.y ) + Tau * h.x ), sin( t * ( 0.31 + 0.3 * h.x ) + Tau * h.y ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float scale = mix( 1.75, 2.35, sizeP ), t = 0.50 * sceneTime + 0.90 * audioAdvance,
          turn_all = -0.25 + 0.016 * sceneTime;
    // the lens: a bend that keeps angles
    const float KB = 1.6, AB = 0.40;
    vec2 p = rot2( turn_all ) * screenP(), s = vec2( KB * p.x + 0.050 * sceneTime + Tau * startSeed.z, KB * p.y );
    float       e1 = exp( s.y ), ch = 0.5 * ( e1 + 1.0 / e1 ), sh = 0.5 * ( e1 - 1.0 / e1 );
    vec2        bent = vec2( 1.0 + AB * cos( s.x ) * ch, -AB * sin( s.x ) * sh );
    p = scale * ( p + AB / KB * vec2( sin( s.x ) * ch, cos( s.x ) * sh ) ) + vec2( 0.052, -0.030 ) * sceneTime
        + 20.0 * startSeed.xy;
    float lean = turn_all - atan( bent.y, bent.x ), px = scale * length( bent ) / resolution.y, w, best = 1e3, bw = 0.0;
    mat2  back = rot2( -lean ); // into the picture
    vec2  to_lamp = rot2( lean ) * vec2( -0.6, 0.8 );
    vec2  base = floor( p ), c, bc = vec2( 0.0 ), bg = base;
    for ( int j = -2; j <= 2; ++j )
        for ( int i = -2; i <= 2; ++i )
        {
            c = spiralAt( base + vec2( i, j ), t, w );
            float d = dot( p - c, p - c ) - w;
            if ( d < best )
            {
                best = d;
                bc = c;
                bw = w;
                bg = base + vec2( i, j );
            }
        }
    // the way to the wall, 0 in the middle and 1 at the wall: round inside, the cell's own shape with round corners
    // outside; the neighbours are counted from the spiral's own place, not from the pixel's, or the measure would crack
    // at the lattice's lines
    const float Wire = 0.0085; // half the wire's breadth
    vec2        q = p - bc, soft = vec2( 0.0 ), hard = vec2( 0.0 );
    float       s4 = 0.0, s16 = 0.0, room = 0.0, dark = 1.0;
    for ( int j = -2; j <= 2; ++j )
        for ( int i = -2; i <= 2; ++i )
        {
            if ( i == 0 && j == 0 )
                continue;
            c = spiralAt( bg + vec2( i, j ), t, w );
            vec2  to = c - bc;
            float l = length( to );
            to /= l;
            float wall = max( ( l * l - w + bw ) / ( 2.0 * l ) - Wire, 0.05 ), g = max( dot( q, to ) / wall, 0.0 ),
                  g3 = g * g * g, g15 = g3 * g3 * g3 * g3 * g3;
            s4 += g3 * g;
            s16 += g15 * g;
            soft += g3 * to / wall;
            hard += g15 * to / wall;
            float inv = 1.0 / wall, inv4 = inv * inv * inv * inv;
            room += inv4;
            // a neighbour that presses harder bulges higher and shades this one
            dark *= 1.0
                    - 0.50 * smoothstep( 0.02, 0.26, w - bw )
                          * smoothstep( 0.16 + 0.10 * dot( to, to_lamp ), 0.0, wall - dot( q, to ) );
        }
    float a4 = pow( max( s4, 1e-12 ), 0.25 ), a16 = pow( max( s16, 1e-30 ), 0.0625 ),
          mix_in = smoothstep( 0.25, 0.95, a16 ), rho = mix( 0.86 * a4, a16, mix_in );
    vec2  d_rho = mix( 0.86 * soft / max( a4 * a4 * a4, 1e-6 ), hard / max( pow( a16, 15.0 ), 1e-25 ), mix_in );
    float swell = max( length( d_rho ), 0.2 ), inside = ( 1.0 - rho ) / swell; // how far inside the spiral's own wall
    vec2  outw = d_rho / swell;
    float reach = pow( max( room, 1e-6 ), -0.25 ) * 1.45, who = hash21( bg + 3.0 ); // the cell's own size, its number
    // the spiral
    float thick = mix( 0.120, 0.165, coilP ), pick = fract( who * 7.3 ), arms = pick < 0.62 ? 2.0 : pick < 0.82 ? 3.0
                                                                                                                : 4.0,
          hand = fract( who * 3.1 ) < 0.5 ? 1.0 : -1.0;
    float r = max( length( q ), 1e-4 ), an = atan( q.y, q.x ), turns = reach / thick,
          gone = ( 0.15 + 0.09 * fract( who * 13.7 ) ) * t;
    float u = turns * rho - hand * arms * an / Tau - gone;
    vec2  d_u = turns * d_rho - hand * arms / Tau * vec2( -q.y, q.x ) / ( r * r );
    float steep = max( length( d_u ), 1e-3 ), k = floor( u ), v = u - k;
    // where a coil runs out against the wall it does not thin to an endless sliver: its inner edge swings out to the
    // wall, and the coil inside of it takes its place
    // (all of it counted in coils, along the way from the middle; on the wall the measure is 1)
    float e_in, e_out, to_wall = max( turns * ( 1.0 - rho ), 0.0 ), left = coilLeft( v + to_wall );
    if ( to_wall < left )
    {
        float after = to_wall - 1.0 + v; // what the next coil would have there
        e_in = ( left - to_wall ) / steep;
        e_out = ( after < 1.0 ? to_wall - coilLeft( max( after, 0.0 ) ) : 1.0 - v ) / steep;
    }
    else
    {
        k -= 1.0;
        v += 1.0;
        e_in = v / steep;
        e_out = ( to_wall - left ) / steep;
    }
    float edge = min( e_in, e_out ), broad = max( e_in + e_out, 1e-4 ),
          across = clamp( ( e_in - e_out ) / broad, -1.0, 1.0 ); // -1 its inner edge, 1 its outer one
    vec2  out0 = d_u / steep, side = hand * vec2( -out0.y, out0.x );
    float arm = mod( k + 1200.0, arms ), kind = fract( who * 5.7 );
    // how far along the coil: the square of the turn it is in grows as the length of a winding does, so every ornament
    // keeps its size from the first turn to the last; it belongs to the coil and turns with it
    float turn = max( k + 0.5 + hand * arms * an / Tau + gone, 0.0 ), way = 6.2 / arms * turn * turn;
    vec2  toward = 12.4 * turn / ( Tau * r * r ) * hand * vec2( -q.y, q.x ); // where that count grows, and how fast
    // what a coil shows of its ornament goes with its breadth in the picture
    float tall = broad / ( px * resolution.y ),
          shown = smoothstep( 0.040, 0.075, tall ) * smoothstep( 12.0, 26.0, broad / px );
    // the colours: every spiral has its pair - both main colours, or one of them beside dark lacquer; ivory only where
    // it is ribbed
    vec3  c1 = deeper( palOf( 1.0 ) ), c2 = deeper( palOf( 2.0 ) ), hot = palOf( 3.0 ), c3 = deeper( hot );
    vec3  one = kind < 0.46 ? c1 : kind < 0.90 ? c2
                                               : c3,
          night = mix( palOf( 0.0 ), 0.80 * one, 0.72 ), ivory = mix( c3, palOf( 4.0 ), 0.28 );
    vec3  two = kind < 0.32 ? c2 : kind < 0.46 ? night
                               : kind < 0.72   ? c1
                               : kind < 0.80   ? night
                               : kind < 0.90   ? c3
                                               : c1;
    float dress = fract( who * 23.0 );
    bool  rope = arm > 0.5 && arm < 1.5 && dress < 0.40 + 0.45 * ropeP,
          inlay = !rope && ( arm < 0.5 ? fract( who * 37.0 ) < 0.62 : arm > 1.5 && arm < 2.5 );
    vec3  col = arm < 0.5 ? one : arm < 1.5 ? ( rope && fract( who * 51.0 ) < 0.26 ? ivory : two )
                              : arm < 2.5   ? ( arms < 3.5 ? night : one )
                                            : two;
    col = matGrain( col, 0.5 + 0.3 * q + who, 3.0, 0.05 );
    float fat = 0.85 + 0.45 * clamp( audioBassSlow, 0.0, 1.0 ), bow = min( 0.5 * broad, 0.62 * thick );
    bool  reed = !rope && !inlay && fract( who * 61.0 + 0.37 * arm ) < 0.62;
    vec2  slope = -outw * 0.75 * matRound( inside, 0.15 )
                  + out0 * ( matRound( e_in, bow ) - matRound( e_out, bow ) ) * fat
                        * ( reed ? 1.0 - 0.55 * shown : 1.0 );
    vec3  lit;
    if ( rope )
    {
        // gadroons: they run aslant over the coil, all of one breadth, each round in itself
        float s = fract( way - 0.45 * across ) - 0.5,
              seen = smoothstep( 0.05, 0.12, r ) * smoothstep( 7.0 * px, 16.0 * px, 0.5 * thick );
        vec2  run = toward - out0 * 0.90 / broad;
        run = normalize( run + 1e-5 );
        vec3 n = matNormal( back * ( slope - run * 1.25 * seen * 2.0 * s * ( 0.55 + 1.8 * s * s ) ) );
        lit = 0.70 * polished( col, n, 0.26 ) + 0.50 * matSatin( col, back * vec2( -run.y, run.x ), n, 2.2 );
        lit = sink( lit, col, mix( 1.0, smoothstep( 0.5, 0.36, abs( s ) ), seen ), 0.60 );
    }
    else
    {
        // lacquer; a broad coil has a step in its profile, or is a bundle of three reeds, the middle one in the
        // partner's colour, or an inlaid band lies between two rails: lozenges on dark
        float x = abs( across ), sg = across < 0.0 ? -1.0 : 1.0, fine = 2.0 * px / broad, rail = inlay ? 0.46 : 0.62,
              valley = 0.0;
        if ( !reed )
            slope += out0 * sg * shown * ( inlay ? 0.9 : 0.8 )
                     * ( smoothstep( rail - 0.10, rail - 0.05, x ) - smoothstep( rail + 0.01, rail + 0.06, x ) )
                     * ( inlay ? 1.0 : -1.0 );
        if ( reed )
        {
            float s = fract( 1.5 * across + 0.5 ) - 0.5;
            slope -= out0 * shown * 2.6 * s * ( 0.55 + 1.8 * s * s );
            col = mix( col, arm < 0.5 ? two : one, shown * smoothstep( 0.333 + fine, 0.333 - fine, x ) );
            valley = smoothstep( 0.38, 0.49, abs( s ) );
        }
        else if ( inlay )
        {
            float s = fract( 0.5 * way ) - 0.5;
            vec2  to_rim = toward * 0.5 * ( s < 0.0 ? -1.0 : 1.0 ) / 0.40 + out0 * sg * 2.0 / ( 0.36 * broad );
            float full = max( length( to_rim ), 1e-3 ), d = ( abs( s ) / 0.40 + x / 0.36 - 1.0 ) / full; // the
                                                                                                         // lozenge's
                                                                                                         // edge
            vec3  bed = mix( col, night * 0.8, shown * smoothstep( rail - 0.03 + fine, rail - 0.03 - fine, x ) ),
                  pad = hot;
            float on = shown * smoothstep( px, -px, d ) * smoothstep( 0.05, 0.14, r ) * smoothstep( 0.9, 1.7, turn );
            col = mix( bed, pad, on );
            slope -= to_rim / full * on * 0.85 * matRound( -d, 0.075 * broad );
        }
        vec3 n = matNormal( back * slope );
        lit = 0.66 * polished( col, n, 0.36 ) + 0.52 * matSatin( col, back * side, n, 2.2 );
        if ( !reed )
            valley = smoothstep( 0.045 + fine, 0.015, abs( x - rail + ( inlay ? 0.09 : -0.07 ) ) );
        lit = sink( lit, col, 1.0 - shown * valley, 0.55 );
    }
    lit = sink( lit, col, smoothstep( 0.0, 0.12 * thick, edge ), 0.46 );
    // where the coils come up there is a small dish of the accent's enamel in a ring of the wire's metal
    const vec3 Gold = vec3( 0.90, 0.66, 0.36 );
    float      hub = 0.50 * thick, dh = r - hub;
    vec2       o0 = back * q / r;
    lit = sink( lit, col, smoothstep( 0.0, 0.05, dh ), 0.40 );
    float part = r / hub, pr = px / hub;
    vec3  dish = polished( kind < 0.90 ? mix( c3, hot, 0.5 ) : c1, matNormal( o0 * 1.1 * part ), 0.30 )
                 * ( 0.45 + 0.55 * smoothstep( 0.70, 0.40, part ) );
    vec3  ring = matMetal( Gold, matNormal( -o0 * 1.2 * clamp( ( part - 0.85 ) / 0.15, -1.0, 1.0 ) ), 0.42 );
    lit = mix( lit, mix( dish, ring, smoothstep( 0.70 - pr, 0.70 + pr, part ) ), smoothstep( px, -px, dh ) );
    // the wire that holds them, as in cloisonne: where two spirals press flat against each other they share one, where
    // three meet each has its own, and deep enamel fills the little place between
    lit = sink( sink( lit, col, dark, 0.45 ), col, smoothstep( 0.0, 0.026, inside ), 0.50 );
    float away = -inside;
    vec3  tube = matNormal( back * outw * 0.8 * smoothstep( 2.0, 5.0, Wire / px )
                            * ( away < Wire ? matRound( away, Wire ) : -matRound( 2.0 * Wire - away, Wire ) ) );
    vec3  wire = matMetal( Gold, tube, 0.42 );
    vec3  ground = polished( mix( palOf( 0.0 ), c2, 0.40 ),
                             matNormal( back * outw * 0.5 * matRound( away - 2.0 * Wire, 0.030 ) ), 0.35 );
    ground *= 0.45 + 0.55 * smoothstep( 0.0, 0.020, away - 2.0 * Wire );
    lit = mix( lit, mix( ground, wire, smoothstep( px, -px, away - 2.0 * Wire ) ), smoothstep( px, -px, inside ) );
    matFinish( richer( 1.50 * lit ) );
}
