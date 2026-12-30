#version 330 core
/*****************************************************************************\
 *                              GrowingWhorls.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Pleated whorls, like nautilus shells of folded silk with a smooth cord along the back, grow over each other,
 *  giants here and small ones there: every one swells and winds on at its lip until younger ones have covered it.
 *
 *  Why it works: a logarithmic spiral is the only one that keeps its shape while it grows; made larger it is the
 *  same
 *  spiral, turned.  So a shell simply swells, and its lip needs to travel only a third of a turn in its whole life:
 *  every
 *  part of it moves at a pace the eye can follow.  The logarithm of the way from the middle tells the whorl at
 *  once, the
 *  whole winding costs a single step.  The outer whorl lies over the inner one and shades it.  The folds are knife
 *  pleats:
 *  each rises slowly and drops at once, and they sweep forward toward the back as the ribs of an ammonite do.
 *
 *  The music: the beat's energy makes the shells grow (integrated); the slow bass raises the pleats; the swell lets
 *  them
 *  shimmer.
 *
 *  Knobs: sizeP how large the shells, windP how fast the whorls widen, ribP how close the pleats, schemeP the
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
uniform float windP;   ///< Wind knob, 0..1.
uniform float ribP;    ///< Rib knob, 0..1.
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

/**  How large a shell is: the way from its middle to its lip.
 *
 * @param age  The shell's age in generations, 0..2. (in)
 *
 * @return
 *   The way.
 **/
float lipAt( float age )
{
    return 1.92 * ( 1.0 - exp( -1.35 * max( age, 0.0 ) ) );
}

/**  A shell of one generation.
 *
 * @param g     Its place in the lattice. (in)
 * @param e     0 the present generation, 1 the one before. (in)
 * @param t     The clock. (in)
 * @param age   Its age, 0..2. (out)
 * @param born  When it began, in the clock's time. (out)
 * @param own   Its number, which way it winds (1 or -1) and the turn at which its lip stands. (out)
 *
 * @return
 *   Its middle.
 **/
vec2 shellAt( vec2 g, int e, float t, out float age, out float born, out vec3 own )
{
    vec2  h = hash22( g + 151.0 );
    float rate = 0.88 + 0.24 * h.x, off = 9.0 * h.y, ph = t * rate + off, num = float( int( floor( ph ) ) - e );
    age = ph - num;
    born = ( num - off ) / rate;
    float who = hash21( g + 5.3 * num );
    own = vec3( who, fract( who * 13.0 ) < 0.5 ? 1.0 : -1.0,
                3.0 + fract( who * 29.0 ) + 0.32 * ( 1.0 - exp( -1.35 * age ) ) );
    return g + 0.5 + 0.30 * ( hash22( g + 7.7 * num ) - 0.5 );
}

/**  Where a place lies on a shell.
 *
 * @param q     The place from the shell's middle. (in)
 * @param own   What shellAt() says of it. (in)
 * @param lip   How far its lip has come. (in)
 * @param wind  The logarithm of how much wider each whorl is. (in)
 * @param u     The turn it belongs to, counted along the winding. (out)
 * @param edge  The outer edge's way from the middle there. (out)
 *
 * @return
 *   The distance to the shell's outline, positive inside.
 **/
