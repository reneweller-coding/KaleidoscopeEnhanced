#version 330 core
/*****************************************************************************\
 *                              PliqueAJour.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Window enamel: panes of clear coloured glass hang in a net of gold wire with nothing behind them but light.
 *
 *  In the pointed cells three figures take turns, the peacock's eye, the leaf and the shell fan, and in each of
 *  them new panes are born at the root and wander out to the wire.  The lanes slip past each other, so that knots
 *  meet, part and meet again; the eyes widen and narrow, the leaves swell out of their buds; two breaths go through
 *  the net, where the cells grow to more than twice their size and close again.
 *
 *  Why it works: neighbouring wires swing against each other, so that they come together at the knots and leave a
 *  cell
 *  open between two knots; where one column has its widest cell the next has its knot.  Every wire has a clock of
 *  its own that
 *  runs a little ahead or behind: the sum of two such swings is again one swing, so a cell always knows its middle
 *  and its tips.  All wires within a cell are level
 *  lines of one measure (the way to the great wire, the way along the leaf, the way from the fan's root) less a
 *  clock,
 *  so a pane keeps its colour while it wanders.  Enamel stands thinner in a pane's middle than at its wires, so
 *  every
 *  pane is light within and deep at its edge.
 *
 *  The music: the beat's energy lets the cells rise and the panes be born (integrated); the slow bass broadens the
 *  jewels; the swell lets the wires swing wider.
 *
 *  Knobs: tallP how slender the cells are, veinsP how many panes, swayP how far the net bends, schemeP the palette.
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

uniform float tallP;   ///< Tall knob, 0..1.
uniform float veinsP;  ///< Veins knob, 0..1.
uniform float swayP;   ///< Sway knob, 0..1.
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

uniform vec3 startSeed; ///< Three random numbers of this appearance.

/**  The scene's own clock: every appearance begins somewhere else on its endless way.
 *
 * @return
 *   The seconds.
 **/
float clockNow()
{
    return sceneTime + 300.0 * startSeed.x;
}

const float Pi = 3.14159265; ///< Pi.
float       gNear;           ///< The way to the nearest wire so far, beyond its thickness.
float       gWire;           ///< The way to that wire's middle in its half thickness.
vec2        gWay;            ///< The way away from that wire, on the net.
float       gThin;           ///< How far a wire is drawn in where the cell is too narrow for it.

/**  Gold wire under one lamp, with a breath of the room in it.
 *
 * @param n  The normal, in the picture. (in)
 *
 * @return
 *   The lit colour.
 **/
vec3 goldOf( vec3 n )
{
    const vec3 L = vec3( -0.424, 0.565, 0.707 ), Tint = vec3( 1.0, 0.66, 0.27 );
    float      spot = dot( vec3( 2.0 * n.z * n.xy, 2.0 * n.z * n.z - 1.0 ), L );
    return Tint * ( 0.13 + 0.66 * max( dot( n, L ), 0.0 ) )
           + vec3( 1.0, 0.90, 0.66 ) * ( 0.50 * smoothstep( 0.86, 0.99, spot ) + 0.10 * smoothstep( 0.2, 1.0, spot ) )
           + 0.18 * matMetal( Tint, n, 0.8 );
}

/**  One more wire: the nearest one is kept.
 *
 * @param d      The way to its middle. (in)
 * @param half1  Half its thickness. (in)
 * @param way    The way away from it. (in)
 **/
void wireAt( float d, float half1, vec2 way )
{
    d += gThin;
    if ( d - half1 < gNear )
    {
        gNear = d - half1;
        gWire = d / half1;
        gWay = way;
    }
}

/**  The net's breath: two lenses wander over it, and under them it is magnified.
 *
 * @param p  The place. (in)
 *
 * @return
 *   The place on the net.
 **/
