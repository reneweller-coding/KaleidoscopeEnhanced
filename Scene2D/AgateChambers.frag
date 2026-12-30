#version 330 core
/*****************************************************************************\
 *                              AgateChambers.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Chambers open in the stone, and quartz grows in them: ring behind ring of clear six-sided points push from the
 *  wall toward a polished drop in the middle, while band after band of agate is laid on the wall until the heart is
 *  closed, and by then the next chamber has broken through.
 *
 *  Why it works: a chamber's wall moves outward while its filling grows inward from that wall, so the bands travel
 *  with
 *  the wall and the hollow first widens and then closes.  A younger chamber cuts everything older.  A chamber is
 *  taken
 *  away only after two generations, when the next one of the same place reaches farther than any corner that
 *  belongs to
 *  it, so nobody sees it go.  The quartz points stand on rings whose radii shrink by the same factor each time, so
 *  a
 *  hollow of any size is always filled, and moving the rings inward never ends.  Every point is the lowest of its
 *  seven
 *  planes, the whole bed the highest of its points: flat faces, true edges, and nothing that could change its
 *  order.
 *
 *  The music: the beat's energy opens and fills the chambers and drives the points inward (integrated); the slow
 *  bass
 *  makes the bowls deeper; the swell keeps the hollows open longer.
 *
 *  Knobs: sizeP how large, bandP how fine the bands, bentP how bent the walls, schemeP the palette.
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
uniform float bandP;   ///< Band knob, 0..1.
uniform float bentP;   ///< Bent knob, 0..1.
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

const float Tau = 6.2831853; ///< A full turn.
const float Ring = 0.50;     ///< The logarithm of the factor between two rings of quartz.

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

/**  A clear stone's colour: light that has a long way through it comes out deeper and purer, never grey or olive.
 *
 * @param c     The stone's colour; only its hue counts, a dark one shines as much as a light one. (in)
 * @param face  How much light the face catches, 0..1. (in)
 *
 * @return
 *   The colour.
 **/
