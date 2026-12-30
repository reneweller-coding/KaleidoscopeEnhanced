#version 330 core
/*****************************************************************************\
 *                              LoxodromeBasket.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  A basket woven three ways: broad splints of coloured wood come winding out of one whirl, right-handed,
 *  left-handed and across, pass over and under each other in six-cornered stars and wind down into the other whirl;
 *  through the holes one looks at a second, finer basket that glides the other way.
 *
 *  Why it works: the logarithm of (z - a) / (z - b) makes a straight strip of the plane between the whirls, and a
 *  turn round
 *  either is a step across the strip.  Three sets of parallel bands, a third of a turn apart, whose numbers add up
 *  to nought
 *  never meet three at one place; each set closes after a turn round a whirl if its share of the turn is a whole
 *  number.  The plait
 *  needs one rule only: the first set lies over the second everywhere, the second over the third, the third over
 *  the first; along
 *  every splint over and under then alternate by themselves.  Since the three numbers add up to nought, the splints
 *  can be
 *  pulled at three speeds that do so too, and the stars keep their shape while they travel.
 *
 *  The music: the beats' energy pulls the splints through (integrated); the slow bass arches them, the swell
 *  loosens the plait.
 *
 *  Knobs: bandsP how many splints, plaitP how close they lie, caneP grooves or an inlaid line on them, schemeP the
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

uniform float bandsP;  ///< Bands knob, 0..1.
uniform float plaitP;  ///< Plait knob, 0..1.
uniform float caneP;   ///< Cane knob, 0..1.
uniform float schemeP; ///< Scheme knob, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

uniform vec3 startSeed;                ///< Three random numbers of this appearance.
const float  Turn = 6.2831853;         ///< A full turn.
const vec2   Lamp = vec2( -0.6, 0.8 ); ///< Where the light comes from.
vec2         gA;                       ///< How the first set's number grows over the screen.
vec2         gB;                       ///< The second's.
vec2         gC;                       ///< The third's.

/**  A product of complex numbers.
 *
 * @param a  One. (in)
 * @param b  The other. (in)
 *
 * @return
 *   The product.
 **/
vec2 cmul( vec2 a, vec2 b )
{
    return vec2( a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x );
}

/**  A quotient of complex numbers.
 *
 * @param a  Above. (in)
 * @param b  Below. (in)
 *
 * @return
 *   The quotient.
 **/
vec2 cdiv( vec2 a, vec2 b )
{
    return vec2( dot( a, b ), a.y * b.x - a.x * b.y ) / max( dot( b, b ), 1e-14 );
}

/**  One splint of wood, lit.
 *
 * @param x     Across it, -1 at one edge .. 1 at the other. (in)
 * @param s     The way along it, a crossing every half. (in)
 * @param base  Its colour. (in)
 * @param mark  The colour of its inlaid line. (in)
 * @param g     How x's number grows over the screen. (in)
 * @param rise  Which way along it s grows. (in)
 * @param w     Half its breadth on the screen. (in)
 * @param px    A pixel. (in)
 *
 * @return
 *   The colour.
 **/
vec3 splint( float x, float s, vec3 base, vec3 mark, vec2 g, vec2 rise, float w, float px )
{
    float high = cos( Turn * s ), fine = smoothstep( 4.0 * px, 12.0 * px, w ),
          arch = 0.75 + 0.4 * clamp( audioBassSlow, 0.0, 1.0 );
    vec2  o = normalize( g );
    // two grooves, or one inlaid line
    float at = caneP < 0.5 ? abs( abs( x ) - 0.62 ) : abs( x ), gw = max( caneP < 0.5 ? 0.045 : 0.11, 1.3 * px / w ),
          cut = smoothstep( gw + px / w, gw - px / w, at ) * fine;
    float dent = caneP < 0.5 ? ( abs( x ) - 0.62 ) / gw * sign( x ) * cut : 0.0;
    vec2  sl = -o * ( 0.30 * x + 0.55 * x * x * x + 0.9 * matRound( 1.0 - abs( x ), 0.16 ) * sign( x ) - 0.9 * dent )
               + rise * ( -sin( Turn * s ) ) * 0.50 * arch;
    vec3  n = matNormal( sl );
    vec3  c = matGrain( base, vec2( 0.5 + 0.09 * x, 0.5 + 0.16 * abs( fract( 0.25 * s ) * 2.0 - 1.0 ) ), 3.5,
                        0.13 * fine );
    c = mix( c, caneP < 0.5 ? c * 0.45 : mark, cut );
    vec3 col = 0.62 * matSatin( c, rise, n, 2.2 ) * 1.5 + 0.55 * matGloss( c, n, 0.20 );
    col *= 0.98 + 0.26 * high; // it dives under the others into the shade
    return col * ( 0.45 + 0.55 * smoothstep( 1.0, 1.0 - max( 0.10, 2.0 * px / w ), abs( x ) ) );
}