vec2 breathed( vec2 p )
{
    float t = 0.5 * clockNow() + 1.0 * audioAdvance;
    vec2  a = p - vec2( 2.5 * cos( 0.145 * t + 0.4 ), 1.3 * sin( 0.183 * t ) ),
          b = p - vec2( -2.6 * cos( 0.125 * t ), 1.4 * sin( 0.156 * t + 2.2 ) );
    vec2  s = p - 0.56 * a * exp( -dot( a, a ) / 4.2 ) - 0.50 * b * exp( -dot( b, b ) / 3.4 );
    float A = mix( 0.25, 0.60, swayP );
    return vec2( s.x - A * sin( 0.62 * s.y - 0.36 * t ) - 0.32 * A * sin( 1.05 * s.y - 0.55 * t + 1.7 ) + 0.03 * t,
                 s.y );
}

/**  The swing of the wires along their run.
 *
 * @param y  The place along the net. (in)
 *
 * @return
 *   The swing's phase.
 **/
float swing( float y )
{
    float t = 0.5 * clockNow() + 1.0 * audioAdvance;
    return y * mix( 2.0, 1.45, tallP ) - 0.62 * t + 0.55 * sin( 0.37 * y + 0.05 * t );
}

/**  How far a wire's swing runs ahead of the others.
 *
 * @param i  Its number. (in)
 *
 * @return
 *   The angle, -0.95..0.95.
 **/
float slipOf( float i )
{
    return 0.95 * sin( 1.9 * i + 0.34 * ( 0.5 * clockNow() + 1.0 * audioAdvance ) );
}

/**  A strong colour of middle lightness: pale ones are deepened, dark ones left.
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The colour.
 **/
