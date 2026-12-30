#version 330 core
/*****************************************************************************\
 *                              TwinRamps.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Two stairs wind up round every tower, over its shoulder, across the square and down into the next shaft, and
 *  there they part and each runs on to another tower: a country of screw towers and wells without an end, seen at a
 *  slant in long shadows.
 *
 *  The ramps wander out of the towers and down into the wells, a light runs up from arch to arch, and a slow wave
 *  goes over the country that turns it inside out: towers sink through the square and become shafts, shafts rise as
 *  towers.
 *
 *  Why it works: round every axis the stairs climb two storeys a turn, round its neighbours two storeys the other
 *  way, so the
 *  sum of all these angles is a height that is lacking nowhere more than a whole number of storeys: this is how
 *  crystals grow
 *  on screw dislocations.  The angles of a whole lattice of screws have a closed form (the arguments of sines,
 *  multiplied
 *  row by row).  The number that is lacking is chosen so that the ramps follow a rolling mean height; where it
 *  changes there
 *  is a wall one storey high.  Its parity names the ramp, the same for its whole length.
 *
 *  The music: the beats' energy turns the towers and drives the wave that turns them inside out (integrated); the
 *  slow bass makes the
 *  storeys higher; the swell brings up the light in the wells.
 *
 *  Knobs: sizeP how high the eye is, storeyP how high a storey, bendP how bent the lattice, schemeP the palette.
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
uniform float storeyP; ///< Storey knob, 0..1.
uniform float bendP;   ///< Bend knob, 0..1.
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
const float  Pi = 3.14159265; ///< Half a turn.
const float  Steps = 9.0;     ///< The steps of one storey; a ramp climbs two storeys a turn.
const float  Tall = 3.4;      ///< How many storeys the mean height rises in a tower and falls in a shaft.
const float  Newel = 0.050;   ///< The radius of the newel post in a tower's axis.
const float  Well = 0.092;    ///< The radius of the shining eye in a shaft's axis.
const float  Riser = 0.070;   ///< What share of a step's way its riser takes.
const float  Focus = 1.15;    ///< How far the picture stands from the eye, its height being 1.
float        gWall;           ///< What share of a storey's way the wall takes at the place meanAt() was asked for last:
                              ///< little at towers and shafts, where it stands upright, much in the middle of a
                              ///< square, where ramps join and part, so that nothing comes or goes at a stroke.
float gStorey;                ///< A storey's height; the towers are 1 from the nearest shafts.
float gTurn;                  ///< How far the ramps have wandered, 0..2 storeys.
float gWave;                  ///< The clock of the wave that makes towers of shafts and shafts of towers.
float gBend;                  ///< How far the lattice is bent.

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

/**  Where a place of the ground lies in the lattice of screws, which is bent, so that no two towers are alike.
 *
 * @param p  The place. (in)
 *
 * @return
 *   The place in the lattice: whole numbers are the axes, an even sum a tower, an odd one a shaft.
 **/
vec2 latticeAt( vec2 p )
{
    return p
           + gBend
                 * vec2( sin( 0.90 * p.x + 0.50 * p.y + 1.3 ) + 0.6 * sin( 1.10 * p.y + 4.0 ),
                         sin( 0.80 * p.y - 0.60 * p.x + 2.9 ) + 0.6 * sin( 0.90 * p.x + 0.4 ) );
}

/**  What the wave makes of an axis: it stays long at both ends and passes quickly through the middle.
 *
 * @param v  The axis, whole numbers in the lattice. (in)
 *
 * @return
 *   1 where the even axes are towers and the odd ones shafts, -1 the other way round.
 **/
float swingAt( vec2 v )
{
    float s = sin( 0.70 * v.x + 0.50 * v.y + gWave );
    return s * ( 1.20 - 0.20 * s * s );
}

/**  What stands in an axis: a post on a tower, an eye of light in a shaft; while one becomes the other, the one
 * passes into the other.
 *
 * @param c  The axis, whole numbers in the lattice. (in)
 *
 * @return
 *   x its radius, y its height over the mean one in storeys, z 1 on a tower, 0 in a shaft.
 **/
vec3 coreAt( vec2 c )
{
    float up = smoothstep( -0.45, 0.45, ( 1.0 - 2.0 * mod( c.x + c.y, 2.0 ) ) * swingAt( c ) );
    return vec3( mix( Well, Newel, up ), mix( -0.85, 1.42, up ), up );
}