/**  One basket: three sets of splints, and what they leave open.
 *
 * @param T     The three numbers of the place; they add up to nought. (in)
 * @param h     Half a splint's breadth, as a part of the distance of two. (in)
 * @param one   The distance of two splints on the screen. (in)
 * @param cA    The first set's colour. (in)
 * @param cB    The second's. (in)
 * @param cC    The third's. (in)
 * @param mark  The inlaid line's. (in)
 * @param px    A pixel. (in)
 * @param open  1 where nothing covers the place, 0 on a splint. (out)
 *
 * @return
 *   The colour.
 **/
vec3 basket( vec3 T, float h, float one, vec3 cA, vec3 cB, vec3 cC, vec3 mark, float px, out float open )
{
    vec3  f = T - floor( T ) - 0.5, d = ( h - abs( f ) ) * one; // the distance to each splint's edge, positive on it
    float w = h * one;
    vec2  ra = normalize( gB + 0.5 * gA ), rb = normalize( gC + 0.5 * gB ), rc = normalize( gA + 0.5 * gC );
    vec3  a = splint( f.x / h, f.y + 0.5 * f.x, cA, mark, gA, ra, w, px ),
          b = splint( f.y / h, f.z + 0.5 * f.y, cB, mark, gB, rb, w, px ),
          c = splint( f.z / h, f.x + 0.5 * f.z, cC, mark, gC, rc, w, px );
    // the shadow of the one above on the one below, longer away from the lamp
    float soft = min( 0.030, 0.55 * w ), len = min( 0.020, 0.40 * w );
    vec3  s = ( abs( f + len * vec3( dot( gA, Lamp ), dot( gB, Lamp ), dot( gC, Lamp ) ) ) - h ) * one;
    b *= mix( 0.28, 1.0, smoothstep( -0.4 * soft, soft, s.x ) );
    c *= mix( 0.28, 1.0, smoothstep( -0.4 * soft, soft, s.y ) );
    a *= mix( 0.28, 1.0, smoothstep( -0.4 * soft, soft, s.z ) );
    // the first lies over the second, the second over the third, the third over the first; three never meet
    vec3 on = smoothstep( vec3( -px ), vec3( px ), d );
    open = ( 1.0 - on.x ) * ( 1.0 - on.y ) * ( 1.0 - on.z );
    float ka = on.x * ( 1.0 - on.z ), kb = on.y * ( 1.0 - on.x ), kc = on.z * ( 1.0 - on.y ),
          sum = max( ka + kb + kc, 1e-4 );
    return ( a * ka + b * kb + c * kc ) / sum;
}

/**  How deep a place lies in the shadow of a basket above it.
 *
 * @param T     The basket's three numbers at the place. (in)
 * @param h     Half a splint's breadth. (in)
 * @param one   The distance of two splints on the screen. (in)
 * @param far   How far above it lies, on the screen. (in)
 * @param soft  How soft the shadow is. (in)
 *
 * @return
 *   1 in full light .. 0.
 **/
