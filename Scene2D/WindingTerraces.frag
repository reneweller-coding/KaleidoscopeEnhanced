#version 330 core
/*****************************************************************************\
 *                              WindingTerraces.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Terraces with arcades wind down into bottomless wells, and up out of the next ones as towers without a top: one
 *  and the same ramp, lit from inside its arches; its floor is a stair of broad slabs, and the light of the rooms
 *  lies on them in clear arches.
 *
 *  What sinks into one eye comes out of the next. In every arch hangs a pair of doors, and a wave of opening runs
 *  along the ramp: the leaves swing, the light falls out on the steps, behind them a stair runs upward, and they
 *  close again.
 *
 *  Why it works: the logarithm of a tangent has wells and summits in turn along a line and, unlike any scattered
 *  set of
 *  them, no level place in between, so no arch is ever torn.  It keeps angles: its real part, together with a
 *  little of
 *  its imaginary part, is the height, the other half counts the arches along the ramp.  So arches stay arches from
 *  as
 *  large as half the picture down to a few pixels.  Once round a well the height is one step lower and the count a
 *  whole
 *  number of arches farther; that is why the ramp closes, and why arch number times turns minus steps names each
 *  arch
 *  once and for all.
 *
 *  The music: the beats' energy winds the ramps (integrated); the slow bass makes the walls steeper; the swell
 *  lights the
 *  rooms behind the arches.
 *
 *  Knobs: windP how many arches a turn, rowP how far apart the wells lie, twinP how many bays have twin windows,
 *  schemeP
 *  the palette.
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

uniform float windP;   ///< Wind knob, 0..1.
uniform float rowP;    ///< Row knob, 0..1.
uniform float twinP;   ///< Twin knob, 0..1.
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
const float  Tau = 6.2831853;          ///< A full turn.
const float  Foot = 0.40;              ///< Where on a step the wall begins; before it lies the floor.
const vec2   Lamp = vec2( -0.6, 0.8 ); ///< Where the light comes from, in the picture.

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

/**  A saturated colour in the shade goes deeper, not dirtier: orange to garnet and never to brown.
 *
 * @param lit   The lit colour. (in)
 * @param base  The material's colour. (in)
 *
 * @return
 *   The colour.
 **/