/**  The mean height; it also sets gWall.
 *
 * @param v  The place in the lattice. (in)
 *
 * @return
 *   The height, in storeys.
 *
 * Every axis swings as a whole, and the slope ends level at the border to the next one: so the stairs never run level
 * beside the slope anywhere but in the middle of a square, and nothing can come up out of the ground as a hump of its
 * own; a tower becomes a shaft only by way of a level fan of steps.
 **/
float meanAt( vec2 v )
{
    vec2 c = floor( v + 0.5 ), a = cos( Pi * ( v - c ) ), b = a * a;
    gWall = mix( 0.120, 0.036, smoothstep( 0.03, 0.36, b.x + b.y ) );
    return ( 1.0 - 2.0 * mod( c.x + c.y, 2.0 ) ) * 1.69 * b.x * b.y / ( ( a.x + 0.3 ) * ( a.y + 0.3 ) ) * Tall
               * swingAt( c )
           + 0.5 * sin( 0.18 * v.x - 0.25 * v.y - 0.8 * gWave );
}

/**  How high the stairs have climbed round all the screws together.
 *
 * @param v  The place in the lattice. (in)
 *
 * @return
 *   The height in storeys, up to two storeys more or less.
 **/
float climbAt( vec2 v )
{
    // one row of screws, turning left and right by turns, has the angle of (sin(pi x), sinh(pi y)); five rows are
    // enough, what lies beyond them no longer turns anything
    float row = floor( v.y + 0.5 ), up = exp( Pi * ( v.y - row ) ), dn = 1.0 / up, s = sin( Pi * v.x );
    vec2  a = vec2( s, 0.5 * ( up - dn ) );
    vec4  o = 0.5
              * vec4( 0.0432139 * up - 23.1406926 * dn, 23.1406926 * up - 0.0432139 * dn,
                      0.0018674 * up - 535.4916555 * dn, 535.4916555 * up - 0.0018674 * dn );
    a = vec2( a.x * s + a.y * o.x, a.y * s - a.x * o.x );
    a = vec2( a.x * s + a.y * o.y, a.y * s - a.x * o.y );
    a = vec2( a.x * s - a.y * o.z, a.y * s + a.x * o.z );
    a = vec2( a.x * s - a.y * o.w, a.y * s + a.x * o.w );
    return ( 1.0 - 2.0 * mod( row, 2.0 ) ) * atan( a.y, a.x ) / Pi;
}

/**  Where and how fast the stairs climb.
 *
 * @param v  The place in the lattice. (in)
 *
 * @return
 *   How climbAt() changes with the place, in storeys; three rows of screws are enough for it.
 **/
vec2 slopeAt( vec2 v )
{
    float row = floor( v.y + 0.5 ), up = 0.5 * exp( Pi * ( v.y - row ) ), dn = 0.25 / up, s = sin( Pi * v.x ),
          c = cos( Pi * v.x ), s2 = s * s + 1e-5;
    vec3  a = up * vec3( 1.0, 0.0432139, 23.1406926 ), b = dn * vec3( 1.0, 23.1406926, 0.0432139 ), sh = a - b,
          ch = a + b, w = vec3( 1.0, -1.0, -1.0 ) / ( s2 + sh * sh );
    return ( 1.0 - 2.0 * mod( row, 2.0 ) ) * vec2( -c * dot( sh, w ), s * dot( ch, w ) );
}

/**  The height of stairs and walls, where meanAt() was asked last.
 *
 * @param q     How high the stairs have climbed, in storeys. (in)
 * @param mean  The mean height there, in storeys. (in)
 *
 * @return
 *   The height, in storeys.
 **/
float stairAt( float q, float mean )
{
    float u = q - mean, st = Steps * q;
    return ( floor( st ) + clamp( ( fract( st ) - 1.0 + Riser ) / Riser, 0.0, 1.0 ) ) / Steps - floor( u )
           - clamp( ( fract( u ) - 1.0 + gWall ) / gWall, 0.0, 1.0 );
}

/**  How high the ground stands.
 *
 * @param v     The place in the lattice. (in)
 * @param mean  The mean height there, in storeys. (in)
 *
 * @return
 *   The height, in storeys.
 **/
