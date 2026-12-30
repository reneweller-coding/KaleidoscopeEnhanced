#version 330 core
/*****************************************************************************\
 *                              BismuthHoppers.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Bismuth grows: out of the heart of every hopper crystal comes the next one, square with soft corners, winds its
 *  golden stairs in a spiral down to a stone or up to it, wears the oxide's colours on its treads, turns, and
 *  pushes out over its parent and its neighbours.
 *
 *  Giants here, small ones there, and twins sit on their corners.  No two are built alike: one winds round a square
 *  stone, one is a canyon round a long cut bar that stretches as the crystal grows, one is a window of four small
 *  hoppers in one frame.
 *
 *  Why it works: a hopper crystal grows faster at its edges than in its faces, so it is a hollow staircase, and the
 *  staircase of bismuth is a spiral.  The way from the middle is measured in squares with rounded corners; taking
 *  the
 *  angle away from it, one stair a turn, joins every stair to the next one without a seam.  A stair stays where it
 *  was
 *  laid, only the rim goes on.  No crystal grows as far as its neighbour's heart; so a new one always begins in the
 *  court
 *  of the one it will cover, never on a stranger's treads.  Half of the crystals go down like a pit, the others
 *  rise like a
 *  tower, so the light stands on them the other way round.  A bend that keeps angles makes them of unequal size.
 *  Whatever
 *  goes on inside a crystal, its rim stays the same square, so the crystals' order and their shadows know nothing
 *  of it.
 *
 *  The music: the beat's energy makes the crystals grow (integrated); the slow bass makes the stairs steeper; the
 *  swell
 *  thickens the film.
 *
 *  Knobs: sizeP how large the crystals, stairP how broad the stairs, filmP how much oxide colour, schemeP the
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
uniform float stairP;  ///< Stair knob, 0..1.
uniform float filmP;   ///< Film knob, 0..1.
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

/**  Takes the glare out of a pale colour: it grows deeper and more coloured, so that a large body stays a colour in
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

/**  Keeps the muddy corners of the colour circle out of the oxide: a poison green becomes emerald, a lime and an
 * olive mint and sea-green, a brown garnet.
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The colour.
 **/
vec3 cleanHue( vec3 c )
{
    float m = max( max( c.r, max( c.g, c.b ) ), 1e-3 );
    vec3  h = c / m;
    float green = smoothstep( 0.0, 0.35, h.g - 0.78 * h.r ) * max( h.g - h.b, 0.0 );
    h += vec3( -0.45, -0.18, 0.70 ) * green;
    float brown = ( 1.0 - smoothstep( 0.25, 0.80, m ) ) * smoothstep( 0.15, 0.60, h.r - h.b )
                  * smoothstep( 0.0, 0.25, h.r - 0.80 * h.g );
    h *= vec3( 1.0, 1.0 - 0.50 * brown, 1.0 + 0.60 * brown );
    return m * max( h, 0.0 );
}

/**  The colour of one tread: the crystal's two colours follow each other softly along the winding stair, under a film
 * that grows a little thicker with every turn.
 *
 * @param k     How many turns the stair has made there. (in)
 * @param y     How far across the tread, 0..1. (in)
 * @param c     The crystal's colour. (in)
 * @param c2    Its second colour. (in)
 * @param pale  The light one. (in)
 * @param who   The crystal's number. (in)
 * @param more  What else thickens the film. (in)
 *
 * @return
 *   The colour.
 **/