vec3 inShade( vec3 lit, vec3 base )
{
    vec3 pure = base / max( max( base.r, max( base.g, base.b ) ), 0.05 );
    return lit
           * mix( vec3( 1.0 ), 1.35 * pow( pure, vec3( 0.8 ) ),
                  smoothstep( 0.65, 0.15, luma( lit ) / max( luma( base ), 0.04 ) ) );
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

/**  The product of two complex numbers.
 *
 * @param a  The one. (in)
 * @param b  The other. (in)
 *
 * @return
 *   The product.
 **/
vec2 cmul( vec2 a, vec2 b )
{
    return vec2( a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x );
}

/**  How far a place of a bay lies inside its opening: a round arch down to the floor.
 *
 * @param q      The place: across from the bay's middle, up from the floor, in bays. (in)
 * @param broad  Half the opening's width. (in)
 * @param foot   Where the arch's round part begins. (in)
 *
 * @return
 *   The distance to the opening's edge, positive inside.
 **/
float archAt( vec2 q, float broad, float foot )
{
    return q.y > foot ? broad - length( q - vec2( 0.0, foot ) ) : broad - abs( q.x );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float t = 0.085 * sceneTime + 0.20 * audioAdvance, side = startSeed.x < 0.5 ? -1.0 : 1.0;
    float turn = side * ( 0.34 + 0.10 * sin( 0.043 * sceneTime + Tau * startSeed.y ) );
    vec2  p = rot2( turn ) * screenP();
    // a bend that keeps angles makes the wells unequal
    const float KB = 1.15, AB = 0.26;
    vec2        s = vec2( KB * p.x + 0.027 * sceneTime + Tau * startSeed.z, KB * p.y );
    float       e1 = exp( s.y ), ch = 0.5 * ( e1 + 1.0 / e1 ), sh = 0.5 * ( e1 - 1.0 / e1 );
    vec2        z = p + AB / KB * vec2( sin( s.x ) * ch, cos( s.x ) * sh ),
                fz = vec2( 1.0 + AB * cos( s.x ) * ch, -AB * sin( s.x ) * sh );
    float       gap_d = mix( 1.10, 1.40, rowP );
    z += vec2( mod( 0.034 * sceneTime + 7.0 * startSeed.y, 2.0 * gap_d ),
               0.10 * sin( 0.057 * sceneTime + 5.0 * startSeed.x ) );
    // the logarithm of the tangent, and how it changes from place to place
    vec2 w = Tau / 2.0 / gap_d * z;
    e1 = exp( w.y );
    ch = 0.5 * ( e1 + 1.0 / e1 );
    sh = 0.5 * ( e1 - 1.0 / e1 );
    float sx = sin( w.x ), cx = cos( w.x );
    vec2  L = vec2( 0.5 * log( max( ch - cx, 1e-7 ) / max( ch + cx, 1e-7 ) ), atan( sh, sx ) ),
          sz = vec2( sx * ch, cx * sh );
    vec2  G = Tau / 2.0 / gap_d * cmul( vec2( sz.x, -sz.y ) / max( dot( sz, sz ), 1e-9 ), fz );
    float bays = floor( mix( 15.0, 21.99, windP ) ), wind = 0.5 * bays;
    vec2  c0 = vec2( wind, -1.0 ) / Tau, F = cmul( c0, L ), C = cmul( c0, G ); // one ramp round every well
    float H = F.x + t, K = 2.0 * ( F.y + 0.35 * t ), steep = max( length( C ), 1e-4 ), W = 1.0 / steep,
          px = 1.0 / resolution.y;
    mat2  back = rot2( -turn );
    vec2  up = back * vec2( C.x, -C.y ) * W, along = back * vec2( C.y, C.x ) * W;
    float idx = floor( H ), f = H - idx, bay = floor( K ), x = K - bay - 0.5, unit = 0.5 * W,
          pb = px / unit; // a bay's
                          // breadth,
                          // a pixel
                          // in bays
    // the arch's number along the whole ramp, the same whichever way round a well it is counted
    float num = bays * idx - bay, group = floor( num / 5.0 ), who = hash11( mod( group, 211.0 ) + 3.0 );
    // colours belong to the arches, not to the place
    float wave = 0.5 + 0.5 * sin( Tau * num / ( 7.0 * bays ) + Tau * startSeed.x );
    vec3  c1 = deeper( palOf( 1.0 ) ), c2 = deeper( palOf( 2.0 ) ), hot = palOf( 3.0 ), pale = palOf( 4.0 );
    float side2 = smoothstep( 0.47, 0.53, wave ); // every arch has the one colour or the other: halfway between two
                                                  // strong colours lies mud
    vec3 wall_c = mix( c1, c2, side2 ), floor_c = 0.58 * c1 + 0.42 * palOf( 0.0 ); // the floor always of the main
                                                                                   // colour, deep: the light on it is
                                                                                   // the accent's
    float show = smoothstep( 6.0, 19.0, 1.0 / pb ), glow = 0.90 + 0.28 * clamp( audioSwell, 0.0, 1.0 );
    vec3  fire = mix( hot * ( 0.92 / max( max( hot.r, max( hot.g, hot.b ) ), 0.2 ) ), pale, 0.22 ), lit;
    // where the accent is pale or of the stone's own hue, the rooms burn amber: their light must stand out from the
    // stone
    float full = max( hot.r, max( hot.g, hot.b ) ),
          lost = max( smoothstep( 0.50, 0.36, 1.0 - min( hot.r, min( hot.g, hot.b ) ) / max( full, 0.05 ) ),
                      smoothstep( 0.945, 0.970, dot( normalize( hot + 1e-3 ), normalize( palOf( 1.0 ) + 1e-3 ) ) ) );
    vec3  beam = mix( fire, vec3( 1.0, 0.95, 0.88 ), 0.85 * lost ); // what of it lies on the stone
    fire = mix( fire, vec3( 1.0, 0.64, 0.22 ), lost );
    // the opening of this bay: one wide arch, or twin windows under a round one
    bool twin = who < 0.25 + 0.4 * twinP;
    // the doors of this arch: a wave of opening runs along the ramp; ajar is how far from the middle the leaves stand
    float open = smoothstep( 0.05, 0.45, 0.5 + 0.5 * sin( 0.60 * num - 0.80 * sceneTime - 0.75 * audioAdvance ) ),
          ajar = 0.205 * open;
    vec3  trim = 0.90 * mix( pale, fire, 0.55 ); // mouldings: never white in mass
    if ( f < Foot )
    {
        // the floor: three steps a bay, each a slab with a rounded nose, with an inlaid border before the ramp's edge
        float y = 2.0 * ( Foot - f ), steps = 3.0 * ( x + 0.5 ), nth = floor( steps ), s1 = steps - nth; // y from the
                                                                                                         // wall's foot,
                                                                                                         // in bays
        float fine = smoothstep( 18.0, 45.0, 1.0 / pb ), slab = hash11( mod( 3.0 * num + nth, 613.0 ) + 17.0 );
        float inlay = fine * smoothstep( 0.605 - pb, 0.605 + pb, y ) * smoothstep( 0.715 + pb, 0.715 - pb, y )
                      * smoothstep( 0.10, 0.10 + 6.0 * pb, s1 ) * smoothstep( 0.90, 0.90 - 6.0 * pb, s1 );
        vec3  stone = matGrain( floor_c * ( 1.0 + 0.30 * fine * ( slab - 0.5 ) ),
                                0.5 + 0.10 * vec2( x, y ) + 0.13 * mod( num, 7.0 ), 3.0, 0.12 );
        stone = mix( stone, mix( c2, pale, 0.18 ), inlay );
        // near by every slab has a fine inlaid frame
        float frame1 = min( min( s1, 1.0 - s1 ) / 3.0 - 0.050, min( y - 0.130, 0.545 - y ) );
        stone = mix( stone, mix( c2, pale, 0.18 ) * 0.85,
                     0.80 * smoothstep( 30.0, 60.0, 1.0 / pb )
                         * smoothstep( 0.0035 + pb, 0.0035 - pb, abs( frame1 ) ) );
        vec2 slope = up * matRound( 2.0 * f, 0.055 ) * 0.9 + along * fine * 0.85 * matRound( s1, 0.12 );
        lit = polished( stone, matNormal( slope ), 0.55 );
        lit *= 0.45 + 0.55 * smoothstep( 0.0, 0.16, y );        // the wall's foot
        lit *= 1.0 - fine * 0.55 * smoothstep( 0.72, 1.0, s1 ); // the foot of the next step
        // the light of the room lies on the steps, on each a little farther out than on the one below
        float in0 = archAt( vec2( x, 1.28 * y + 0.040 * ( nth - 1.0 ) * fine ), 0.27, 0.50 ),
              soft = 0.010 + 0.022 * y + pb;
        in0 = min( in0, 0.020 + 1.25 * ajar - abs( x ) ); // only as broad as the doors stand open
        lit += ( ( 3.4 * stone + 0.12 ) * beam + 0.50 * fire * exp( -7.0 * y ) ) * glow * ( 0.35 + 0.65 * open )
               * ( smoothstep( -soft, soft, in0 ) * exp( -2.1 * y )
                       * ( 0.55 + 0.45 * fine * smoothstep( 1.0, 0.6, s1 ) + 0.45 * ( 1.0 - fine ) )
                   + 0.07 * exp( -2.5 * y ) )
               * show;
        // the rounded edge toward the next wall catches the light
        lit += 0.42 * trim * smoothstep( 0.055, 0.02, 2.0 * f ) * ( 0.45 + 0.55 * dot( up, Lamp ) ) * show;
    }
    else
    {
        float y = 2.0 * ( f - Foot ), high = 0.9 + 0.5 * clamp( audioBassSlow, 0.0, 1.0 ); // 0..1.2 up the wall
        vec2  q = vec2( x, y ), tilt = up * high;
        float d = archAt( q, 0.31, 0.58 );
        vec3  other = mix( c2, c1, side2 ), plaster = wall_c;
        // round every arch a ring of wedge stones, over every column an inlaid fan between the arches and the cornice
        float vs = y > 0.58 ? 9.0 / 3.14159265 * atan( y - 0.58, x ) : ( x > 0.0 ? 1.0 : -1.0 ) * ( y - 0.58 ) / 0.143,
              near1 = smoothstep( 16.0, 34.0, 1.0 / pb );
        float stones = smoothstep( -22.0 * pb, 22.0 * pb, sin( 3.14159265 * vs ) ),
              panel = min( min( -d - 0.140, 0.985 - y ), y - 0.745 ), xs = x > 0.0 ? x - 0.5 : x + 0.5;
        plaster = mix( plaster, plaster * mix( 0.62, 1.12, stones ), near1 * smoothstep( 0.126 + pb, 0.126 - pb, -d ) );
        plaster = mix( plaster,
                       mix( other, palOf( 0.0 ), 0.22 )
                           * ( 1.0 + 0.30 * smoothstep( 34.0, 70.0, 1.0 / pb ) * cos( 16.0 * atan( xs, y - 0.70 ) ) ),
                       near1 * smoothstep( -pb, pb, panel ) );
        plaster = mix( plaster, 0.85 * trim, near1 * smoothstep( 0.010 + pb, 0.010 - pb, abs( panel ) ) );
        lit = inShade( matGloss( plaster, matNormal( tilt ), 0.35 ) * 0.80 + 0.10 * plaster, plaster );
        // the moulding round the arch
        if ( d < 0.0 && d > -0.072 )
        {
            vec2 o = y > 0.58 ? normalize( q - vec2( 0.0, 0.58 ) ) : vec2( x > 0.0 ? 1.0 : -1.0, 0.0 );
            lit = matGloss( trim, matNormal( tilt * 0.6 - ( along * o.x + up * o.y ) * ( -d / 0.036 - 1.0 ) * 1.2 ),
                            0.3 )
                  * ( 0.45 + 0.55 * smoothstep( 0.0, 1.6 * pb, min( -d, d + 0.072 ) ) );
        }
        else
            lit *= 0.70 + 0.30 * smoothstep( 0.072, 0.14, -d );
        // half columns between the bays, up to where the arches spring
        if ( y < 0.70 )
        {
            float from = x > 0.0 ? x - 0.5 : x + 0.5,
                  thick = 0.066 * ( 1.0 + 0.35 * smoothstep( 0.09, 0.03, y ) + 0.45 * smoothstep( 0.57, 0.63, y ) ),
                  r = from / thick;
            if ( abs( r ) < 1.0 )
                lit = matGloss( mix( other, trim, 0.16 ), matNormal( tilt * 0.4 - along * r * 1.35 ), 0.22 )
                      * ( 0.65 + 0.35 * smoothstep( 1.0, 0.7, abs( r ) ) );
            else
                lit *= 0.55 + 0.45 * smoothstep( 0.0, 0.07, abs( from ) - thick );
        }
        // the room behind
        if ( d > -pb )
        {
            // three arches one behind the other lead into it, each a little darker; in the last one there is light
            // and it stands on a stair that climbs away from us
            float flow = 0.45 * sceneTime + 0.55 * audioAdvance, st = 7.0 * y - flow, kk = floor( st ), fr = st - kk,
                  near = smoothstep( 16.0, 40.0, 1.0 / pb ), lip = min( 0.05 + 7.0 * pb, 0.6 );
            float lower = mix(
                      smoothstep( 1.05, 0.0, y ),
                      smoothstep( 1.05, 0.0, ( kk + flow + smoothstep( 1.0 - lip, 1.0, fr ) ) / 7.0 + 0.05 )
                          * ( 1.0 - 0.30 * smoothstep( 0.55, 1.0 - lip, fr ) * smoothstep( 1.0, 1.0 - 0.5 * lip, fr ) ),
                      near ),
                  order = floor( min( d / 0.045, 2.999 ) ), in1 = d - 0.045 * order, dl = d - 0.09;
            vec3  frame = matGloss( order < 0.5 ? other : mix( wall_c, trim, 0.25 ), matNormal( tilt * 0.5 ), 0.3 )
                          * ( 0.42 + 0.50 * smoothstep( 0.0, 0.028, in1 ) );
            frame += fire * glow * 0.20 * lower;
            vec3 room = ( fire * glow * ( 0.10 + 1.10 * lower * lower ) + 0.10 * c1 + 0.3 * palOf( 0.0 ) )
                        * ( 0.55 + 0.45 * smoothstep( 0.0, 0.10, dl ) );
            // the two leaves, hinged at the jambs: they foreshorten as they open, and the light stands on their free
            // edges
            float leaf = max( 0.225 - ajar, 0.012 ), at = clamp( ( 0.225 - abs( x ) ) / leaf, 0.0, 1.0 ),
                  yy = fract( y / 0.40 + 0.04 );
            // in each two sunk panels with an inlaid line round them and a lozenge in the middle
            float rim = min( ( min( at, 1.0 - at ) - 0.17 ) * leaf, ( min( yy, 1.0 - yy ) - 0.10 ) * 0.40 ),
                  sunk = smoothstep( -pb, pb, rim ), big = smoothstep( 24.0, 44.0, 1.0 / pb );
            float drawn = big
                          * max(
                              smoothstep( 0.0045 + pb, 0.0045 - pb, abs( rim - 0.004 ) ),
                              smoothstep( -1.4 * pb, 1.4 * pb, 0.034 - 0.20 * abs( at - 0.5 ) - 0.27 * abs( yy - 0.5 ) )
                                  * smoothstep( 0.04, 0.12, leaf ) );
            vec3  door = inShade( mix( other, palOf( 0.0 ), 0.12 ) * ( 0.95 - 0.40 * open )
                                      * ( 1.0 - 0.42 * near1 * sunk ),
                                  other )
                             * ( 1.0 - drawn )
                         + 0.62 * trim * drawn * ( 0.95 - 0.40 * open )
                         + fire * glow * 0.55 * smoothstep( 0.80, 1.0, at ) * smoothstep( 0.02, 0.25, open );
            room = mix( room * ( 0.65 + 0.35 * open ), door * ( 0.60 + 0.40 * smoothstep( 0.0, 0.05, dl ) ),
                        smoothstep( -pb, pb, abs( x ) - ajar ) );
            if ( twin )
            {
                // a slim column stands in it and parts into two ribs
                vec2  way = vec2( abs( x ) - 0.62, y - 0.58 );
                float rib = 0.021 - ( y < 0.58 ? abs( x ) : abs( length( way ) - 0.62 ) );
                room *= 0.55 + 0.45 * smoothstep( 0.0, 0.05, -rib );
                room = mix( room, matGloss( trim, matNormal( tilt * 0.7 ), 0.3 ), smoothstep( -pb, pb, rib ) );
            }
            room = mix( frame, room, smoothstep( -pb, pb, dl ) );
            lit = mix( lit, room, smoothstep( -pb, pb, d ) );
        }
        // the cornice, and its shade
        float cy = y - 1.05;
        if ( cy > 0.090 )
            lit = matGloss( mix( wall_c, trim, 0.12 ),
                            matNormal( up * ( 0.2 - 1.2 * ( ( cy - 0.090 ) / 0.030 - 1.0 ) ) ), 0.22 )
                  * ( 0.55 + 0.45 * smoothstep( 0.0, 0.018, cy - 0.090 ) );
        else if ( cy > 0.0 )
            lit = matGloss( trim, matNormal( up * ( 0.3 - 1.2 * ( cy / 0.045 - 1.0 ) ) ), 0.22 )
                  * ( 0.45 + 0.55 * smoothstep( 0.0, 1.6 * pb, min( cy, 0.090 - cy ) ) );
        else
            lit *= 0.45 + 0.55 * smoothstep( 0.0, 0.13, -cy );
        lit *= 0.62 + 0.38 * smoothstep( 0.0, 0.10, y );
    }
    lit = mix( 0.36 * wall_c + 0.40 * floor_c + 0.18 * fire + 0.10 * pale, lit, show );
    // deep down the light of the rooms gathers; high up it grows pale
    float down = smoothstep( -2.8, -5.0, L.x ), above = smoothstep( 2.8, 5.0, L.x );
    lit = mix( lit, fire * ( 0.55 + 0.45 * down ), 0.85 * down );
    lit = mix( lit, mix( pale, fire, 0.55 ) * 0.95, 0.80 * above );
    matFinish( richer( 1.38 * lit ) );
}
