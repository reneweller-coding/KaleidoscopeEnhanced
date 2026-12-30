#version 330 core
/*****************************************************************************\
 *                              StarStraps.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  A cupola of interlaced star straps seen from below, without an end: broad satin straps with a sunken way and
 *  lozenges let into it run over and under each other round twelve-, six- and four-pointed stars, small as a thumb
 *  at the top and larger than the picture's half at its edge.
 *
 *  Every star is closed by a shutter of curved satin blades; one after the other they open and close in waves that
 *  go round the cupola, and in the opening a second, smaller star turns the other way round a cut stone.  One rises
 *  into it for ever, and the stars open from needles to broad blunt ones as they come nearer.  At the top hangs a
 *  dark lacquer bowl in a brushed rim.
 *
 *  Why it works: the plane is laid with twelve-, six- and four-cornered plates.  Through the middle of every edge
 *  two
 *  straps cross at one angle, run on inward and bend where they meet the strap of the next edge.  The angle belongs
 *  to
 *  the edge, so the plates on both sides agree on it and no strap ever breaks, whatever the angles do; and since
 *  every
 *  strap leaves an edge above and reaches the next one below, the weave is right everywhere.  The logarithm wraps
 *  this plane round a
 *  point: one of the lattice's own steps becomes a full turn, so it closes without a seam and every star keeps its
 *  shape at every
 *  size.  From the angle follows how far the straps leave a star's middle free, and so far each shutter is seen.
 *
 *  The music: the beat's energy draws one upward and carries the waves of opening on (integrated); the swell makes
 *  them deeper; the
 *  slow bass makes the straps broader.
 *
 *  Knobs: sizeP how many stars to a round, openP how sharp the stars are at rest, strapP how broad the straps,
 *  schemeP the palette.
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
uniform float openP;   ///< Open knob, 0..1.
uniform float strapP;  ///< Strap knob, 0..1.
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
const float  Pi = 3.14159265;          ///< Pi.
const float  Edge = 0.2113249;         ///< The plates' edge, the twelve-cornered ones 1 apart.
const vec2   Lamp = vec2( -0.6, 0.8 ); ///< Where the light comes from.
vec2         gStep;                    ///< The lattice's step that is a full turn round the top.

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

/**  Where a place of the lattice lies round the cupola and up it; waves must be whole ones round it.
 *
 * @param m  The place. (in)
 *
 * @return
 *   Turns round it, and the way up in stars.
 **/
vec2 round0( vec2 m )
{
    return vec2( dot( m, gStep ) / dot( gStep, gStep ), ( m.y * gStep.x - m.x * gStep.y ) / length( gStep ) );
}

/**  The angle between an edge and the straps that cross it.
 *
 * @param m  The edge's middle in the plane. (in)
 * @param t  The clock. (in)
 *
 * @return
 *   The angle, 0.80 (blunt; below 0.785 two straps of a square would miss each other) .. 1.28 (sharp).
 **/
float opening( vec2 m, float t )
{
    vec2  c = round0( m );
    float w = 0.6 * sin( 2.0 * Pi * c.x + 1.35 * c.y - 0.85 * t ) + 0.5 * sin( 4.0 * Pi * c.x - 1.05 * c.y - 0.66 * t );
    return 1.04 + 0.24 * tanh( ( 1.25 + 0.35 * clamp( audioSwell, 0.0, 1.0 ) ) * w + mix( -0.25, 0.25, openP ) );
}

/**  How deep a place lies inside a plate.
 *
 * @param q    The place from the plate's middle. (in)
 * @param n    The plate's corners. (in)
 * @param apo  From its middle to an edge. (in)
 * @param a0   The direction of its first edge. (in)
 *
 * @return
 *   The distance to the nearest edge, negative outside.
 **/
float inside( vec2 q, float n, float apo, float a0 )
{
    float s = 2.0 * Pi / n, a = mod( atan( q.y, q.x ) - a0 + 0.5 * s, s ) - 0.5 * s;
    return apo - length( q ) * cos( a );
}