float onShell( vec2 q, vec3 own, float lip, float wind, out float u, out float edge )
{
    float rho = max( length( q ), 1e-4 ), turn = own.y * atan( q.y, q.x ) / Tau, last = own.z,
          way = log( rho / max( lip, 1e-3 ) ) / wind + last;
    u = turn + ceil( way - turn );
    edge = lip * exp( wind * ( u - last ) );
    // the lip is drawn forward in the whorl's middle
    float inner = edge * exp( -wind ), v = clamp( ( rho - inner ) / ( edge - inner ), 0.0, 1.0 );
    float ahead = ( last + 0.10 * v * ( 1.0 - v ) - u ) * Tau * rho;
    if ( ahead > 0.0 )
    {
        // the corner between the lip and the back is round
        float round0 = 0.20 * ( edge - inner ), d = edge - rho;
        vec2  o = vec2( round0 - ahead, round0 - d );
        return min( o.x, o.y ) > 0.0 ? round0 - length( o ) : min( ahead, d );
    }
    // outside: to the lip or its outer corner, or to the outermost whorl that is there in this direction
    float gone = ( fract( turn - last ) - ( rho < lip ? 0.10 * v * ( 1.0 - v ) : 0.0 ) ) * Tau * rho;
    return -min( length( vec2( max( gone, 0.0 ), max( rho - lip, 0.0 ) ) ),
                 rho - lip * exp( wind * ( turn + floor( last - turn ) - last ) ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float scale = mix( 1.50, 2.00, sizeP ), t = 0.070 * sceneTime + 0.085 * audioAdvance,
          wind = log( mix( 1.72, 2.08, windP ) );
    // a bend that keeps angles: giants here, small ones there
    const float KB = 1.6, AB = 0.36;
    vec2        p = screenP(), s = vec2( KB * p.x - 0.040 * sceneTime + Tau * startSeed.x, KB * p.y );
    float       e1 = exp( s.y ), ch = 0.5 * ( e1 + 1.0 / e1 ), sh = 0.5 * ( e1 - 1.0 / e1 );
    vec2        bent = vec2( 1.0 + AB * cos( s.x ) * ch, -AB * sin( s.x ) * sh );
    p = scale * ( p + AB / KB * vec2( sin( s.x ) * ch, cos( s.x ) * sh ) ) + vec2( -0.022, -0.018 ) * sceneTime;
    float wide = length( bent ), px = scale * wide / resolution.y;
    mat2  back = mat2( bent.x, -bent.y, bent.y, bent.x ) / wide,
          there = mat2( bent.x, bent.y, -bent.y, bent.x ) / wide; // into the picture, and from it
    float best = 1.0, age, born, u, edge, b_born = -1e5, b_u = 0.0, b_edge = 1.0, rim = 0.1;
    vec2  base = floor( p ), b_q = vec2( 1.0, 0.0 );
    vec3  own, b_own = vec3( 0.0, 1.0, 3.0 );
    // who lies on top follows from the time of birth, which never changes
    for ( int j = -2; j <= 2; ++j )
        for ( int i = -2; i <= 2; ++i )
            for ( int e = 0; e < 2; ++e )
            {
                vec2  q = p - shellAt( base + vec2( i, j ), e, t, age, born, own );
                float lip = lipAt( age );
                if ( born < b_born || length( q ) > 1.05 * lip )
                    continue;
                float d = onShell( q, own, lip, wind, u, edge );
                if ( d > 0.0 )
                {
                    best = age;
                    b_born = born;
                    b_own = own;
                    b_q = q;
                    b_u = u;
                    b_edge = edge;
                    rim = d;
                }
            }
    // the shadow of the shells above it
    vec2  to_lamp = there * vec2( -0.075, 0.100 );
    float dark = 1.0;
    for ( int j = -2; j <= 2; ++j )
        for ( int i = -2; i <= 2; ++i )
            for ( int e = 0; e < 2; ++e )
            {
                vec2  q = p - shellAt( base + vec2( i, j ), e, t, age, born, own );
                float lip = lipAt( age );
                if ( born <= b_born + 1e-3 || length( q ) > 1.05 * lip + 0.35 )
                    continue;
                float strong = smoothstep( 0.0, 0.5, lip ),
                      over = onShell( q + to_lamp * strong, own, lip, wind, u, edge );
                dark = min( dark, 1.0 - 0.66 * strong * smoothstep( -0.075, 0.055, over ) );
            }
    float rho = max( length( b_q ), 1e-4 ), inner = b_edge * exp( -wind ), broad = b_edge - inner,
          v = clamp( ( rho - inner ) / broad, 0.0, 1.0 ), last = b_own.z;
    vec2  out0 = b_q / rho, on = vec2( -out0.y, out0.x ) * b_own.y; // outward, and the way it winds
    // the whorl: a round pleated band, and along its back a smooth cord
    const float Cord = 0.88;
    float       show = smoothstep( 2.0, 7.0, broad / px ),
                in_band = 1.0 - smoothstep( Cord - px / broad, Cord + px / broad, v ),
                w = clamp( 2.0 * v / Cord - 0.90, -0.95, 0.97 ),
                wc = clamp( ( v - 0.5 * ( 1.0 + Cord ) ) / ( 0.5 * ( 1.0 - Cord ) ), -0.97, 0.97 );
    vec2        slope = -out0 * w / sqrt( 1.0 - w * w ) * 0.62, cord_s = -out0 * wc / sqrt( 1.0 - wc * wc ) * 0.95;
    // the pleats: they rise slowly, drop at once, and sweep forward toward the back
    float many = floor( mix( 26.0, 38.99, ribP ) ), phase = many * b_u - 3.1 * pow( v, 2.2 ) + 1.3 * v,
          g = fract( phase ), gap = Tau * rho / many, fine = smoothstep( 4.0, 11.0, gap / px );
    vec2  across = normalize( on * many / ( Tau * rho ) + out0 * ( 1.3 - 6.82 * pow( max( v, 0.01 ), 1.2 ) ) / broad ),
          fold = vec2( -across.y, across.x );
    float drop = smoothstep( 0.80, 0.86, g ) * smoothstep( 1.0, 0.95, g ),
          high = ( 0.80 + 0.40 * clamp( audioBassSlow, 0.0, 1.0 ) ) * smoothstep( 0.0, 0.14, v );
    slope += across * high * fine * ( 0.62 * ( g < 0.80 ? 0.55 + 0.9 * ( g - 0.4 ) : 0.9 ) - 1.9 * drop );
    // two colours: one grown over the other toward the middle, the cord always in the other one
    float turn = fract( 0.55 * b_born + 0.20 * b_own.x ), body = turn < 0.46 ? 1.0 : turn < 0.88 ? 2.0
                                                                                                 : 3.0;
    vec3  c = deeper( palOf( body ) ), d = deeper( palOf( body == 1.0 ? 2.0 : 1.0 ) ), pale = palOf( 4.0 );
    float grown = smoothstep( 0.35, 1.45, last - b_u );
    vec3  silk = mix( c, d, grown ), cord = mix( body == 3.0 ? d : pale, c, grown );
    silk = mix( silk, matFilm( 1.1 + 0.7 * v + 0.12 * b_u + b_own.x ) * ( 0.25 + 0.95 * luma( silk ) ),
                0.08 + 0.16 * clamp( audioSwell, 0.0, 1.0 ) );
    silk = mix( silk, 0.80 * pow( silk, vec3( 1.45 ) ),
                fine * max( smoothstep( 0.55, 0.0, g ), smoothstep( 0.92, 0.98, g ) ) ); // deep in the fold
    silk = mix( silk, mix( silk, pale, 0.32 ),
                fine * smoothstep( 0.62, 0.80, g ) * smoothstep( 0.90, 0.84, g ) ); // the edge of the fold
    silk = matGrain( silk, 0.5 + 0.22 * b_q / max( lipAt( best ), 0.05 ) + b_own.x, 3.5, 0.20 );
    // the lip: a rolled edge
    float ahead = ( last + 0.10 * v * ( 1.0 - v ) - b_u ) * Tau * rho, roll0 = clamp( 0.11 * broad, 2.5 * px, 0.06 ),
          roll = clamp( ahead / roll0, 0.0, 1.0 ), lip_here = smoothstep( roll0 + px, roll0 - px, ahead );
    vec2  hem = on * ( 1.4 - 2.8 * roll );
    vec3  n = matNormal( back * mix( slope, hem + 0.3 * cord_s, lip_here ) ),
          nc = matNormal( back * mix( cord_s, hem, lip_here ) ), lit;
    lit = 0.70 * matGloss( silk, n, 0.34 ) + 0.44 * matSatin( silk, back * fold, n, 2.2 );
    lit *= 1.0 - 0.50 * fine * max( smoothstep( 0.80, 0.93, g ), smoothstep( 0.10, 0.0, g ) );
    lit *= 0.60 + 0.40 * smoothstep( 0.0, 0.12, Cord - v );
    vec3 smooth0 = matGloss( cord, nc, 0.10 );
    lit = mix( smooth0, lit, in_band * ( 1.0 - lip_here ) );
    lit *= mix( 1.0, 0.45 + 0.55 * smoothstep( 0.0, 0.6 * roll0, ahead - roll0 ), 1.0 - lip_here );
    // tucked under the outer whorl
    lit *= mix( 1.0, 0.34 + 0.66 * smoothstep( 0.0, 0.24, v ), show );
    // the older whorl right in front of the lip lies in its shade
    float before = ( b_u + 1.0 - last ) * Tau * rho;
    lit *= 1.0 - 0.60 * smoothstep( 0.18, 0.0, abs( before ) ) * smoothstep( 0.55, 1.0, v );
    lit = mix( 0.6 * c, lit, smoothstep( 3.0, 12.0, lipAt( best ) / px ) );
    lit *= dark * smoothstep( 0.0, 2.2 * px, rim );
    matFinish( richer( 1.40 * lit ) );
}