float under( vec3 T, float h, float one, float far, float soft )
{
    vec3 U = T + far * vec3( dot( gA, Lamp ), dot( gB, Lamp ), dot( gC, Lamp ) ),
         f = ( abs( U - floor( U ) - 0.5 ) - h ) * one;
    return smoothstep( -0.5 * soft, soft, min( f.x, min( f.y, f.z ) ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float t = 0.115 * sceneTime + 0.18 * audioAdvance, px = 1.0 / resolution.y;
    vec2  p = screenP();
    float seat = Turn * startSeed.x + 0.045 * sceneTime,
          apart = 0.50 * ( 1.0 + 0.22 * sin( 0.057 * sceneTime + Turn * startSeed.y ) );
    vec2  arm = vec2( 1.35, 0.8 ) * apart * vec2( cos( seat ), sin( seat ) ),
          mid = 0.12 * vec2( sin( 0.041 * sceneTime + 1.0 ), 0.6 * cos( 0.033 * sceneTime ) );
    vec2  a = mid + arm, b = mid - arm, da = p - a, db = p - b, w = cdiv( da, db ), dl = cdiv( a - b, cmul( da, db ) );
    float lr = 0.5 * log( max( dot( w, w ), 1e-14 ) ), th = atan( w.y, w.x );
    // whole numbers of splints round a whirl, and the slants that set them a third of a turn apart
    vec3  n = bandsP < 0.34 ? vec3( 5.0, -1.0, -4.0 ) : bandsP < 0.67 ? vec3( 4.0, 1.0, -5.0 )
                                                                      : vec3( 6.0, -2.0, -4.0 );
    float sl = -( 2.0 * n.y + n.x ) / 1.7320508, len = sqrt( n.x * n.x + sl * sl );
    vec3  m = vec3( sl, -0.5 * sl + 0.8660254 * n.x, -0.5 * sl - 0.8660254 * n.x );
    vec2  gr = vec2( dl.x, -dl.y ), gt = vec2( dl.y, dl.x );
    vec3  T = ( n * th + m * lr ) / Turn;
    gA = ( n.x * gt + m.x * gr ) / Turn;
    gB = ( n.y * gt + m.y * gr ) / Turn;
    gC = ( n.z * gt + m.z * gr ) / Turn;
    float one = 1.0 / max( length( gA ), 1e-4 ), loose = 0.010 * clamp( audioSwell, 0.0, 1.0 ) + 0.006 * sin( 0.4 * t ),
          h = mix( 0.135, 0.158, plaitP ) - loose;
    vec3  c0 = palOf( 0.0 ), c1 = palOf( 1.0 ), c2 = palOf( 2.0 ), c3 = palOf( 3.0 ), c4 = palOf( 4.0 );
    vec3  pull = vec3( 0.62, 0.25, -0.87 ) * t, T1 = T + pull;
    pull = vec3( -0.70, -0.55, 1.25 ) * t;
    vec3  T2 = 2.0 * T + pull + vec3( 0.31, 0.17, -0.48 );
    float hole, hole2;
    vec3  col = basket( T1, h, one, c1 * 1.05, c2, mix( c4, c3, 0.17 ) * 0.92, c3, px, hole );
    if ( hole > 0.001 )
    {
        // the second basket, twice as fine, in the shade of the first; behind it a lit cloth
        gA *= 2.0;
        gB *= 2.0;
        gC *= 2.0;
        vec3 low = basket( T2, 0.150, 0.5 * one, mix( c1, c0, 0.45 ), mix( c1, c2, 0.35 ) * 0.75,
                           mix( c3, c0, 0.12 ) * 0.85, c4, px, hole2 );
        // the floor: a pleated cloth that runs round the whirls with the finer basket
        float pl = 2.0 * ( T2.x - T2.y ) + 0.5 * t, pf = 2.0 * ( pl - floor( pl ) ) - 1.0;
        vec2  pg = normalize( gA - gB );
        vec3  pn = matNormal( -pg * ( 0.75 * pf + 0.3 * pf * pf * pf ) ), tone = mix( c1, c3, 0.30 ) * 0.85;
        vec3  cloth = 0.80 * matSatin( tone, vec2( -pg.y, pg.x ), pn, 2.2 ) * 1.3 + 0.45 * matGloss( tone, pn, 0.5 );
        cloth *= 0.55 + 0.45 * smoothstep( 1.0, 0.7, abs( pf ) );
        cloth *= 0.35 + 0.65 * under( T2, 0.150, 0.5 * one, min( 0.012, 0.08 * one ), min( 0.020, 0.10 * one ) );
        low = mix( low, cloth, hole2 );
        gA *= 0.5;
        gB *= 0.5;
        gC *= 0.5;
        low *= mix( 0.30, 1.0, under( T1, h, one, min( 0.040, 0.16 * one ), min( 0.050, 0.16 * one ) ) );
        col = mix( col, low, hole );
    }
    col = mix( col, 0.34 * c1 + 0.20 * c2 + 0.12 * c4, smoothstep( 18.0 * px, 7.0 * px, one ) );
    // a turned knob closes the basket's bottom
    float R = 0.024, r = min( length( da ), length( db ) );
    vec2  q = length( da ) < length( db ) ? da : db;
    if ( r < 2.5 * R )
    {
        float e = r / R;
        vec3  knob = matGloss( c3, matNormal( -q / R * 1.1 * e / sqrt( max( 1.0 - 0.85 * min( e * e, 1.0 ), 0.12 ) ) ),
                               0.08 );
        col *= mix( 0.35, 1.0, smoothstep( 0.9, 2.2, e ) );
        col = mix( col, knob, smoothstep( px, -px, r - R ) );
    }
    matFinish( col );
}