/**  Lacquer under one lamp: a clean colour, one window with sharp edges in it, a breath of light round the rim; no
 * picture of the room.
 *
 * @param base  The colour. (in)
 * @param n     The normal. (in)
 *
 * @return
 *   The lit colour.
 **/
vec3 lacquer( vec3 base, vec3 n )
{
    vec3  r = reflect( vec3( 0.0, 0.0, -1.0 ), n );
    vec2  q = rot2( 0.42 ) * r.xy;
    float dif = max( dot( n, vec3( -0.4242, 0.5657, 0.7071 ) ), 0.0 ), rim = pow( 1.0 - clamp( n.z, 0.0, 1.0 ), 3.0 ),
          up = 0.5 + 0.5 * dot( r.xy, vec2( -0.5, 0.86 ) );
    float win = smoothstep( 0.17, 0.13, abs( q.x + 0.42 ) ) * smoothstep( 0.56, 0.50, abs( q.y - 0.22 ) );
    return base * ( 0.32 + 1.00 * dif + 0.55 * rim * up ) + vec3( 1.0, 0.97, 0.92 ) * win * ( 0.30 + 0.60 * rim );
}

/**  The third colour: the palette's accent, or, where that is only a paler kind of one of the other two, one that is
 * of its own hue.
 *
 * @return
 *   The colour.
 **/
vec3 thirdOf()
{
    int s = clamp( int( schemeP * 14.999 ), 0, 14 );
    if ( s == 4 || s == 7 )
        return vec3( 0.96, 0.66, 0.20 );
    if ( s == 5 || s == 12 )
        return vec3( 0.98, 0.72, 0.24 );
    if ( s == 9 || s == 14 )
        return vec3( 0.82, 0.15, 0.28 );
    return palOf( 3.0 );
}

/**  A palette's colour made fit for a large body: neither so dark that its folds drown nor so pale that it glares.
 *
 * @param c   The colour. (in)
 * @param lo  Its least brightness. (in)
 * @param hi  Its greatest. (in)
 *
 * @return
 *   The colour.
 **/
vec3 bodyOf( vec3 c, float lo, float hi )
{
    float l = max( luma( c ), 0.02 ), k = clamp( l, lo, hi ) / l;
    vec3  d = c * k;
    return max( mix( vec3( luma( d ) ), d, 1.0 + 0.9 * smoothstep( 0.45, 0.80, l ) ), 0.0 );
}

/**  A shutter of curved satin blades, each tucked under the next all the way round.
 *
 * @param q     The place from its middle. (in)
 * @param n     How many blades, an even number. (in)
 * @param R     Its size. (in)
 * @param spin  How far it is turned. (in)
 * @param bend  How much the blades are curved, in half turns to its edge. (in)
 * @param gape  How far it is open, 0..0.7 of its size. (in)
 * @param one   The colour of every other blade. (in)
 * @param two   The colour of the rest. (in)
 * @param gem   The stone's. (in)
 * @param px    A pixel. (in)
 * @param back  From the lattice's directions to the picture's. (in)
 *
 * @return
 *   The colour.
 *
 * When it opens they draw back from the middle and leave a hole of as many sides as there are blades; in the depth
 * below turns a second, smaller star of blades the other way round a cut stone.  What comes near shows more of itself:
 * every other blade is fluted, the rest are pressed like feathers.
 **/