vec3 strong( vec3 c )
{
    c.g *= 1.0 - 0.21 * smoothstep( 0.25, 0.60, min( c.r, c.g ) - c.b ); // yellow made darker is olive: it goes toward
                                                                         // amber instead
    float l = luma( c );
    return max( mix( vec3( l ), c, 1.0 + 0.8 * smoothstep( 0.35, 0.75, l ) ), 0.0 ) * min( 1.0, 0.48 / max( l, 0.01 ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float       scale = 4.8, px = scale / resolution.y, t = 0.5 * clockNow() + 1.0 * audioAdvance,
                lean = 0.35 + 0.010 * clockNow();
    vec2        p = rot2( lean ) * screenP() * scale, X = breathed( p );
    const float H = 0.01; // the step of the measured map
    vec2        jx = ( breathed( p + vec2( H, 0.0 ) ) - breathed( p - vec2( H, 0.0 ) ) ) / ( 2.0 * H ),
                jy = ( breathed( p + vec2( 0.0, H ) ) - breathed( p - vec2( 0.0, H ) ) ) / ( 2.0 * H );
    // a slope on the net is this slope in the picture: v -> (dot(jx, v), dot(jy, v))
    float x = X.x, y = X.y, ph = swing( y ), rate = ( swing( y + H ) - swing( y - H ) ) / ( 2.0 * H );
    float open1 = 0.84 + 0.12 * clamp( audioSwell, 0.0, 1.0 );
    // the column: between wire i and wire i + 1
    float i = floor( x ), sg = mod( i, 2.0 ) < 0.5 ? 1.0 : -1.0, d0 = slipOf( i ), d1 = slipOf( float( int( i ) + 1 ) ),
          a = i + 0.5 * sg * open1 * sin( ph + d0 ), b = i + 1.0 - 0.5 * sg * open1 * sin( ph + d1 );
    if ( x < a )
    {
        i -= 1.0;
        sg = -sg;
        b = a;
        d1 = d0;
        d0 = slipOf( i );
        a = i + 0.5 * sg * open1 * sin( ph + d0 );
    }
    else if ( x > b )
    {
        i += 1.0;
        sg = -sg;
        a = b;
        d0 = d1;
        d1 = slipOf( float( int( i ) + 1 ) );
        b = i + 1.0 - 0.5 * sg * open1 * sin( ph + d1 );
    }
    float da = 0.5 * sg * open1 * rate * cos( ph + d0 ), db = -0.5 * sg * open1 * rate * cos( ph + d1 ),
          dmid = 0.5 * ( da + db ); // how the two wires and the middle between them run
    // half the cell's width here, the place across, how the width changes, the widest
    float hw = max( 0.5 * ( b - a ), 1e-3 ), lx = x - 0.5 * ( a + b ), dhw = 0.5 * ( db - da ),
          half0 = 0.5 * ( 1.0 + open1 * cos( 0.5 * ( d0 - d1 ) ) );
    float beat1 = ( ph + 0.5 * ( d0 + d1 ) + ( sg > 0.0 ? 0.5 * Pi : -0.5 * Pi ) ) / ( 2.0 * Pi ),
          cell = floor( beat1 + 0.5 ), v = 2.0 * ( beat1 - cell ), along = Pi / max( rate, 0.3 ), ly = v * along;
    vec2  id = vec2( i, cell );
    float h = hash21( id + 3.0 ), sx = lx < 0.0 ? -1.0 : 1.0, big = sqrt( abs( jx.x * jy.y - jx.y * jy.x ) ); // how
                                                                                                              // much
                                                                                                              // net one
                                                                                                              // unit of
                                                                                                              // the
                                                                                                              // picture
                                                                                                              // holds
    gNear = 1e3;
    gWire = 1.0;
    gWay = vec2( 1.0, 0.0 );
    gThin = 0.0;
    float room = hw / big, fine_w = 0.026 * smoothstep( 0.13, 0.30, room ) + 1e-4; // where the cell narrows to a knot
                                                                                   // its thin wires run out
    // the great wires
    const float W1 = 0.062; // half the thickness of the great wires
    vec2        g_e = vec2( -sx, dhw + sx * dmid ), s_e = vec2( dot( jx, g_e ), dot( jy, g_e ) );
    float       l_e = length( s_e ), d_e = ( hw - abs( lx ) ) / l_e;
    wireAt( d_e, W1, s_e / l_e );
    // where two cells of a column meet a golden clasp holds the wires together
    vec2 g_c = vec2( 0.0, v > 0.0 ? -1.0 : 1.0 ), s_c = vec2( dot( jx, g_c ), dot( jy, g_c ) );
    wireAt( ( 1.0 - abs( v ) ) * along / length( s_c ), W1, s_c / length( s_c ) );
    gThin = 0.026 - fine_w;
    // the measure from the cell's middle to its great wire, 0..1
    float lam = 1.0 - ( hw - abs( lx ) ) / half0, dl = l_e / half0, sort = mod( i + 2.0 * cell + 300.0, 3.0 ),
          pane = 0.0;
    vec2  gl = -s_e / l_e; // the way in which the measure grows, in the picture
    float level1 = 0.62, clock = 0.15 * t + 5.0 * h, wake = 0.5 + 0.5 * sin( 1.05 * t + 6.2831853 * h ), veined = 1.0,
          bass = clamp( audioBassSlow, 0.0, 1.0 );
    wake = wake * wake * ( 3.0 - 2.0 * wake ); // the cell's own waking: shut for a while, open for a while
    if ( sort < 0.5 )
    {
        // the peacock's eye: ring in ring, every second one cut by bars; it widens, so that the rings crowd toward the
        // wire
        float rings = veinsP < 0.5 ? 2.0 : 3.0, bend = 0.72 * wake,
              u = rings * lam * ( 1.0 - bend + bend * lam * lam ) - 2.0 * clock, n = floor( u ), f = u - n,
              du = rings * ( 1.0 - bend + 3.0 * bend * lam * lam ) * dl;
        wireAt( f / du, fine_w, gl );
        wireAt( ( 1.0 - f ) / du, fine_w, -gl );
        pane = mod( n + 300.0, 3.0 );
        if ( pane == 1.0 )
        {
            float bars = 8.0, an = atan( ly * 0.62, lx ) / ( 2.0 * Pi ) * bars, k = fract( an ) - 0.5,
                  arm = length( vec2( lx, ly * 0.62 ) ) / big;
            vec2  sd = normalize( vec2( -ly * 0.62, lx ) + 1e-4 );
            wireAt( ( 0.5 - abs( k ) ) * 2.0 * Pi / bars * arm, fine_w,
                    normalize( vec2( dot( jx, sd ), dot( jy, sd ) ) + 1e-5 ) * -sign( k ) );
            pane += 0.15 * mod( floor( an ) + 24.0, 2.0 );
        }
    }
    else if ( sort < 1.5 )
    {
        // the leaf: a rib, slanting veins that climb, a second, lighter leaf within
        float veins = veinsP < 0.6 ? 2.0 : 3.0, level = mix( 0.26, 0.80, wake ), u = abs( lx ) / hw,
              vp = v * veins + 1.05 * u - 2.4 * clock, n = floor( vp ), f = vp - n;
        vec2  gv = vec2( 1.05 * sx / hw, veins / along - 1.05 * sx * dmid / hw ),
              sv = vec2( dot( jx, gv ), dot( jy, gv ) );
        float lv = length( sv );
        // toward the inner leaf's tips the veins run out, else rib, rim and veins would knot there
        level1 = level;
        veined = smoothstep( 0.07, 0.27, ( hw - ( 1.0 - level ) * half0 ) / big );
        float vein_w = fine_w * veined * smoothstep( 0.02, -0.02, lam - level ) + 1e-4; // the veins belong to the inner
                                                                                        // leaf only
        gThin = 0.026 - vein_w;
        wireAt( f / lv, vein_w, sv / lv );
        wireAt( ( 1.0 - f ) / lv, vein_w, -sv / lv );
        gThin = 0.026 - fine_w;
        vec2 sr = vec2( jx.x - dmid * jx.y, jy.x - dmid * jy.y );
        wireAt( abs( lx ) / length( sr ), fine_w * 1.25, normalize( sr ) * sx );
        wireAt( abs( lam - level ) / dl, fine_w, gl * sign( lam - level ) );
        pane = lam < level ? 3.0 + 0.5 * mod( n + 300.0, 2.0 ) + 0.15 * ( sx > 0.0 ? 1.0 : 0.0 ) : 5.0;
    }
    else
    {
        // the shell fan: scales that rise out of the lower knot, each row between those of the row before
        vec2  e = vec2( lx, ly + 0.66 * along );
        float rho = max( length( e ), 1e-3 ), an = atan( e.x, e.y ), many = 9.0, row = rho / 0.44 - 2.4 * clock;
        for ( int k = -1; k < 3; ++k ) // the inner row's round tops lie over the next row, far out even over two
        {
            float n = floor( row ) + float( k ), sh = 0.5 * mod( n + 400.0, 2.0 ), q = an / ( 2.0 * Pi ) * many + sh,
                  c = floor( q + 0.5 ), dq = ( q - c ) * 2.0 * Pi / many * rho;
            float top_at = max( ( n - 0.42 + 2.4 * clock ) * 0.44, 0.0 ), wide = Pi / many * min( rho, top_at ),
                  over = max( rho - top_at, 0.0 );
            float d = wide - length( vec2( dq, over ) );
            vec2  z = -normalize( vec2( dq, over ) + 1e-4 ), oe = e / rho, g = vec2( oe.y, -oe.x ) * z.x + oe * z.y;
            vec2  s2 = normalize( vec2( dot( jx, g ), dot( jy, g ) ) + 1e-5 );
            wireAt( abs( d ) / big, fine_w, d > 0.0 ? s2 : -s2 );
            pane = 6.0 + 0.5 * mod( n + 400.0, 2.0 ) + 0.15 * mod( c + 44.0, 2.0 );
            if ( d > 0.0 )
                break;
        }
    }
    // the jewel: a drop in the middle of eye and leaf, at the root of the fan
    vec2  jq = vec2( lx, ly + ( sort > 1.5 ? 0.66 * along : 0.0 ) ) / big;
    float size = ( sort < 0.5   ? 0.170
                   : sort < 1.5 ? 0.115
                                : 0.150 )
                 * smoothstep( 0.25, 0.60, hw + ( sort > 1.5 ? 0.3 : 0.0 ) ) * ( 0.70 + 0.16 * bass + 0.50 * wake )
                 / sqrt( max( big, 0.3 ) ),
          jd = length( jq * vec2( 1.0, 0.78 ) ) - size;
    // the panes' colours: every cell two colours of glass, one light and the accent
    vec3 T1 = strong( palOf( 1.0 ) ), T2 = strong( palOf( 2.0 ) ), T3 = strong( palOf( 3.0 ) ),
         T4 = palOf( 4.0 ) * 0.92;
    T1 *= clamp( 0.16 / max( luma( T1 ), 0.01 ), 1.0, 1.8 );
    bool swap = mod( cell + floor( 0.5 * i ) + 300.0, 2.0 ) < 0.5;
    vec3 A = swap ? T1 : T2, B = swap ? T2 : T1, glass;
    if ( pane < 0.5 )
        glass = A;
    else if ( pane < 1.5 )
        glass = mix( B, T4, pane > 1.05 ? 0.22 : 0.0 );
    else if ( pane < 2.5 )
        glass = T3 * 0.90;
    else if ( pane < 5.0 )
        glass = pane < 3.4 ? mix( B, T4, 0.24 ) : B;
    else if ( pane < 6.0 )
        glass = pane < 5.4 ? A : A * 0.62;
    else
        glass = pane < 6.4 ? A * ( pane > 6.1 ? 0.62 : 1.0 ) : pane > 6.6 ? T3 * 0.95
                                                                          : B;
    if ( sort >= 0.5 && sort < 1.5 )
        glass = mix( lam < level1 ? mix( B, T4, 0.12 ) : 0.80 * A, glass, veined );
    glass = matGrain( glass, 0.5 + 0.13 * vec2( lx, ly ) + h * vec2( 3.0, 1.7 ), 3.6, 0.16 );
    glass *= 0.44 / max( luma( glass ), 0.44 ); // clear glass, but never white: it has to keep its colour under the
                                                // lamps
    float gap = max( gNear, 0.0 ), thick = exp( -gap / 0.075 );
    vec2  P = screenP(), l1 = P - vec2( 0.55 * cos( 0.13 * t ), 0.30 * sin( 0.17 * t ) ),
          l2 = P - vec2( 0.65 * cos( 0.09 * t + 2.6 ), 0.34 * sin( 0.12 * t + 1.1 ) );
    float lamp = 0.52 + 0.90 * exp( -3.4 * dot( l1, l1 ) ) + 0.85 * exp( -3.4 * dot( l2, l2 ) );
    vec2  way = rot2( -lean ) * gWay;
    // the glass stands hollow between its wires and thick beside them; the room shines in its skin
    vec3 n1 = matNormal( way * -1.15 * exp( -gap / 0.060 ) + vec2( 0.05, -0.05 ) );
    vec3 col = pow( max( glass, 0.0 ), vec3( 1.0 + 0.8 * thick ) ) * lamp * ( 1.20 - 0.35 * thick );
    col += matRoom( n1, 0.05 ) * ( 0.10 + 0.55 * pow( 1.0 - n1.z, 1.3 ) )
           + glass * 0.30 * max( dot( n1.xy, vec2( -0.55, 0.80 ) ), 0.0 );
    col *= 0.45 + 0.55 * smoothstep( 0.0, 0.040, gNear );
    // the wires, round and golden
    float s1 = clamp( gWire, 0.0, 0.97 );
    vec3  gold = goldOf( normalize( vec3( way * s1, sqrt( 1.0 - s1 * s1 ) ) ) );
    col = mix( col, gold, smoothstep( 0.8 * px, -0.8 * px, gNear ) );
    vec2 jw = rot2( -lean ) * normalize( vec2( dot( jx, jq ), dot( jy, jq ) ) + 1e-5 );
    if ( size > 0.01 )
    {
        float set1 = abs( jd ) - 0.024;
        vec3  gem = matGloss( swap ? T3 : mix( T3, T4, 0.12 ),
                              matNormal( jw * -1.4 * pow( max( jd + size, 0.0 ) / size, 2.0 ) ), 0.05 )
                    * ( 0.5 + 0.5 * smoothstep( 0.0, -0.4 * size, jd ) );
        col *= mix( 0.40, 1.0, smoothstep( 0.0, 0.09, jd ) );
        col = mix( col, gem, smoothstep( px, -px, jd ) );
        col = mix( col, goldOf( matNormal( jw * jd * -55.0 ) ), smoothstep( px, -px, set1 ) );
    }
    matFinish( 1.10 * col );
}