vec3 treadOf( float k, float y, vec3 c, vec3 c2, vec3 pale, float who, float more )
{
    float way = 0.5 + 0.5 * sin( 0.80 * k + 0.25 * y + Tau * who ), high = 0.5 + 0.5 * sin( 1.9 * k + 11.0 * who );
    vec3  col = mix( c, c2, smoothstep( 0.30, 0.75, way ) );
    col = mix( col, pale, 0.60 * smoothstep( 0.88, 1.0, high ) );
    col = mix( col, 0.90 * pow( col, vec3( 1.25 ) ), smoothstep( 0.24, 0.05, high ) );
    vec3 film = matFilm( 0.95 + 0.075 * k + 0.22 * y + 0.45 * who + more );
    film = max( mix( vec3( luma( film ) ), film, 1.45 ), 0.0 ); // never the white of a film that is too thin
    // what has no colour of its own shows the oxide's most
    float plain = 1.0
                  - ( max( col.r, max( col.g, col.b ) ) - min( col.r, min( col.g, col.b ) ) )
                        / max( max( col.r, max( col.g, col.b ) ), 0.05 );
    col = cleanHue( mix( col, film * ( 0.22 + 1.00 * luma( col ) ) * 1.4,
                         clamp( 0.10 + 0.30 * filmP + 0.45 * smoothstep( 0.35, 0.95, plain ), 0.0, 0.85 ) ) );
    // where the film's hue is the opposite of the crystal's they would put each other out: such a grey gets its colour
    // back, and what is very dark a little light
    float l = luma( col ), top = max( col.r, max( col.g, col.b ) ),
          full = ( top - min( col.r, min( col.g, col.b ) ) ) / max( top, 0.02 );
    col = max( mix( vec3( l ), col, 1.0 + 1.3 * ( 1.0 - smoothstep( 0.20, 0.65, full ) ) ), 0.0 );
    return col * ( 1.0 + 0.55 * ( 1.0 - smoothstep( 0.03, 0.20, l ) ) );
}

/**  How far a crystal has grown.
 *
 * @param age  Its age in generations, 0..2. (in)
 *
 * @return
 *   Half its side.
 **/
float grownTo( float age )
{
    return 0.80 * ( 1.0 - exp( -2.6 * max( age, 0.0 ) ) );
}

/**  A crystal of one generation.
 *
 * @param g     Its place in the lattice. (in)
 * @param e     0 the present generation, 1 the one before. (in)
 * @param t     The clock. (in)
 * @param age   Its age, 0..2. (out)
 * @param who   Its number. (out)
 * @param born  When it began, in the clock's time. (out)
 * @param dir   Where its first axis points. (out)
 *
 * @return
 *   Its middle.
 **/
vec2 crystalAt( vec2 g, int e, float t, out float age, out float who, out float born, out vec2 dir )
{
    vec2  h = hash22( g + 97.0 );
    float rate = 0.88 + 0.24 * h.x, off = 9.0 * h.y, ph = t * rate + off, num = float( int( floor( ph ) ) - e );
    age = ph - num;
    born = ( num - off ) / rate;
    who = hash21( g + 6.1 * num );
    float a = 0.80 * ( fract( who * 11.0 ) - 0.5 ) + ( fract( who * 3.0 ) < 0.5 ? 0.45 : -0.45 ) * ( age - 1.0 );
    dir = vec2( cos( a ), sin( a ) );
    return g + 0.5 + 0.07 * ( hash22( g + 7.9 ) - 0.5 );
}

/**  The way from a crystal's heart, measured in squares with soft corners.
 *
 * @param o     The place in the crystal's own frame. (in)
 * @param grad  How the way grows there. (out)
 *
 * @return
 *   The way.
 **/
float squareAt( vec2 o, out vec2 grad )
{
    vec2  a = abs( o ) + 1e-5, a2 = a * a, a5 = a2 * a2 * a;
    float f = pow( a5.x + a5.y, 0.2 ), f4 = f * f * f * f;
    grad = a2 * a2 / f4 * sign( o );
    return f;
}

/**  The small crystals that sit on a large one: two at most, on opposite corners.
 *
 * @param o     The place in the large crystal's frame. (in)
 * @param r     Half the large one's side. (in)
 * @param who   Its number. (in)
 * @param size  Half the small one's side. (out)
 *
 * @return
 *   The place from the small one's middle, in the same frame.
 **/