float heightAt( vec2 v, float mean )
{
    vec2  c = floor( v + 0.5 ), d = v - c;
    float from = dot( d, d );
    if ( from < Well * Well )
    {
        vec3 core = coreAt( c );
        if ( from < core.x * core.x )
            return mean + core.y;
    }
    return stairAt( climbAt( v ) - gTurn, mean );
}

/**  The paving of a square: large slabs in two tones laid cornerwise, a lozenge in every dark one.
 *
 * @param stone  The stone's colour. (in)
 * @param v      The place in the lattice. (in)
 * @param wide   The breadth of a pixel there. (in)
 *
 * @return
 *   The colour.
 *
 * It lies still while the steps wander over it.
 **/
vec3 pavedOf( vec3 stone, vec2 v, float wide )
{
    vec2  tile = 3.0 * vec2( v.x + v.y, v.x - v.y ), id = floor( tile ), f = abs( tile - id - 0.5 );
    float fine = 4.24 * wide, joint = smoothstep( 0.022 + fine, 0.022 - fine, 0.5 - max( f.x, f.y ) );
    vec3  slab = stone
                 * ( mod( id.x + id.y, 2.0 ) > 0.5
                         ? mix( 0.60, 1.12, smoothstep( -1.4 * fine, 1.4 * fine, 0.27 - f.x - f.y ) )
                         : 0.92 )
                 * ( 1.0 - 0.45 * joint );
    return mix( stone * 0.80, slab, smoothstep( 0.0062, 0.0036, wide ) );
}

/**  How much of the lamp reaches a place.
 *
 * @param at    The place, its height in plane units. (in)
 * @param lamp  The way to the lamp. (in)
 * @param s     Where the search begins; the looks of a pixel begin at different places. (in)
 *
 * @return
 *   1 all, 0 nothing.
 **/