vec3 shutter( vec2 q, float n, float R, float spin, float bend, float gape, vec3 one, vec3 two, vec3 gem, float px,
              mat2 back )
{
    float r = max( length( q ), 1e-4 ), high = 2.0 * R / ( px * resolution.y ), hole = gape * R, sunk = 0.0, lit = 1.0;
    vec2  o = q / r;
    // the blade that lies uppermost here: its inner edge is a tangent of the hole, drawn on beyond the corner over its
    // neighbour
    float s = 2.0 * Pi / n, a = atan( q.y, q.x ) - spin + bend * r / R, u = ( a - acos( min( hole / r, 1.0 ) ) ) / s,
          k = floor( u ) + 1.0, e = r * cos( a - k * s ) - hole;
    vec3  below = vec3( 0.0 );
    if ( e < 0.0 )
    {
        // through the hole: the smaller star, half as large, the other way round, in the shadow of the blades' edges
        sunk = 1.0;
        vec2 z = q + 0.10 * hole * ( transpose( back ) * vec2( -0.6, 0.8 ) );
        lit = mix(
            0.42, 1.0,
            smoothstep( 0.0, 0.30 * R, hole - length( q + 0.22 * hole * ( transpose( back ) * vec2( 0.6, -0.8 ) ) ) ) );
        R *= 0.66;
        spin = -1.7 * spin;
        bend = -0.8 * bend;
        r = max( length( z ), 1e-4 );
        o = z / r;
        q = z;
        hole = 0.0;
        a = atan( q.y, q.x ) - spin + bend * r / R;
        u = ( a - 0.5 * Pi ) / s;
        k = floor( u ) + 1.0;
        e = r * cos( a - k * s );
        vec3 swap0 = one;
        one = gem;
        two = 0.55 * swap0;
    }
    float v = u - floor( u ), rho = r / R, c = min( hole / r, 0.995 ),
          turn1 = bend / R - c / ( r * sqrt( 1.0 - c * c ) ); // how the blades' number grows outward, times s
    vec2  g = vec2( -o.y, o.x ) / r + o * turn1;
    float gl = length( g ), room = min( s / gl, 0.6 * R ); // a blade's breadth here
    vec2  across = g / gl, along = vec2( across.y, -across.x ), press = vec2( 0.0 );
    along *= dot( along, o ) < 0.0 ? -1.0 : 1.0;
    bool  dark = mod( k + 4.0 * n, 2.0 ) < 0.5;
    float near0 = smoothstep( 0.12, 0.28, high ), c0 = v - 0.55, deep = 1.0;
    vec3  tone = dark ? one : two;
    if ( dark )
    {
        float w = 3.0 * v, ok = smoothstep( 4.0 * px, 10.0 * px, room / 3.0 ) * near0;
        press = across * -0.55 * sin( 2.0 * Pi * w ) * ok;
        deep = mix( 1.0, 0.80 + 0.20 * smoothstep( 1.0, 0.3, cos( 2.0 * Pi * w ) ), ok );
        // a cord of the other colour is let in along the free edge
        float ec = 1.2 * px / room, cord = abs( v - 0.84 );
        tone = mix( tone, 1.15 * two, near0 * smoothstep( 0.035 + ec, 0.035 - ec, cord ) );
        deep *= 1.0 - 0.5 * near0 * smoothstep( 0.02 + ec, 0.0, abs( cord - 0.040 ) );
    }
    else
    {
        // the feather: a frame, a midrib, and ribs that slant from it outward
        const float Ribs = 13.0;
        float       side = c0 < 0.0 ? -1.0 : 1.0, w = Ribs * rho - 2.4 * abs( c0 ), f = w - floor( w ),
                    ok = smoothstep( 4.0 * px, 9.0 * px, R / Ribs ) * near0;
        float       field = smoothstep( 0.37, 0.34, abs( c0 ) ), keel = smoothstep( 0.075, 0.045, abs( c0 ) );
        vec2        way = normalize( along * Ribs / R - across * side * 2.4 / room );
        press = ok
                * ( field * ( 1.0 - keel ) * way * 0.85 * ( 1.0 - 2.0 * f ) * abs( 1.0 - 2.0 * f )
                    - keel * across * 9.0 * c0 );
        deep = 1.0
               - ok
                     * max( 0.50 * smoothstep( 0.035, 0.0, abs( abs( c0 ) - 0.38 ) ),
                            0.38 * field * ( 1.0 - keel ) * smoothstep( 0.16, 0.0, min( f, 1.0 - f ) ) );
        tone = mix( tone, 0.72 * tone, ok * field * ( 1.0 - keel ) );
    }
    // the edge that lies on the next blade is rounded and bright, and a hem runs along the hole
    float hem = sunk > 0.5 ? 1.0 : smoothstep( 0.0, 0.035 * R + px, e );
    vec2  lip = sunk > 0.5 ? vec2( 0.0 )
                           : ( cos( a - k * s ) * o - sin( a - k * s ) * vec2( -o.y, o.x ) ) * 0.9
                                 * ( 1.0 - smoothstep( 0.0, 0.07 * R, e ) );
    vec3  m = matNormal( back * ( across * mix( -0.75, 0.62, v ) + press + lip ) );
    vec3  col = deep
                * ( 0.95 * matSatin( tone, back * along, m, 2.2 )
                    + tone * ( 0.20 + 0.72 * max( dot( m, vec3( -0.4242, 0.5657, 0.7071 ) ), 0.0 ) ) );
    float shade = mix( 0.42, 1.0, smoothstep( 0.0, 0.30, v ) ) * mix( 0.80, 1.0, smoothstep( 1.0, 0.94, v ) ),
          seen = smoothstep( 2.5 * px, 7.0 * px, room );
    col = mix( 0.42 * ( one + two ), col * shade, seen ) * mix( 0.45, 1.0, hem )
          * mix( 0.35, 1.0, smoothstep( 0.0, 0.10, rho ) );
    if ( sunk > 0.5 )
    {
        // the stone: a table, and round it a crown of facets, each with its own slope
        float K = 0.30 * R, d = 1e3, g8 = Pi / 4.0, b = mod( atan( q.y, q.x ) - spin + 0.5 * g8, g8 ) - 0.5 * g8,
              y = r * cos( b ) / K;
        float ab = atan( q.y, q.x ) - b; // the facet's own direction
        vec2  fo = vec2( cos( ab ), sin( ab ) );
        // under the table one sees the lower facets: a star, half a facet turned against the crown
        float inner = abs( b ) / ( 0.5 * g8 ), star0 = smoothstep( 0.03, -0.03, y - 0.52 * mix( 0.42, 1.0, inner ) );
        vec3  sn = matNormal( back * -fo * ( y < 0.55 ? 0.30 * star0 * sign( 0.5 - y ) : y < 0.80 ? 0.55
                                                                                                  : 1.25 ) );
        vec3  stone = lacquer( two * 2.0, sn ) * ( y < 0.55 ? mix( 0.80, 1.35, star0 ) : 1.0 )
                      * ( 1.0 - 0.35 * smoothstep( 0.03, 0.0, min( abs( y - 0.55 ), abs( y - 0.80 ) ) ) );
        col *= mix( 0.35, 1.0, smoothstep( 0.95, 1.5, y ) );
        col = mix( col * lit, stone * mix( 1.0, lit, 0.4 ), smoothstep( px, -px, ( y - 1.0 ) * K ) );
    }
    return col;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float t = 0.72 * sceneTime + 1.25 * audioAdvance, up = 0.052 * sceneTime + 0.075 * audioAdvance;
    vec2  z = screenP();
    gStep = sizeP < 0.34 ? vec2( 2.5, 0.8660254 ) : sizeP < 0.67 ? vec2( 3.0, 0.0 )
                                                                 : vec2( 3.0, 1.7320508 ); // whole steps of the lattice
    float seat = 2.0 * Pi * startSeed.x + 0.031 * sceneTime;
    vec2  a = 0.20
              * vec2( 1.5 * sin( 0.047 * sceneTime + 6.28 * startSeed.y ),
                      sin( 0.039 * sceneTime + 6.28 * startSeed.z ) ),
          b = a + 1.75 * vec2( cos( seat ), sin( seat ) );
    vec2  da = z - a, db = z - b, w = cdiv( da, db ), dl = cdiv( a - b, cmul( da, db ) );
    vec2  ze = vec2( 0.5 * log( max( dot( w, w ), 1e-14 ) ) - up, atan( w.y, w.x ) + 0.020 * sceneTime ),
          unit = vec2( gStep.y, -gStep.x ) / ( 2.0 * Pi );
    vec2  p = cmul( unit, ze ), f = cmul( unit, dl ); // unit = step / (2 pi i): once round is one step
    float m = max( length( f ), 1e-4 ), px = m / resolution.y;
    f /= m;
    mat2 back = mat2( f.x, -f.y, f.y, f.x ); // from the lattice's directions to the picture's
    // the plate under the place: the nearest twelve-cornered one, or the six- or four-cornered one beside it
    const vec2 E1 = vec2( 1.0, 0.0 ), E2 = vec2( 0.5, 0.8660254 );
    vec2       g = vec2( p.x - p.y * 0.57735027, p.y * 1.1547005 ), gb = floor( g );
    vec2       c = vec2( 0.0 ), mid12 = vec2( 0.0 );
    float      best = 1e3;
    for ( int i = 0; i < 4; ++i )
    {
        vec2  o = gb + vec2( i & 1, i >> 1 ), q = o.x * E1 + o.y * E2;
        float d = dot( p - q, p - q );
        if ( d < best )
        {
            best = d;
            mid12 = q;
        }
    }
    vec2  q = p - mid12;
    float n = 12.0, apo = 0.5 * ( 1.0 - Edge ), a0 = 0.0;
    c = mid12;
    if ( inside( q, 12.0, apo, 0.0 ) < 0.0 )
    {
        float an = atan( q.y, q.x );
        float a6 = ( floor( an / ( Pi / 3.0 ) ) + 0.5 ) * ( Pi / 3.0 ),
              a4 = floor( an / ( Pi / 3.0 ) + 0.5 ) * ( Pi / 3.0 );
        vec2  c6 = mid12 + 0.57735027 * vec2( cos( a6 ), sin( a6 ) ), c4 = mid12 + 0.5 * vec2( cos( a4 ), sin( a4 ) );
        float in6 = inside( p - c6, 6.0, 0.8660254 * Edge, a6 + Pi );
        if ( in6 > 0.0 )
        {
            c = c6;
            n = 6.0;
            apo = 0.8660254 * Edge;
            a0 = a6 + Pi;
        }
        else
        {
            c = c4;
            n = 4.0;
            apo = 0.5 * Edge;
            a0 = a4;
        }
    }
    q = p - c;
    float r = length( q ), step1 = 2.0 * Pi / n, ang = atan( q.y, q.x ) - a0, k0 = floor( ang / step1 );
    float half1 = mix( 0.027, 0.033, strapP ) * ( 0.92 + 0.18 * clamp( audioBassSlow, 0.0, 1.0 ) );
    // the straps: O leaves its edge above and turns left, U comes from the right and goes below
    float d_o = 1e3, d_u = 1e3, near_o = 0.0, along_o = 0.0, along_u = 0.0;
    vec2  way_o = vec2( 1.0, 0.0 ), way_u = vec2( 1.0, 0.0 );
    bool  star = false;
    for ( int i = -1; i <= 1; ++i )
    {
        float b0 = a0 + ( k0 + float( i ) ) * step1, b1 = b0 + step1;
        vec2  n0 = vec2( cos( b0 ), sin( b0 ) ), n1 = vec2( cos( b1 ), sin( b1 ) );
        vec2  m0 = apo * n0, m1 = apo * n1, t0 = vec2( -n0.y, n0.x ), t1 = vec2( -n1.y, n1.x );
        float o0 = opening( c + m0, t ), o1 = opening( c + m1, t );
        vec2  v0 = cos( o0 ) * t0 - sin( o0 ) * n0, v1 = -cos( o1 ) * t1 - sin( o1 ) * n1;
        // where the two straps meet
        float det = v0.x * v1.y - v0.y * v1.x;
        vec2  wv = m1 - m0;
        float s0 = ( wv.x * v1.y - wv.y * v1.x ) / det;
        vec2  X = m0 + v0 * s0, bis = normalize( v0 + v1 ); // the fold's line, from the bend outward
        float side = ( q.x - X.x ) * bis.y - ( q.y - X.y ) * bis.x,
              own = ( m0.x - X.x ) * bis.y - ( m0.y - X.y ) * bis.x;
        vec2  p0 = q - m0, p1 = q - m1;
        float e0 = dot( p0, vec2( -v0.y, v0.x ) ), e1 = dot( p1, vec2( -v1.y, v1.x ) );
        bool  first = side * own > 0.0;
        float a0s = dot( p0, v0 ), a1s = dot( p1, v1 );
        if ( first && a0s > -0.09 && abs( e0 ) < d_o )
        {
            d_o = abs( e0 );
            way_o = vec2( -v0.y, v0.x ) * sign( e0 );
            near_o = 1.0 - smoothstep( 0.3, 0.7, abs( a0s ) / s0 );
            along_o = a0s / s0;
        }
        if ( !first && a1s > -0.09 && abs( e1 ) < d_u )
        {
            d_u = abs( e1 );
            way_u = vec2( -v1.y, v1.x ) * sign( e1 );
            along_u = a1s / max( dot( X - m1, v1 ), 1e-4 );
        }
        if ( i == 0 )
        {
            bool before = X.x * q.y - X.y * q.x < 0.0;
            star = before ? e0 > 0.0 : e1 < 0.0;
        }
    }
    float d = min( d_o, d_u ), in1 = d - half1;
    vec2  fall = d_o < d_u ? way_o : way_u; // the way to the nearest strap
    vec3  c0 = palOf( 0.0 ), c1 = bodyOf( palOf( 1.0 ), 0.15, 0.40 ), c2 = bodyOf( palOf( 2.0 ), 0.18, 0.46 ),
          c3 = bodyOf( thirdOf(), 0.22, 0.58 ), c4 = palOf( 4.0 ), col;
    vec2  inward = back * -fall; // away from the strap
    if ( star )
    {
        // the star is one great shutter of satin blades; it turns, winds up, and opens and shuts in waves that travel
        // round the cupola
        bool  big = n > 9.0;
        float wide = ( 1.28 - opening( c, t ) ) / 0.48, way0 = big ? 1.0 : -1.0;
        vec2  tc = round0( c );
        float beat = 0.5 + 0.5 * sin( 2.0 * Pi * tc.x + 2.1 * tc.y - 0.80 * t + ( big ? 0.0 : 2.4 ) ),
              gape = 0.60 * smoothstep( 0.30, 0.95, beat );
        vec3  one = big ? c3 : mix( c1, c3, 0.12 ) * 1.25, two = big ? mix( c1, c4, 0.14 ) * 1.15 : c2;
        col = shutter( q, n, apo, a0 + way0 * ( 0.16 * t + 0.5 * wide + 1.6 * gape ), way0 * ( 0.75 + 0.55 * wide ),
                       gape, one, two, big ? c2 : c3, px, back );
    }
    else
    {
        // between the stars: stones cut in steps, a little sunk
        float a2 = in1 - 0.016, first = smoothstep( px, -px, a2 - 0.022 ), second = smoothstep( px, -px, a2 - 0.050 ),
              edge = smoothstep( 0.0040 + px, 0.0, min( abs( a2 - 0.022 ), abs( a2 - 0.050 ) ) );
        vec3  wn = matNormal( -inward * 0.9 );
        col = matGloss( mix( c1, c0, 0.30 ), wn, 0.4 );
        vec3 pn = matNormal( back * fall * -( 0.16 + 0.42 * second + 0.75 * first ) ),
             panel = mix( c1, c3, 0.10 ) * ( 1.30 - 0.25 * first );
        col = mix( col, lacquer( panel, pn ) * ( 1.0 + 0.5 * edge ), smoothstep( -px, px, a2 ) );
    }
    // the straps' shadow on what lies below, longer away from the lamp
    float away = max( dot( back * fall, -Lamp ), 0.0 );
    col *= mix( 0.38, 1.0, smoothstep( 0.0, 0.012 + 0.034 * away, in1 ) );
    // the strap: a broad flat band, rounded at its edges, a pale line inlaid on either side
    if ( d < half1 + 2.0 * px )
    {
        bool  over = d_o < half1;
        float ds = over ? d_o : d_u, y = ds / half1;
        vec2  wy = over ? way_o : way_u, run = back * vec2( -wy.y, wy.x );
        vec3  nn;
        vec3  wood = c2;
        // what comes near shows more: a sunken way between the pale lines, and in it a row of let-in lozenges, always
        // as many from the crossing to the bend
        float line = max( 0.060, 0.9 * px / half1 ), e = 1.3 * px / half1,
              seen = smoothstep( 4.0 * px, 9.0 * px, half1 ),
              near0 = smoothstep( 0.024, 0.040, half1 / ( px * resolution.y ) ),
              way = abs( over ? along_o : along_u )
                    * ( n > 9.0   ? 6.0
                        : n > 5.0 ? 4.0
                                  : 3.0 );
        float zz = abs( fract( way ) - 0.5 ) * 2.0, inlay = smoothstep( -e, e, 0.50 * zz - y );
        wood = mix( wood, mix( 0.52 * c2, mix( c3, c1, 0.10 ), inlay ), near0 * smoothstep( 0.54 + e, 0.54 - e, y ) );
        wood = mix( wood, c4 * 0.90, smoothstep( line + px / half1, line - px / half1, abs( y - 0.62 ) ) * seen );
        nn = matNormal( back * wy
                        * -( 0.18 * y + 0.85 * matRound( 1.0 - y, 0.26 )
                             - 0.5 * near0 * smoothstep( 0.08, 0.0, abs( y - 0.54 ) ) ) );
        vec3 body = 0.42 * matSatin( wood, run, nn, 2.2 ) * 1.45 + 0.80 * lacquer( wood, nn );
        body *= 0.45 + 0.55 * smoothstep( 1.0, 1.0 - max( 0.14, 1.5 * px / half1 ), y );
        if ( !over )
            body *= mix( 1.0, 0.25 + 0.75 * smoothstep( half1, half1 + 0.035, d_o ), near_o );
        col = mix( col, body, smoothstep( px, -px, d - half1 ) );
    }
    // the top: before the stars become too small a deep bowl of dark lacquer in a brushed rim shuts the cupola
    float R = 0.048, e1 = length( da ) / R, ae = px / m / R, rim = clamp( ( e1 - 0.88 ) / 0.12, -1.0, 1.0 );
    if ( e1 < 3.0 )
    {
        vec2 oo = da / max( length( da ), 1e-5 );
        col *= 0.35 + 0.65 * smoothstep( 1.0, 2.4, e1 );
        vec3 bowl = matGloss( mix( c0, c1, 0.45 ), matNormal( oo * 1.2 * e1 * e1 ), 0.30 )
                    * ( 0.30 + 0.70 * smoothstep( 0.35, -0.9, dot( oo, Lamp ) * e1 ) );
        bowl = mix( bowl, 1.3 * matSatin( c3, vec2( -oo.y, oo.x ), matNormal( oo * -1.2 * rim ), 2.2 ),
                    smoothstep( 0.76 - ae, 0.76 + ae, e1 ) );
        col = mix( col, bowl, smoothstep( 1.0 + ae, 1.0 - ae, e1 ) );
    }
    matFinish( col );
}