vec2 twinAt( vec2 o, float r, float who, out float size )
{
    vec2  to = fract( who * 41.0 ) < 0.5 ? vec2( 1.0, 1.0 ) : vec2( 1.0, -1.0 );
    float s = dot( o, to ) > 0.0 ? 1.0 : -1.0, big = s > 0.0 ? 0.30 : fract( who * 17.0 ) < 0.55 ? 0.19
                                                                                                 : 0.0;
    size = r * big * smoothstep( 0.22, 0.62, r );
    return o - s * to * r * ( s > 0.0 ? 0.80 : 0.86 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float scale = mix( 1.52, 1.95, sizeP ), t = 0.068 * sceneTime + 0.085 * audioAdvance,
          turn_all = 0.40 + 0.010 * sceneTime;
    // a bend that keeps angles: giants here, small ones there
    const float KB = 1.6, AB = 0.36;
    vec2 p = rot2( turn_all ) * screenP(), s = vec2( KB * p.x + 0.042 * sceneTime + Tau * startSeed.x, KB * p.y );
    float       e1 = exp( s.y ), ch = 0.5 * ( e1 + 1.0 / e1 ), sh = 0.5 * ( e1 - 1.0 / e1 );
    vec2        bent = vec2( 1.0 + AB * cos( s.x ) * ch, -AB * sin( s.x ) * sh );
    p = scale * ( p + AB / KB * vec2( sin( s.x ) * ch, cos( s.x ) * sh ) ) + vec2( 0.021, 0.015 ) * sceneTime;
    float wide_all = length( bent ), lean = turn_all - atan( bent.y, bent.x );
    mat2  back = rot2( -lean ); // into the picture
    float px = scale * wide_all / resolution.y, age, who, born, b_age = 1.0, b_who = 0.0, b_born = -1e5, b_f = 0.0;
    vec2  base = floor( p ), dir, b_dir = vec2( 1.0, 0.0 ), b_o = vec2( 1.0, 0.0 ), b_g = b_o, b_q = b_o, grad;
    float b_r = 0.5, b_twin = 0.0, b_small = 0.0;
    for ( int j = -2; j <= 2; ++j )
        for ( int i = -2; i <= 2; ++i )
            for ( int e = 0; e < 2; ++e )
            {
                vec2  q = p - crystalAt( base + vec2( i, j ), e, t, age, who, born, dir );
                float r = grownTo( age );
                if ( born < b_born || dot( q, q ) > 2.6 * r * r )
                    continue;
                vec2  o = vec2( dot( q, dir ), dir.x * q.y - dir.y * q.x );
                float f = squareAt( o, grad ), small0;
                vec2  o2 = twinAt( o, r, who, small0 ), grad2;
                float f2 = squareAt( o2, grad2 );
                if ( f2 < small0 )
                {
                    b_age = age;
                    b_f = f2;
                    b_g = grad2;
                    b_o = o2;
                    b_who = who;
                    b_born = born;
                    b_dir = dir;
                    b_r = small0;
                    b_twin = 1.0;
                }
                else if ( f < r )
                {
                    b_age = age;
                    b_f = f;
                    b_g = grad;
                    b_o = o;
                    b_who = who;
                    b_born = born;
                    b_dir = dir;
                    b_r = r;
                    b_twin = 0.0;
                    b_q = o2;
                    b_small = small0;
                }
            }
    // the crystals that stand higher throw their shadow
    vec2  to_lamp = rot2( lean ) * vec2( -0.060, 0.080 );
    float dark = 1.0;
    for ( int j = -2; j <= 2; ++j )
        for ( int i = -2; i <= 2; ++i )
            for ( int e = 0; e < 2; ++e )
            {
                vec2  q = p - crystalAt( base + vec2( i, j ), e, t, age, who, born, dir ), w = q + to_lamp;
                float r = grownTo( age );
                if ( born <= b_born + 1e-3 || dot( q, q ) > 2.6 * ( r + 0.20 ) * ( r + 0.20 ) )
                    continue;
                float strong = smoothstep( 0.0, 0.12, r ), small0;
                vec2  ow = vec2( dot( w, dir ), dir.x * w.y - dir.y * w.x ),
                      oq = vec2( dot( q, dir ), dir.x * q.y - dir.y * q.x ), o2 = twinAt( ow, r, who, small0 );
                float over = min( squareAt( ow, grad ) - r,
                                  squareAt( o2, grad ) - small0 + ( small0 > 0.0 ? 0.0 : 9.0 ) ),
                      d = squareAt( oq, grad ) - r;
                o2 = twinAt( oq, r, who, small0 );
                d = min( d, squareAt( o2, grad ) - small0 + ( small0 > 0.0 ? 0.0 : 9.0 ) );
                dark = min( dark, 1.0 - 0.66 * strong * smoothstep( 0.10, -0.06, over ) );
                dark *= mix( 1.0, 0.60 + 0.40 * smoothstep( 0.0, 0.05, d ), strong );
            }
    // a twin throws its shadow on the crystal that bears it
    if ( b_twin < 0.5 && b_small > 0.0 )
    {
        vec2 light0 = rot2( lean ) * vec2( -0.045, 0.060 );
        light0 = vec2( dot( light0, b_dir ), b_dir.x * light0.y - b_dir.y * light0.x );
        dark *= 1.0
                - 0.62 * smoothstep( 0.0, 0.10, b_small )
                      * smoothstep( 0.07, -0.04, squareAt( b_q + light0, grad ) - b_small );
        dark *= 0.62 + 0.38 * smoothstep( 0.0, 0.04, squareAt( b_q, grad ) - b_small );
    }
    if ( b_twin > 0.5 )
        b_who = fract( b_who * 7.7 + 0.31 );
    // how it is built inside: round a square stone, as a canyon round a long bar, or as a window of four.  The rim
    // knows nothing of it: rim_f and rim_g are the crystal's own square, bF, bG and bO what the stairs wind round.
    // quick is how much faster the angle runs along each axis, mirror what turns a direction in a folded quarter back.
    const float Bar = 0.30; // the bar's half length, half the crystal's side being 1
    float       r = b_r, build = b_twin > 0.5 ? 0.0 : fract( b_who * 23.0 ), rim_f = b_f, room = r, swap = 0.0;
    vec2        rim_g = b_g, quick = vec2( 1.0 ), mirror = vec2( 1.0 );
    if ( build > 0.68 )
    {
        mirror = vec2( b_o.x < 0.0 ? -1.0 : 1.0, b_o.y < 0.0 ? -1.0 : 1.0 );
        room = 0.5 * r;
        b_o = abs( b_o ) - room;
        b_f = squareAt( b_o, b_g );
        swap = mirror.x * mirror.y < 0.0 ? 1.0 : 0.0;
        b_who = fract( b_who + 0.37 * swap );
    }
    else if ( build > 0.30 )
    {
        // near the bar the squares are drawn out along one axis, at the rim they are square again
        bool  lying = fract( b_who * 47.0 ) < 0.5;
        vec2  o = lying ? b_o : b_o.yx;
        float over = abs( o.x ) - Bar * r, ease0 = 0.17 * r,
              into = clamp( ( over + ease0 ) / ( 2.0 * ease0 ), 0.0, 1.0 ); // the turn begins softly
        quick.x = into / ( 1.0 - Bar );
        o.x = ( o.x < 0.0 ? -1.0 : 1.0 ) * ( over > ease0 ? over : ease0 * into * into ) / ( 1.0 - Bar );
        b_f = squareAt( o, b_g );
        b_g.x *= quick.x;
        b_o = o;
        if ( !lying )
        {
            b_o = b_o.yx;
            b_g = b_g.yx;
            quick = quick.yx;
        }
    }
    float whole = room < 0.75 * r ? 0.0 : 1.0, rim_l = max( length( rim_g ), 0.3 ), rim = ( r - rim_f ) / rim_l,
          gl = max( length( b_g ), 0.3 );
    float hand = fract( b_who * 5.0 ) < 0.5 ? 1.0 : -1.0, rise = fract( b_who * 19.0 ) < 0.62 ? 1.0 : -1.0;
    // the spiral stairs
    float stair = mix( 0.132, 0.185, stairP ) * ( b_twin > 0.5 ? 0.60 : mix( 0.64, 1.0, whole ) ),
          winds = hand * atan( b_o.y, b_o.x ) / Tau, x = b_f / stair - winds, k = floor( x ), y = x - k;
    vec2  round0 = hand * vec2( -b_o.y, b_o.x ) * quick / max( dot( b_o, b_o ), 1e-4 ) / Tau, dx = b_g / stair - round0;
    float steep_x = max( length( dx ), 1e-3 ), wide = 1.0 / steep_x, at = y * wide; // the tread's breadth, and how far
                                                                                    // across it
    vec2 out_o = mirror * dx / steep_x,
         outw = vec2( b_dir.x * out_o.x - b_dir.y * out_o.y, b_dir.y * out_o.x + b_dir.x * out_o.y );
    outw = back * outw;
    vec2 along = vec2( -outw.y, outw.x );
    // colours; the window's quarters take turns
    float turn = fract( 0.57 * b_born + 0.27 * b_who + 0.42 * swap ), body = turn < 0.46 ? 1.0 : turn < 0.82 ? 2.0
                                                                                                             : 3.0,
          more = 0.25 * clamp( audioSwell, 0.0, 1.0 );
    vec3  c = cleanHue( deeper( palOf( body ) ) ), c2 = body == 1.0 ? cleanHue( deeper( palOf( 2.0 ) ) ) : palOf( 1.0 ),
          pale = palOf( 4.0 );
    vec3  tread = matGrain( treadOf( k + winds, y, c, c2, pale, b_who, more ), 0.5 + 0.3 * b_o + b_who, 3.0, 0.08 );
    // the risers are gold; in a palette that has gold already they are silver, or the picture were brown
    vec3 warm = palOf( 2.0 ), metal0 = mix( vec3( 1.0, 0.72, 0.34 ), vec3( 0.80, 0.87, 0.97 ),
                                            smoothstep( 0.17, 0.25, min( warm.r, warm.g ) - warm.b ) );
    // from the stair's foot outward: the riser, its rounded nose, the tread; a pit's riser looks inward, a tower's
    // outward
    float riser = min( 0.30 * wide, 0.044 ), nose = min( 0.014, 0.4 * riser ),
          high = 1.05 + 0.6 * clamp( audioBassSlow, 0.0, 1.0 );
    float z = rise > 0.0 ? at : wide - at; // counted from the lower side of the step
    float fall = 1.0 - smoothstep( riser - nose, riser + nose, z );
    float gloss0 = 0.06 + 0.16 * smoothstep( 0.55, 1.0, z / wide );
    vec2  slope = outw * rise * ( gloss0 + fall * high )
                  - outw * rise * 0.30 * smoothstep( wide * 0.45, riser, z ) * ( 1.0 - fall );
    // a tread is brushed along the stair on one crystal, across it on the next
    vec3 n = matNormal( slope ), n_flat = matNormal( outw * rise * gloss0 ), n_steep = matNormal( outw * rise * high );
    vec2 brush = fract( b_who * 31.0 ) < 0.5 ? along : outw;
    vec3 top = 0.54 * matGloss( tread, n, 0.12 )
               + 0.44 * matSatin( tread, brush, n_flat, 2.2 + 0.25 * sin( 0.17 * sceneTime + 9.0 * b_who ) );
    // one engraved line near the outer edge of the tread
    float cut = abs( wide - z - 0.020 ) - max( 0.0030, 0.8 * px );
    top *= 1.0 - 0.45 * smoothstep( px, -px, cut ) * smoothstep( 8.0 * px, 16.0 * px, wide );
    vec3 front = ( matMetal( metal0, mix( n_steep, n, 0.5 ), 0.34 ) + 0.10 * metal0 )
                 * ( 0.80 + 0.60 * smoothstep( 0.0, riser, z ) );
    vec3 lit = mix( top, front, smoothstep( px, -px, z - riser ) );
    // a step higher up shades the tread at its foot; the pit is darker toward its bottom, the tower lighter
    float toward = dot( outw * rise, vec2( -0.6, 0.8 ) ), reach = 0.035 + 0.06 * max( toward, 0.0 );
    lit *= mix( 1.0 - 0.60 * clamp( 0.35 + toward, 0.0, 1.0 ), 1.0, smoothstep( 0.0, reach, wide - z ) );
    lit *= 0.80 + 0.20 * smoothstep( 0.0, 2.5 * px, abs( z - riser ) );
    // a fine crease at the foot of every riser, or the edge would be stepped
    lit *= 0.35 + 0.65 * smoothstep( 0.0, 2.2 * px, min( at, wide - at ) );
    float deep = smoothstep( 0.0, 0.75, b_f * r / room );
    lit *= rise > 0.0 ? 0.78 + 0.22 * deep : 1.10 - 0.14 * deep;
    // the window's cross: the four small rims meet, and where their round corners leave a place there is enamel
    vec2 g0 = mirror * b_g / gl;
    g0 = back * vec2( b_dir.x * g0.x - b_dir.y * g0.y, b_dir.y * g0.x + b_dir.x * g0.y );
    if ( whole < 0.5 )
    {
        float bar = 0.020 * smoothstep( 0.0, 0.30, r ), in0 = ( room - b_f ) / gl,
              bend = clamp( ( in0 - 0.4 * bar ) / max( 0.6 * bar, 1e-4 ), -1.0, 1.0 )
                     * smoothstep( -0.8 * bar, 0.0, in0 );
        lit *= 0.45 + 0.55 * smoothstep( 0.0, 0.030, in0 - bar );
        lit = mix( lit, matMetal( metal0, matNormal( g0 * bend * 1.1 * smoothstep( 6.0 * px, 18.0 * px, bar ) ), 0.30 ),
                   smoothstep( px, -px, in0 - bar ) );
        float well = -in0 - 0.8 * bar; // how far out in the little star between the four
        lit = mix( lit,
                   polished( deeper( palOf( 3.0 ) ), matNormal( g0 * 0.6 * matRound( well, 0.03 ) ), 0.5 )
                       * ( 0.40 + 0.60 * smoothstep( 0.0, 0.03, well ) ),
                   smoothstep( -px, px, well ) );
    }
    // the outermost rim: a rounded golden bead
    float brim = 0.030 * smoothstep( 0.0, 0.30, r ),
          crown = clamp( ( rim - 0.5 * brim ) / max( 0.5 * brim, 1e-4 ), -1.0, 1.0 );
    vec2  edge = back * vec2( b_dir.x * rim_g.x - b_dir.y * rim_g.y, b_dir.y * rim_g.x + b_dir.x * rim_g.y ) / rim_l;
    float thick = smoothstep( 6.0 * px, 18.0 * px, brim );
    lit *= 0.45 + 0.55 * smoothstep( 0.0, 0.035, rim - brim );
    lit = mix( lit, matMetal( metal0, matNormal( edge * crown * mix( 0.3, 1.3, thick ) ), mix( 0.8, 0.28, thick ) ),
               smoothstep( px, -px, rim - brim ) );
    // the heart: a clear stone in gold, cut in steps like the crystal itself: a table and two rows of facets
    float R = min( ( whole < 0.5 ? 0.066 : build > 0.30 ? 0.074
                                                        : 0.092 )
                       * ( 1.0 - exp( -7.0 * r ) ),
                   0.36 * room ),
          wire = 0.26 * R, d = ( b_f - R ) / gl;
    lit *= mix( 1.0, 0.30 + 0.70 * smoothstep( 0.0, 0.05, d - wire ), smoothstep( 0.0, 0.04, R ) );
    vec2 cut_to = mirror
                  * ( abs( b_g.x ) > abs( b_g.y ) ? vec2( b_g.x < 0.0 ? -1.0 : 1.0, 0.0 )
                                                  : vec2( 0.0, b_g.y < 0.0 ? -1.0 : 1.0 ) );
    cut_to = back * vec2( b_dir.x * cut_to.x - b_dir.y * cut_to.y, b_dir.y * cut_to.x + b_dir.x * cut_to.y );
    float a = b_f / max( R, 1e-4 ), soft = clamp( px / max( R, 1e-4 ), 0.01, 0.3 ),
          row1 = smoothstep( 0.46 - soft, 0.46 + soft, a ), row2 = smoothstep( 0.78 - soft, 0.78 + soft, a );
    vec3  stone = palOf( body == 3.0 ? 1.0 : 3.0 );
    stone = hueTurn( stone, -0.10 * sin( hueP ) );
    stone = hueTurn( pow( stone / max( max( stone.r, max( stone.g, stone.b ) ), 0.05 ), vec3( 1.9 ) ),
                     0.10 * sin( hueP ) );
    // the light that enters on the lamp's side comes out on the other one
    vec3 gem = polished( stone, matNormal( -cut_to * ( 0.42 * row1 + 0.62 * row2 ) ), 1.0 )
               * mix( 0.80 + 0.36 * dot( cut_to, vec2( 0.6, -0.8 ) ), 1.0, row1 );
    gem += 0.22 * ( 0.3 + stone )
           * ( smoothstep( 0.05 + soft, 0.02, abs( a - 0.46 ) ) + smoothstep( 0.05 + soft, 0.02, abs( a - 0.78 ) ) );
    vec3 hoop = matMetal( metal0,
                          matNormal( -g0 * clamp( ( d - 0.5 * wire ) / max( 0.5 * wire, 1e-4 ), -1.0, 1.0 ) * 1.2
                                     * smoothstep( 5.0 * px, 16.0 * px, wire ) ),
                          0.3 );
    lit = mix( lit, mix( hoop, gem, smoothstep( px, -px, d ) ),
               smoothstep( px, -px, d - wire ) * smoothstep( 0.002, 0.010, R ) );
    lit *= dark * smoothstep( 0.0, min( 1.8 * px, 0.3 * r ), rim );
    matFinish( richer( 1.48 * lit ) );
}