float litAt( vec3 at, vec3 lamp, float s )
{
    float dark = 0.0;
    for ( int i = 0; i < 24; ++i )
    {
        vec3  p = at + lamp * s;
        vec2  v = latticeAt( p.xy );
        float mean = meanAt( v );
        // above the highest thing that can stand there nothing needs to be looked up
        float over = p.z - gStorey * ( mean + 1.45 );
        if ( over < 0.0 )
            dark = max( dark, smoothstep( 0.0, 0.012 + 0.105 * s, gStorey * heightAt( v, mean ) - p.z ) );
        s += max( 0.014 + 0.050 * s, 0.42 * over );
        if ( dark > 0.99 || s > 0.85 )
            break;
    }
    return 1.0 - dark;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    gStorey = mix( 0.125, 0.165, storeyP ) * ( 1.0 + 0.16 * clamp( audioBassSlow, 0.0, 1.0 ) );
    gTurn = mod( 0.080 * sceneTime + 0.100 * audioAdvance, 2.0 );
    gWave = 0.085 * sceneTime + 0.090 * audioAdvance + 6.28 * startSeed.x;
    gBend = mix( 0.12, 0.25, bendP );
    // the eye glides over the country and turns very slowly
    float       yaw = 6.28 * startSeed.y + 0.010 * sceneTime, high = mix( 1.95, 2.50, sizeP );
    vec2        fwd = vec2( cos( yaw ), sin( yaw ) ), right = vec2( fwd.y, -fwd.x ),
                go = 30.0 * startSeed.yz + vec2( 0.078, 0.047 ) * sceneTime;
    const float Down = 0.7880, Level = 0.6157; // the look's slant, 52 degrees
    vec3        ahead = vec3( fwd * Level, -Down ), upward = vec3( fwd * Down, Level ), aside = vec3( right, 0.0 );
    vec3        lamp = normalize( vec3( -0.80 * right - 0.42 * fwd, 0.60 ) ), eye = vec3( go, high );
    vec3        c0 = palOf( 0.0 ), c1 = deeper( palOf( 1.0 ) ), c2 = deeper( palOf( 2.0 ) ), hot = palOf( 3.0 ),
                pale = palOf( 4.0 ), sum = vec3( 0.0 ), seen = vec3( 0.0 );
    // where the accent is pale or of the stone's own hue, the lamps burn amber
    float full = max( hot.r, max( hot.g, hot.b ) ),
          lost = max( smoothstep( 0.50, 0.36, 1.0 - min( hot.r, min( hot.g, hot.b ) ) / max( full, 0.05 ) ),
                      smoothstep( 0.945, 0.970, dot( normalize( hot + 1e-3 ), normalize( palOf( 1.0 ) + 1e-3 ) ) ) );
    hot = mix( hot, vec3( 1.0, 0.64, 0.22 ), lost );
    vec3  trim = 0.92 * mix( pale, hot, 0.50 );
    vec3  both = c1 + c2, tint = mix( vec3( 1.0 ), both / max( max( both.r, max( both.g, both.b ) ), 0.05 ), 0.35 ),
          haze = mix( c0, mix( c1, pale, 0.25 ), 0.55 );
    float top = 6.0 * gStorey, floor0 = -5.8 * gStorey, swell = 0.75 + 0.45 * clamp( audioSwell, 0.0, 1.0 );
    float runs = 1.0 * sceneTime + 1.1 * audioAdvance, begin = 0.0, lit0 = 1.0, lit1 = 1.0, face0 = -1.0,
          face1 = -1.0; // begin: down to there no look of this pixel meets anything
    // (the loops begin at a number the compiler cannot know, always 0: written out they would take the driver a second)
    for ( int look = min( int( sceneTime ), 0 ); look < 4; ++look )
    {
        int   i = look == 1 ? 2 : look == 2 ? 1
                                            : look; // the two that lie farthest apart first
        vec2  jit = vec2( i == 0 || i == 3 ? 0.25 : -0.25, i < 2 ? 0.125 : -0.375 )
                    + vec2( 0.0, i == 1 || i == 3 ? 0.25 : 0.0 );
        vec2  sp = screenP() + jit / resolution.y;
        vec3  ray = normalize( ahead * Focus + aside * sp.x + upward * sp.y );
        float s = max( ( high - top ) / -ray.z, begin ), last = ( high - floor0 ) / -ray.z, before = s,
              was = -1e3; // was: the tread passed last
        // down to the storey in which the ground must lie, as fast as its steepest slope allows; inside it, and from a
        // little above the treads, so that no edge is met unawares, in small steps
        for ( int k = min( int( sceneTime ), 0 ); k < 84; ++k )
        {
            vec3  p = eye + ray * s;
            vec2  v = latticeAt( p.xy ), d = v - floor( v + 0.5 );
            float mean = meanAt( v ),
                  over = p.z - gStorey * ( mean + 1.11 + 0.37 * smoothstep( 0.13, 0.055, length( d ) ) ),
                  ds = 0.0066 * s;
            if ( over > 0.0 )
            {
                if ( look == 0 && was < -1e2 && over > 0.03 )
                    begin = s;
                ds = max( 0.42 * over, ds );
                was = was < -1e2 ? was : -1e1;
            }
            else
            {
                float h = gStorey * heightAt( v, mean );
                if ( p.z < h )
                    break;
                if ( was - h > 0.02 * gStorey && p.z < was )
                {
                    // past an edge that falls away: did the look cut its corner?  Else every edge would be a saw.  The
                    // search goes to the very end of the tread, for behind it the wall may fall as steeply as the look
                    // itself
                    float lo = before, hi = s, met = -1.0;
                    for ( int m = 0; m < 4; ++m )
                    {
                        float at = 0.5 * ( lo + hi );
                        vec2  vm = latticeAt( eye.xy + ray.xy * at );
                        float hm = gStorey * heightAt( vm, meanAt( vm ) );
                        if ( hm > eye.z + ray.z * at )
                        {
                            met = at;
                            break;
                        }
                        if ( hm > was - 0.01 * gStorey )
                            lo = at;
                        else
                            hi = at;
                    }
                    if ( met > 0.0 )
                    {
                        s = met;
                        break;
                    }
                }
                was = h;
            }
            before = s;
            s += ds;
            if ( s > last )
                break;
        }
        float inside = s;
        for ( int k = 0; k < 4; ++k )
        {
            float m = 0.5 * ( before + inside );
            vec3  p = eye + ray * m;
            vec2  v = latticeAt( p.xy );
            if ( p.z < gStorey * heightAt( v, meanAt( v ) ) )
                inside = m;
            else
                before = m;
        }
        // what was hit: the place on the ground tells it, for walls and risers have a breadth of their own
        vec3        p = eye + ray * inside, pa = eye + ray * before;
        const float H = 0.0015;
        vec2 v = latticeAt( p.xy ), va = latticeAt( pa.xy ), vx = latticeAt( p.xy + vec2( H, 0.0 ) ),
             vy = latticeAt( p.xy + vec2( 0.0, H ) ), cell = floor( v + 0.5 ), d = v - cell, climb = slopeAt( v );
        float       mean = meanAt( v ), wall1 = gWall, q = climbAt( v ) - gTurn, u = q - mean,
                    wide = inside / ( Focus * resolution.y ), storey = p.z / gStorey;
        vec2        dq = vec2( dot( climb, vx - v ), dot( climb, vy - v ) ) / H,
                    du = dq - ( vec2( meanAt( vx ), meanAt( vy ) ) - mean ) / H; // du: where the ramps lie side by side
        float gq = max( length( dq ), 0.2 ), gu = max( length( du ), 0.2 ), s1 = fract( Steps * q ), fu = fract( u ),
              top1 = floor( Steps * q ) / Steps - floor( u ), axis = length( d );
        float plaza = smoothstep( 0.10, 0.55, length( dq ) ), square = 1.0 - smoothstep( 0.35, 0.80, length( dq ) ),
              firm = smoothstep( 0.35, 1.20, length( du ) ); // firm: 0 where two ramps are about to join or to part
        vec3        core = coreAt( cell );                         // what stands in the nearest axis
        bool        pillar = axis < core.x || length( va - cell ) < core.x, cliff, riser;
        // a look ends a hair behind the face it meets: what lies under its tread has met the wall or the riser before
        // it
        float under = top1 - storey;
        cliff = !pillar
                && ( fu > 1.0 - wall1
                     || ( under > 0.012 && ( under > 0.13 || ( 1.0 - wall1 - fu ) / gu < s1 / ( Steps * gq ) ) ) );
        riser = !pillar && !cliff && ( s1 > 1.0 - Riser || under > 0.012 );
        // the ramp's colour; it changes at the foot of the wall, and softly where two ramps join
        float edge = floor( u + 0.5 ), melt = max( 0.0010, 0.055 * ( 1.0 - firm ) ), odd = mod( floor( u ), 2.0 );
        vec3  c = mix( mod( edge, 2.0 ) < 0.5 ? c2 : c1, mod( edge, 2.0 ) < 0.5 ? c1 : c2,
                       smoothstep( -melt, melt, u - edge ) ),
              normal = vec3( 0.0, 0.0, 1.0 ), base;
        float shade = 1.0, light_in = 0.0, fan = 0.0, face = odd + ( pillar ? 6.0 : cliff ? 4.0
                                                                                : riser   ? 2.0
                                                                                          : 0.0 );
        vec3  half0 = normalize( lamp - ray );
        vec2  radial = normalize( vec2( dot( d, vx - v ), dot( d, vy - v ) ) + 1e-7 );
        if ( pillar )
        {
            // a fluted post with a lantern on it in a tower's axis; in a shaft's a round eye of light
            float rim = axis / core.x, pr = wide / core.x;
            float high1 = mean + core.y;
            bool  wall = axis >= core.x || p.z < gStorey * high1 - 0.0007 * inside;
            if ( axis < core.x )
            {
                base = trim;
                if ( wall )
                {
                    float y = high1 - storey, fine = smoothstep( 0.16, 0.07, pr );
                    normal = vec3( radial, 0.0 );
                    base *= 1.0
                            - 0.42 * fine * smoothstep( 0.13, 0.17, y ) * ( 0.5 + 0.5 * cos( 9.0 * atan( d.y, d.x ) ) );
                    shade = ( 0.50 + 0.50 * smoothstep( 0.0, 0.35, storey - top1 ) )
                            * ( 1.0 - 0.45 * smoothstep( 0.12, 0.14, y ) * smoothstep( 0.30, 0.14, y ) );
                }
                else
                {
                    // the lantern on the post is the eye of the shaft, grown small
                    float to = mix( 1.2, 0.66, core.z ), lamp1 = smoothstep( to + pr, to - pr, rim );
                    base = mix( base, mix( hot, pale, ( 1.0 - core.z ) * 0.6 * smoothstep( 0.95, 0.15, rim ) ), lamp1 );
                    light_in = swell * lamp1;
                }
            }
            else
            {
                float down = smoothstep( 0.9, -0.8, storey - mean );
                normal = vec3( -radial, 0.0 );
                base = mix( hot, pale, 0.30 * down );
                light_in = mix( 0.35, 0.95, down ) * swell * ( 1.0 - 0.5 * core.z );
            }
        }
        else if ( cliff )
        {
            // a wall one storey high: a coping on top, a panel for every step, a lit arch in every third
            float steep = gStorey / wall1 * length( du ), y = clamp( under, 0.0, 1.0 ), x = abs( s1 - 0.5 ),
                  ax = wide * Steps * gq, ay = wide / gStorey,
                  fine = smoothstep( 0.16, 0.06, ax ) * smoothstep( 1.5, 4.0, steep );
            normal = normalize( vec3( du * gStorey / wall1, 1.0 ) );
            base = mix( c * mix( 0.92, 0.86, firm ), pavedOf( c, v, wide ), square * ( 1.0 - firm ) );
            // a broad bank goes down in four small terraces with an inlaid line at each edge
            float bank = ( 1.0 - smoothstep( 2.0, 5.0, steep ) ) * smoothstep( 0.20, 0.80, length( du ) ), y4 = 4.0 * y,
                  off = ( 0.5 - abs( fract( y4 ) - 0.5 ) ) * 0.25 * wall1 / gu;
            base *= 1.0 - 0.34 * bank * mod( floor( y4 ), 2.0 );
            base = mix( base, hot,
                        0.75 * bank * smoothstep( 0.0022 + wide, 0.0022, off ) * step( 0.5, y4 ) * step( y4, 3.5 ) );
            float panel = smoothstep( 0.40 + ax, 0.40 - ax, x ) * smoothstep( 0.15 - ay, 0.15 + ay, y );
            base = mix( base * mix( 1.0, 1.22, fine ), base, panel );
            shade = 1.0 - 0.45 * fine * panel * ( smoothstep( 0.27, 0.15, y ) + smoothstep( 0.30, 0.40, x ) * 0.6 );
            float bow = clamp( ( 0.46 - y ) / 0.19, 0.0, 1.0 ), arch = 0.17 * sqrt( max( 1.0 - bow * bow, 0.0 ) );
            float slit = step( mod( floor( Steps * q ) + 90.0, 3.0 ), 0.5 ) * fine
                         * smoothstep( arch + ax, arch - ax, x ) * smoothstep( 0.27 - ay, 0.27 + ay, y )
                         * smoothstep( 0.86 + ay, 0.86 - ay, y );
            // the light runs up from arch to arch
            float run = 0.5 + 0.5 * sin( 2.0 * Pi / 18.0 * floor( Steps * q ) - runs );
            light_in = slit * mix( 0.55, 1.0, smoothstep( 0.30, 0.80, y ) ) * swell
                       * mix( 0.30, 1.25, smoothstep( 0.10, 0.90, run ) );
            base = mix( base, mix( hot, pale, 0.35 * smoothstep( 0.45, 0.85, y ) ), slit );
            float coping = firm * smoothstep( 0.085 + ay, 0.085 - ay, y );
            base = mix( base, trim, coping );
            shade *= 1.0 - firm * 0.45 * smoothstep( 0.085, 0.095, y ) * smoothstep( 0.16, 0.10, y );
            shade *= 1.0 - firm * 0.38 * smoothstep( 0.70, 1.05, y );
        }
        else if ( riser )
        {
            normal = normalize( vec3( -dq * gStorey / Riser, 1.0 ) );
            base = mix( c * mix( 1.0, 0.86, plaza ), pavedOf( c, v, wide ), square );
        }
        else
        {
            // a tread: its nose is round, before the next step and at the foot of the wall it lies in the corner's
            // shade; a pale kerb runs along the ramp's open side
            float nose = s1 / ( Steps * gq ), foot = ( 1.0 - Riser - s1 ) / ( Steps * gq ),
                  open = ( 1.0 - wall1 - fu ) / gu, back = fu / gu;
            float kerb = 0.020;
            float crisp = smoothstep( 0.0062, 0.0026, wide );
            normal = normalize( vec3( -dq / gq * 0.42 * plaza * crisp * matRound( nose, max( 0.010, 2.2 * wide ) )
                                          + du / gu * 0.70 * firm * matRound( open, 0.007 ),
                                      1.0 ) );
            // every tread its own tone of the stone, brushed along the ramp, so that the light stands in fans round the
            // towers
            base = matGrain( mix( c, pale, 0.06 ), 0.5 + 0.25 * v, 3.0, 0.18 )
                   * ( 0.88 + 0.22 * hash11( mod( floor( Steps * q ) + 180.0, 18.0 ) + 3.0 ) );
            float along = dot( vec3( dq / gq, 0.0 ), half0 ), a2 = 1.0 - along * along, a4 = a2 * a2;
            fan = a4 * a4 * a4 * plaza;
            // every tread is a frame of stone round a deep panel; where the ramp widens to a square, the panel is paved
            float level = min( min( nose, foot ), min( open - 0.058, back - 0.020 ) ) - 0.012,
                  near = smoothstep( 0.0056, 0.0034, wide ), loose = 0.030 * ( 1.0 - firm ),
                  in1 = near * smoothstep( -wide - loose, wide + loose, level );
            base = mix( base * ( 1.0 - 0.38 * in1 ), pavedOf( base, v, wide ), square );
            base = mix( base, hot,
                        0.70 * near * firm * smoothstep( 0.40, 0.95, length( dq ) )
                            * smoothstep( 0.0016 + wide, 0.0016, abs( level ) ) );
            base = mix( base, trim, firm * smoothstep( kerb + wide, kerb - wide, open ) );
            shade = ( 1.0 - 0.40 * firm * smoothstep( 0.075, 0.0, back ) )
                    * ( 1.0 - 0.34 * plaza * smoothstep( 0.028, 0.0, foot ) );
            shade *= 1.0 - 0.28 * firm * smoothstep( 0.010 + wide, 0.0, abs( open - kerb ) );
            // a ring of the pale stone round the shining eye
            base = mix( base, trim, ( 1.0 - core.z ) * smoothstep( 0.020 + wide, 0.020 - wide, axis - core.x ) );
        }
        if ( dot( normal, ray ) > 0.0 && normal.z < 0.5 )
            normal = -normal;
        float dif = max( dot( normal, lamp ), 0.0 );
        // the third and the fourth look take over the shadow that an earlier one has found on the same face
        float open1 = look > 1 && face == face0   ? lit0
                      : look > 1 && face == face1 ? lit1
                      : dif > 0.001 && light_in < 0.5
                          ? litAt( p + normal * 0.006 + vec3( 0.0, 0.0, 0.002 ), lamp, 0.012 + 0.005 * float( i ) )
                          : 1.0;
        if ( look == 0 )
        {
            lit0 = open1;
            face0 = dif > 0.001 && light_in < 0.5 ? face : -1.0;
        }
        else if ( look == 1 )
        {
            lit1 = open1;
            face1 = dif > 0.001 && light_in < 0.5 ? face : -1.0;
        }
        dif *= open1;
        // deep places get less of the sky; the wells shine from their floor
        float sky = mix( 0.55, 1.0, smoothstep( -4.5, 1.5, storey ) );
        vec3  col = base * shade * ( tint * ( 0.49 + 0.15 * normal.z ) * sky + vec3( 1.0, 0.96, 0.88 ) * 1.10 * dif )
                    + 0.030 * both * sky;
        col += mix( base, vec3( 1.0, 0.95, 0.86 ), 0.14 ) * 0.72 * fan * min( 2.0 * dif, 1.0 ) * shade;
        col += vec3( 1.0, 0.95, 0.86 ) * 0.35 * pow( max( dot( normal, half0 ), 0.0 ), 40.0 ) * min( 3.0 * dif, 1.0 )
               * shade;
        float well = ( 1.0 - core.z ) * smoothstep( 0.48, 0.05, axis ) * smoothstep( 0.5, -3.5, storey );
        col += base * hot * 1.5 * well * swell
               * ( normal.z > 0.5 ? 0.45 : 0.45 + 0.55 * max( dot( normal.xy, -radial ), 0.0 ) );
        col = mix( col, base * ( 0.75 + 0.5 * light_in ), min( light_in, 1.0 ) );
        col = mix( col, haze, 1.0 - exp( -0.17 * max( inside - 1.7, 0.0 ) ) );
        col = min( col, 1.3 );
        sum += col;
        // inside a face two looks say the same as four
        if ( look == 0 )
            seen = col;
        else if ( look == 1 && dot( abs( col - seen ), vec3( 1.0 ) ) < 0.07 )
        {
            sum *= 2.0;
            break;
        }
    }
    matFinish( richer( 1.45 * 0.25 * sum ) );
}