vec3 clearStone( vec3 c, float face )
{
    float turn0 = 0.10 * sin( hueP );
    c = hueTurn( c, -turn0 );
    c /= max( max( c.r, max( c.g, c.b ) ), 0.05 );
    // a yellow goes to amber on its way into the dark, not to olive; a pale stone needs a longer way to have a colour
    // at all
    c.g *= 1.0 - 0.42 * ( 1.0 - face ) * smoothstep( 0.05, 0.50, min( c.r, c.g ) - c.b );
    c = pow( clamp( c, 0.02, 1.0 ), vec3( mix( 2.4, 0.85, face ) * ( 1.0 + 1.3 * min( c.r, min( c.g, c.b ) ) ) ) );
    return hueTurn( c, turn0 ) * mix( 0.20, 1.10, face );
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

/**  How far a chamber's wall has moved.
 *
 * @param age  Its age in generations, 0..2. (in)
 *
 * @return
 *   The wall's distance.
 **/
float wallAt( float age )
{
    return 1.16 * pow( max( age, 0.0 ), 0.62 );
}

/**  How wide the hollow in its middle is.
 *
 * @param age  Its age in generations, 0..2. (in)
 *
 * @return
 *   The hollow's radius.
 **/
float hollowAt( float age )
{
    float late = 1.34 + 0.18 * clamp( audioSwell, 0.0, 1.0 );
    return 0.62 * wallAt( age ) * smoothstep( late, 0.30, age ) + 0.055 * smoothstep( 0.0, 0.3, age );
}

/**  A chamber of one generation.
 *
 * @param g     Its place in the lattice. (in)
 * @param e     0 the present generation, 1 the one before. (in)
 * @param t     The clock. (in)
 * @param age   Its age, 0..2. (out)
 * @param who   Its number. (out)
 * @param born  When it broke through, in the clock's time. (out)
 *
 * @return
 *   Its middle.
 **/
vec2 chamberAt( vec2 g, int e, float t, out float age, out float who, out float born )
{
    vec2  h = hash22( g + 23.0 );
    float rate = 0.86 + 0.28 * h.x, off = 9.0 * h.y, ph = t * rate + off;
    float num = float( int( floor( ph ) ) - e );
    age = ph - num;
    born = ( num - off ) / rate;
    who = hash21( g + 5.3 * num );
    return g + 0.5 + 0.30 * ( hash22( g + 7.7 * num ) - 0.5 );
}

/**  A chamber's bent distance from its middle, and which way it grows.
 *
 * @param q    The place from the middle. (in)
 * @param who  The chamber's number. (in)
 *
 * @return
 *   The distance, its change to the right and upward.
 **/
vec3 bentAt( vec2 q, float who )
{
    float l = max( length( q ), 1e-4 ), a = atan( q.y, q.x ), k = mix( 0.5, 1.0, bentP );
    vec3  s = Tau * fract( who * vec3( 3.1, 7.7, 13.3 ) ) + vec3( 0.6, -0.9, 1.4 ) * l;
    vec3  w = k * vec3( 0.085, 0.060, 0.045 ), m = vec3( 2.0, 3.0, 5.0 ), c = m * a + s;
    float f = 1.0 + dot( w, sin( c ) ), da = dot( w * m, cos( c ) ), dl = dot( w * vec3( 0.6, -0.9, 1.4 ), cos( c ) );
    vec2  e = q / l;
    return vec3( l * f, e * ( f + l * dl ) + vec2( -e.y, e.x ) * da );
}

/**  One quartz point: a prism that leans inward and ends in three faces; the lowest of its planes is what one sees.
 *
 * @param o      The place in the point's own frame, x across, y toward its tip, the ring's spacing being 1. (in)
 * @param tip    How far away its tip is. (in)
 * @param half0  Half its breadth. (in)
 * @param rise   Which way the face rises, x across and y toward the tip. (out)
 * @param edge   How far the place is from the nearest edge between two faces. (out)
 *
 * @return
 *   The height there.
 **/
float quartzAt( vec2 o, float tip, float half0, out vec2 rise, out float edge )
{
    float s = o.x < 0.0 ? -1.0 : 1.0, x = abs( o.x ), up = 0.22 * o.y;
    float top = 0.52 + up, side = 1.50 * ( half0 - x ) + up, front = 1.35 * ( tip - o.y ),
          flank = 1.15 * ( tip + 0.16 - o.y ) - 1.55 * x + 0.10;
    float z = top, second = 9.0;
    rise = vec2( 0.0, 0.22 );
    if ( side < z )
    {
        second = z;
        z = side;
        rise = vec2( -1.50 * s, 0.22 );
    }
    else
        second = side;
    if ( front < z )
    {
        second = z;
        z = front;
        rise = vec2( 0.0, -1.35 );
    }
    else
        second = min( second, front );
    if ( flank < z )
    {
        second = z;
        z = flank;
        rise = vec2( -1.55 * s, -1.15 );
    }
    else
        second = min( second, flank );
    edge = second - z;
    return z;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float scale = mix( 1.55, 2.25, sizeP ), t = 0.082 * clockNow() + 0.10 * audioAdvance;
    float turn_all = -0.3 - 0.011 * clockNow();
    vec2  p = rot2( turn_all ) * screenP() * scale + vec2( 0.016, -0.019 ) * clockNow();
    float px = scale / resolution.y, best = 9.0, age, who, born, b_who = 0.0, b_born = -1e5, near0 = 9.0;
    mat2  back = rot2( -turn_all ); // into the picture
    vec2  base = floor( p ), b_q = vec2( 0.0 ), to_lamp = rot2( turn_all ) * vec2( -0.075, 0.100 );
    vec3  b_f = vec3( 0.0, 1.0, 0.0 );
    // who lies on top follows from the time of birth, which never changes; the ages run at different rates, may
    // overtake each other, and then two bodies would change places within one frame
    for ( int j = -2; j <= 2; ++j )
        for ( int i = -2; i <= 2; ++i )
            for ( int e = 0; e < 2; ++e )
            {
                vec2  q = p - chamberAt( base + vec2( i, j ), e, t, age, who, born );
                float r = wallAt( age );
                if ( born < b_born || length( q ) * 0.78 > r )
                    continue;
                vec3 f = bentAt( q, who );
                if ( f.x < r )
                {
                    best = age;
                    b_who = who;
                    b_born = born;
                    b_q = q;
                    b_f = f;
                }
            }
    // the walls of younger chambers beside it: a dark joint, and their shadow away from the lamp
    float dark = 1.0;
    for ( int j = -2; j <= 2; ++j )
        for ( int i = -2; i <= 2; ++i )
            for ( int e = 0; e < 2; ++e )
            {
                vec2  q = p - chamberAt( base + vec2( i, j ), e, t, age, who, born );
                float r = wallAt( age );
                if ( born <= b_born + 1e-3 || length( q ) * 0.78 > r + 0.20 )
                    continue;
                float strong = smoothstep( 0.0, 0.12, age );
                near0 = min( near0, ( bentAt( q, who ).x - r ) / smoothstep( 0.0, 0.05, age ) );
                dark = min( dark, 1.0 - 0.62 * strong * smoothstep( 0.10, -0.06, bentAt( q + to_lamp, who ).x - r ) );
            }
    float r = wallAt( best ), hole = hollowAt( best ), grad = max( length( b_f.yz ), 0.3 );
    float e = ( r - b_f.x ) / grad, inner = ( b_f.x - hole ) / grad;
    vec2  way = b_f.yz / grad;
    // the chamber's colours: its own, the other one of the pair, and the quartz in a hue that is not the wall's
    float turn = fract( 0.27 * b_born + 0.06 * b_who ), pick = fract( b_who * 17.0 );
    float body = turn < 0.52 ? 1.0 : turn < 0.88 ? 2.0
                                                 : 3.0,
          other = body == 1.0 ? 2.0 : 1.0;
    vec3  c = deeper( palOf( body ) ), d = deeper( palOf( other ) ), pale = palOf( 4.0 ),
          night = mix( palOf( 0.0 ), 0.45 * c, 0.6 );
    vec3  jewel = palOf( pick < 0.62 ? other : body == 3.0 ? 2.0
                                                           : 3.0 );
    // the bands, counted from the wall: a broad one of the stone's own colour, clear at one side and deep at the other,
    // then a narrow one that differs; the count follows the bent distance itself, so no band is smeared where the wall
    // bends
    float wide = mix( 5.5, 8.5, bandP ), s0 = r - b_f.x, x = wide * s0 + 0.16 * sin( 2.6 * wide * s0 + Tau * b_who ),
          k = floor( x ), y = x - k;
    float aa = clamp( 1.5 * wide * grad * px, 0.01, 0.2 ), h = hash11( k + 37.0 * b_who + 1.3 ),
          h2 = hash11( k + 37.0 * b_who + 5.9 );
    vec3  broad = mix( h2 < 0.30 ? night : c, h2 < 0.72 ? c : d, h2 < 0.30 ? 0.25 : 0.0 )
                  * mix( 0.80, 1.14, smoothstep( 0.0, 0.66, y ) );
    vec3  narrow = h < 0.42 ? d : h < 0.80 ? mix( pale, c, 0.12 )
                                           : night;
    float line = smoothstep( 0.66 - aa, 0.66 + aa, y ) * smoothstep( 1.0, 1.0 - 2.0 * aa, y );
    vec3  col = mix( broad, narrow, line );
    // two fine growth lines in the broad band
    float fine = smoothstep( 0.30, 0.12, 6.0 * wide * grad * px ), thread = 0.5 + 0.5 * cos( Tau * 4.5 * y );
    col *= 1.0 - 0.20 * fine * ( 1.0 - line ) * smoothstep( 0.75, 0.98, thread );
    col = mix( col, mix( c, pale, 0.66 ), smoothstep( 0.027 + px, 0.027 - px, e ) ); // the skin of the wall
    col = matGrain( col, 0.5 + 0.3 * b_q + b_who, 3.0, 0.07 );
    float deep = 0.90 + 0.25 * clamp( audioBassSlow, 0.0, 1.0 );
    vec2  slope = way * ( 0.26 + 0.9 * matRound( inner, 0.13 ) - 0.9 * matRound( e, 0.055 ) ) * deep;
    slope -= way * 0.30 * smoothstep( 0.32, 0.12, wide * grad * px )
             * ( smoothstep( 0.80, 0.68, y ) - smoothstep( 0.86, 0.98, y ) ) * smoothstep( 0.62, 0.68, y );
    vec3 n = matNormal( back * slope );
    // the lamp is mirrored where the stone is round; on the long even slope it would lie as a pale fan
    float curved = clamp( matRound( inner, 0.13 ) + matRound( e, 0.055 ), 0.0, 1.0 );
    vec3  lit = 0.96 * polished( col, n, 0.08 + 0.72 * curved )
                + 0.06 * matSatin( col, back * vec2( -way.y, way.x ), n, 2.2 );
    // the hollow: points of quartz on rings, tips toward the middle; the place is taken in the round hollow the bent
    // one was made of, and the hollow's radius is 1
    vec2  w = b_q / max( length( b_q ), 1e-4 ) * b_f.x / max( hole, 1e-3 );
    float rho = max( length( w ), 1e-3 ),
          many = fract( b_who * 29.0 ) < 0.55 ? 7.0 + floor( 3.99 * fract( b_who * 53.0 ) )
                                              : 13.0 + floor( 4.99 * fract( b_who * 53.0 ) ),
          cell = Tau / many;
    float drift = 0.80 * t, ring0 = floor( drift - log( rho ) / Ring ), an = atan( w.y, w.x ) / cell;
    float high = -1e3, below = -1e3, edge = 1.0, size = cell, face0 = 0.5, heart = 0.17 + 0.11 * fract( b_who * 71.0 );
    vec2  up = vec2( 0.0 );
    for ( int m = -3; m <= 1; ++m )
    {
        float ring = ring0 + float( m ), R = exp( -Ring * ( ring + 0.5 - drift ) ),
              shift = 0.5 * mod( ring + 4096.0, 2.0 ) + 0.21 * b_who, i0 = floor( an - shift );
        for ( int i = -1; i <= 1; ++i )
        {
            float id = mod( i0 + float( i ) + 4.0 * many, many ), a = ( i0 + float( i ) + 0.5 + shift ) * cell;
            vec2  ha = hash22( vec2( id + 13.0 * b_who, ring ) ), axis = vec2( cos( a ), sin( a ) ),
                  across = vec2( -axis.y, axis.x ), rise;
            float unit = R * cell, tilt = 0.30 * ( ha.x - 0.5 ), ct = cos( tilt ), st = sin( tilt ), near1;
            vec2  o = vec2( dot( w, across ), R - dot( w, axis ) ) / unit;
            o = vec2( ct * o.x + st * o.y, ct * o.y - st * o.x );
            float z = unit
                      * ( 0.34 + 0.10 * ( ha.x + ha.y )
                          + quartzAt( o, ( 0.56 / cell ) * ( 0.88 + 0.20 * ha.y ), 0.56 + 0.12 * ha.x, rise, near1 ) );
            if ( z > high )
            {
                below = high;
                high = z;
                edge = near1;
                size = unit;
                face0 = ha.y + 0.45 * clamp( o.y, -0.8, 0.8 );
                rise = vec2( ct * rise.x - st * rise.y, st * rise.x + ct * rise.y );
                up = across * rise.x - axis * rise.y;
            }
            else
                below = max( below, z );
        }
    }
    float pxq = px / max( hole, 1e-3 ) / max( size, 1e-3 ), seen = smoothstep( 0.16, 0.05, pxq ); // below fourteen
                                                                                                  // pixels a point
                                                                                                  // melts into its
                                                                                                  // colour
    vec3  nq = matNormal( back * up * 0.62 * seen ), LAMP = vec3( -0.424, 0.566, 0.707 );
    float face = clamp( 0.10 + 0.95 * max( dot( nq, LAMP ), 0.0 ) + 0.26 * ( face0 - 0.5 ), 0.0, 1.0 );
    vec3  gem = clearStone( jewel, face )
                + vec3( 1.0, 0.97, 0.92 ) * 0.55
                      * smoothstep( 0.86, 0.96, dot( reflect( vec3( 0.0, 0.0, -1.0 ), nq ), LAMP ) );
    gem += ( 0.10 + 0.55 * jewel ) * 0.55 * seen * smoothstep( 0.034 + pxq, 0.014, edge ); // light runs along the edges
    gem *= mix( 0.72, mix( 0.26, 1.0, smoothstep( 0.0, 0.13, ( high - below ) / max( size, 1e-3 ) ) ),
                seen ); // and
                        // none
                        // falls
                        // between
                        // two
                        // points
    // the polished drop in the middle, set into the bed
    float drop = rho / heart, pxd = px / max( hole * heart, 1e-3 );
    vec2  dir_w = w / rho;
    gem *= mix( 0.30, 1.0, smoothstep( 0.95, 1.75, drop ) );
    vec3 bead = polished( deeper( palOf( body == 3.0 ? 1.0 : pick < 0.62 ? 3.0
                                                                         : other ) ),
                          matNormal( -back * dir_w * 1.7 * pow( min( drop, 1.0 ), 2.6 ) ), 1.0 );
    gem = mix( gem, bead * ( 0.55 + 0.45 * smoothstep( 1.0, 0.86, drop ) ), smoothstep( 1.0 + pxd, 1.0 - pxd, drop ) );
    // the wall's shadow lies on the bed on the lamp's side
    float lamp = clamp( dot( way, normalize( rot2( turn_all ) * vec2( -0.6, 0.8 ) ) ), -1.0, 1.0 );
    gem *= mix( 0.34, 1.0, smoothstep( 0.0, 0.055 + 0.075 * max( lamp, 0.0 ), -inner ) );
    lit = mix( 1.10 * gem, lit, smoothstep( -px, px, inner ) );
    lit *= 0.35 + 0.65 * smoothstep( 0.0, 2.0 * px, abs( inner ) );
    lit *= dark * smoothstep( 0.0, 2.0 * px, e ) * smoothstep( 0.0, 2.0 * px, near0 )
           * ( 0.70 + 0.30 * smoothstep( 0.0, 0.05, near0 ) );
    matFinish( richer( 1.45 * lit ) );
}
