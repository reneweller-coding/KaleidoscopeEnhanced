#version 330 core
/*****************************************************************************\
 *                              WanderingCoffers.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  A hall without an end, whose ceiling flows down into slender columns and up again: two families of ribs woven
 *  over and under each other, and in every coffer a shutter cut like a diamond, which draws back from its point and
 *  lets the coloured window behind it shine.
 *
 *  The net wanders, coffer after coffer out of one column, up over the vault and down into the next one, the
 *  opening runs through it in rings, and we glide beneath it over a black mirror of a floor, in which the whole
 *  hall stands once more.
 *
 *  Why it works: an elliptic function with a zero in every second column and a pole in every other one maps the
 *  whole ceiling to a
 *  plain strip; a lattice of lozenges drawn there comes back as a net that winds round every column, meets itself
 *  without a seam and
 *  keeps its angles.  Pushed along in the strip it streams from the zeros to the poles for ever; turned, it turns
 *  neighbouring columns against each
 *  other like wheels.  In the crown between four columns the map stands still: there the coffers grow to great
 *  windows, and the ribs
 *  meet, part and leave with another partner.  The ceiling's height is worked out from the same function, so that
 *  ribs and form are one thing.
 *  The coffers are true hollows with a step in them: where the look ends, on a rib, a wall, the step, the shutter
 *  or the pane, is worked
 *  out, not painted.  Two looks a pixel through the hall and two places in the coffer for each keep every edge
 *  clean.
 *
 *  The music: the beat's energy carries us and the net and opens the shutters (integrated); the swell raises the
 *  vault; the slow bass deepens the coffers.
 *
 *  Knobs: cofferP how many coffers go round a column, slantP how long they are, tallP how high the vault stands,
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

uniform float cofferP; ///< Coffer knob, 0..1.
uniform float slantP;  ///< Slant knob, 0..1.
uniform float tallP;   ///< Tall knob, 0..1.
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
const float  Tau = 6.2831853; ///< A turn.
const float  Neck = 0.20;     ///< How slender a column is: its measure at the floor, the crown has 1.
const float  Lens = 0.72;     ///< The eye's focal length, the picture's height is 1.
const float  Fog = 0.026;     ///< How thick the haze is.
vec3         gEye;            ///< Where the eye is.
vec3         gRt;             ///< The way to the picture's right.
vec3         gUp;             ///< The way to the picture's top.
vec3         gAhead;          ///< The level way we look.
vec3         gLamp;           ///< The way to the hall's lamp.
vec3         gGlass;          ///< The windows' main colour.
vec3         gAmber;          ///< The windows' second colour.
vec3         gRare;           ///< The rare windows' colour.
vec3         gRibU;           ///< The colour of the one family of ribs.
vec3         gRibV;           ///< The colour of the other.
vec3         gGround;         ///< The dark ground.
float        gHigh;           ///< The vault's mean measure.
float        gNum;            ///< How many coffers go round a column.
float        gLen;            ///< How long they are drawn.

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

/**  The elliptic function under the vault, a quotient of two theta series: nought in the columns (i, j) with an even
 * sum, without bound in those with an odd one, of size 1 on all lines half way between.
 *
 * @param w  The place in the ground plan; the columns stand at the whole numbers. (in)
 *
 * @return
 *   Its value.
 **/
vec2 planOf( vec2 w )
{
    vec2  z = 1.5707963 * vec2( 1.0 + w.x - w.y, w.x + w.y );
    float laps = floor( z.y / 3.14159265 + 0.5 ); // from lap to lap the series change their sign: without it a crack
                                                  // runs through the net
    z.y -= 3.14159265 * laps;
    float e = exp( z.y ), up = 0.5 * ( e + 1.0 / e ), dn = 0.5 * ( e - 1.0 / e );
    vec2  c = vec2( cos( z.x ) * up, -sin( z.x ) * dn ), c2 = cmul( c, c );
    vec2  a = cmul( c, vec2( 0.99439767, 0.0 ) + 0.00746977 * c2 ),
          b = vec2( 1.08643481, 0.0 ) - 0.17291147 * c2 + 5.57975e-5 * cmul( c2, c2 );
    return ( mod( laps, 2.0 ) < 0.5 ? 0.91187626 : -0.91187626 ) * vec2( dot( a, b ), a.y * b.x - a.x * b.y )
           / max( dot( b, b ), 1e-10 );
}

/**  The logarithm of a quotient of complex numbers.
 *
 * @param a  Above. (in)
 * @param b  Below. (in)
 *
 * @return
 *   The logarithm, its angle between minus a half turn and a half turn.
 **/
vec2 logOf( vec2 a, vec2 b )
{
    return vec2( 0.5 * log( max( dot( a, a ), 1e-12 ) / max( dot( b, b ), 1e-12 ) ),
                 atan( a.y * b.x - a.x * b.y, dot( a, b ) ) );
}

/**  How the vault's height sways from place to place: high bays and low ones.
 *
 * @param w     The place in the ground plan. (in)
 * @param grad  How it changes there. (out)
 *
 * @return
 *   The height as a part of the mean one.
 **/
float bayOf( vec2 w, out vec2 grad )
{
    const vec2 K = vec2( 0.83, 0.61 );
    float      a = dot( w, K ) + 0.021 * sceneTime + Tau * startSeed.z;
    grad = 0.13 * cos( a ) * K;
    return 1.0 + 0.13 * sin( a );
}

/**  The free space: above nought in the hall, below it in the stone.
 *
 * @param q     The place; what lies under the floor is the hall's mirror image. (in)
 * @param high  The vault's mean measure. (in)
 *
 * @return
 *   The measure of the plan less that of the vault at this height.
 **/
float roomOf( vec3 q, float high )
{
    vec2  f = planOf( q.xz ), grad;
    float m = sqrt( dot( f, f ) ), y = min( abs( q.y ) / ( high * bayOf( q.xz, grad ) ), 6.0 );
    return 2.0 * m / ( 1.0 + m * m ) - Neck * cosh( y );
}

/**  How far a shutter stands open.
 *
 * @param ring  The coffer's ring, counted along the net's way. (in)
 * @param who   Its random number. (in)
 *
 * @return
 *   0 shut, 1 wide open.
 **/
float openAt( float ring, float who )
{
    float c = fract( ring / 9.0 + 0.16 * who - 0.085 * sceneTime - 0.120 * audioAdvance );
    return smoothstep( 0.0, 0.24, c ) * ( 1.0 - smoothstep( 0.72, 0.95, c ) );
}

/**  A rib's face: satin, a little round across, a thread of the other colour let into its middle.
 *
 * @param own     Its colour. (in)
 * @param other   The thread's colour. (in)
 * @param xs      The place across it, -1..1. (in)
 * @param across  The way across it. (in)
 * @param n       The vault's normal. (in)
 * @param rd      The look. (in)
 * @param fine    How clearly its work is to be seen, 0..1. (in)
 *
 * @return
 *   The lit colour.
 **/
vec3 ribFace( vec3 own, vec3 other, float xs, vec3 across, vec3 n, vec3 rd, float fine )
{
    float y = clamp( xs, -1.0, 1.0 ), ay = abs( y ), let1 = fine * smoothstep( 0.25, 0.17, ay );
    vec3  nr = normalize( n + across * mix( y * 0.75, y * -1.2, let1 ) ), hv = normalize( gLamp - rd ),
          body = mix( own, other, let1 );
    vec3  face = body * ( 0.30 + 1.00 * max( dot( nr, gLamp ), 0.0 ) )
                 + mix( body, vec3( 1.0, 0.95, 0.85 ), 0.35 ) * 0.34 * pow( max( dot( nr, hv ), 0.0 ), 9.0 );
    face += own * 0.45 * fine * smoothstep( 0.66, 0.84, ay ) * max( dot( across * sign( y ), gLamp ), 0.0 );
    return face * mix( 1.0, 0.42, fine * smoothstep( 0.10, 0.03, abs( ay - 0.27 ) ) )
           * mix( 0.62, 1.0, smoothstep( 1.02, 0.84, ay ) );
}

/**  One place of the net: what the look meets there, a rib, a wall, the step, the shutter or the window.
 *
 * @param uv     The place in the net. (in)
 * @param ab     How the look goes on behind the ribs' faces, down to the window. (in)
 * @param w1     Half the ribs' width, in coffers. (in)
 * @param fw     A pixel, in coffers. (in)
 * @param n      The vault's normal. (in)
 * @param du     The way across the one family. (in)
 * @param dv     The way across the other. (in)
 * @param rd     The look. (in)
 * @param glow   The light behind. (in)
 * @param high   How far up from the columns' feet, 0..1. (in)
 * @param grain  The glass's finish. (in)
 *
 * @return
 *   The lit colour.
 **/
vec3 cofferAt( vec2 uv, vec2 ab, vec2 w1, vec2 fw, vec3 n, vec3 du, vec3 dv, vec3 rd, float glow, float high,
               vec3 grain )
{
    vec2  c = fract( uv ), id = floor( uv ), w2 = w1 * 1.75, off = min( c, 1.0 - c ), e = c;
    float at = 1.0, what = 0.0, axis = 0.0; // 0 the window, 1 a wall, 2 the step
    for ( int i = 0; i < 2; ++i )
    {
        float h0 = 0.5 * float( i );
        vec2  w = i == 0 ? w1 : w2, from = c + ab * h0, wall = mix( w, 1.0 - w, step( 0.0, ab ) );
        vec2  k = max( ( wall - from ) / ( abs( ab ) + 1e-5 ) * sign( ab + 1e-9 ), 0.0 );
        float near1 = min( k.x, k.y );
        if ( near1 < 0.5 )
        {
            at = h0 + near1;
            what = 1.0;
            axis = k.x < k.y ? 0.0 : 1.0;
            e = c + ab * at;
            break;
        }
        e = c + ab * ( h0 + 0.5 );
        vec2 o1 = min( e, 1.0 - e );
        if ( i == 0 && ( o1.x < w2.x || o1.y < w2.y ) )
        {
            at = 0.5;
            what = 2.0;
            break;
        }
    }
    // the glass goes in broad bands from column to column, an amber one after a coloured one, and here and there one of
    // the third colour
    float ring = id.x - id.y,
          who = hash21( vec2( mod( ring + 9700.0, 97.0 ), mod( id.x + id.y + 40.0 * gNum, gNum ) ) + 3.0 );
    bool  amber = mod( ring + 4000.0, 8.0 ) < 2.5;
    vec3  glass = amber ? gAmber : gGlass;
    if ( who > 0.90 )
        glass = gRare;
    glass = mix( gGlass, glass, high ) * ( 0.86 + 0.28 * fract( 7.0 * who ) ) * grain;
    vec3  rib = mix( gRibU, gRibV, 0.5 ), deep;
    float open1 = openAt( ring, who );
    if ( what < 0.5 )
    {
        vec2  in1 = clamp( ( e - w2 ) / max( 1.0 - 2.0 * w2, 0.05 ), 0.0, 1.0 ), v = 2.0 * in1 - 1.0, av = abs( v );
        vec2  f2 = 2.0 * fw / max( 1.0 - 2.0 * w2, 0.05 );
        float fz = 0.6 * max( f2.x, f2.y ), come = smoothstep( 0.075, 0.030, fz ),
              bowl = 16.0 * in1.x * ( 1.0 - in1.x ) * in1.y * ( 1.0 - in1.y );
        float rr = max( av.x, av.y ), hole = mix( -0.05, 1.05, open1 ), leaf = rr - hole;
        // the window: come near, a border is leaded into it, a narrow strip of the other colour and deep corners
        vec3 other = amber ? gRare : gAmber, pane = mix( glass, glass * 0.62, come * smoothstep( -fz, fz, rr - 0.84 ) );
        pane = mix( pane, other * 0.85, come * smoothstep( fz, -fz, abs( rr - 0.77 ) - 0.07 ) );
        float lead = min( abs( abs( rr - 0.77 ) - 0.07 ), rr > 0.84 ? abs( av.x - av.y ) * 0.7 : 1.0 );
        pane *= mix( 1.0, 0.20, come * smoothstep( 0.012 + fz, 0.012 - fz, lead ) );
        deep = pane * glow * mix( 0.38, 1.18, pow( bowl, 0.60 ) ) * 1.62;
        // the shutter: four leaves cut like a diamond, a bright lip where they meet; they draw back under the frame
        if ( leaf > -0.16 )
        {
            vec3  turn1 = av.x > av.y ? du * sign( v.x ) : dv * sign( v.y ), nl = normalize( n + 0.62 * turn1 );
            vec3  own = mix( gGlass, gGround, 0.40 ), lip = mix( gRibU, gAmber, 0.4 );
            float lit = 0.30 + 0.85 * max( dot( nl, gLamp ), 0.0 )
                        + 0.35 * pow( max( dot( nl, normalize( gLamp - rd ) ), 0.0 ), 12.0 );
            vec3  skin = own * lit * 1.15 + glass * glow * 0.20; // cut so thin that a little light comes through
            skin *= mix( 1.0, 0.45, come * smoothstep( 0.020 + fz, 0.0, abs( av.x - av.y ) ) );
            skin = mix( lip * ( 0.45 + 0.9 * lit ) + glass * glow * 0.25, skin,
                        smoothstep( 0.070 - fz, 0.070 + fz, leaf ) );
            deep *= mix( 0.45, 1.0, smoothstep( 0.0, -0.16, leaf ) );
            deep = mix( deep, skin * mix( 0.55, 1.0, pow( bowl, 0.35 ) ), smoothstep( -fz, fz, leaf ) );
        }
    }
    else if ( what < 1.5 )
    {
        // a wall: the nearer to the window, the more of its light
        vec3 side = axis < 0.5 ? -sign( ab.x ) * du : -sign( ab.y ) * dv;
        deep = ( mix( rib * 0.4, glass, 0.75 ) * glow * ( 0.16 + 0.85 * at * at ) * mix( 0.35, 1.0, open1 )
                 + ( axis < 0.5 ? gRibU : gRibV ) * 0.10 )
               * max( 0.85 + 0.40 * dot( side, gLamp ), 0.62 );
    }
    else
        deep = mix( gGround, gGlass, 0.60 ) * ( 0.30 + 0.60 * max( dot( n, gLamp ), 0.0 ) )
               + glass * glow * 0.22 * mix( 0.3, 1.0, open1 );
    // the ribs, woven: at one crossing the one family lies on top, at the next the other
    vec2  x = mix( c, c - 1.0, step( 0.5, c ) ) / max( w1, vec2( 1e-4 ) ), line1 = floor( uv + 0.5 ),
          cov = 1.0 - smoothstep( -0.5 * fw, 0.5 * fw + 1e-5, off - w1 );
    float fine = smoothstep( 0.17, 0.07, max( fw.x / max( w1.x, 1e-4 ), fw.y / max( w1.y, 1e-4 ) ) );
    bool  u_top = mod( line1.x + line1.y, 2.0 ) < 0.5;
    vec3 face_u = ribFace( gRibU, gRibV, x.x, du, n, rd, fine ), face_v = ribFace( gRibV, gRibU, x.y, dv, n, rd, fine );
    if ( u_top )
        face_v *= mix( 0.30, 1.0, smoothstep( 0.9, 2.3, abs( x.x ) ) );
    else
        face_u *= mix( 0.30, 1.0, smoothstep( 0.9, 2.3, abs( x.y ) ) );
    return u_top ? mix( mix( deep, face_v, cov.y ), face_u, cov.x ) : mix( mix( deep, face_u, cov.x ), face_v, cov.y );
}

/**  One look into the hall.
 *
 * @param rd  Its way. (in)
 * @param px  A pixel. (in)
 *
 * @return
 *   The colour.
 **/
vec3 lookOf( vec3 rd, float px )
{
    const float Far = 12.0;
    float       s = 0.0, lo = 0.0, g_lo = 1.0, g0 = 1.0, s0 = 0.0, g = 1.0, edge = 1e3;
    bool        hit = false;
    for ( int i = 0; i < 64; ++i )
    {
        g = roomOf( gEye + rd * s, gHigh );
        if ( g < 0.0 )
        {
            hit = true;
            break;
        }
        if ( g > g0 )
            edge = min( edge, g0 / ( 3.7 * max( s0, 0.05 ) * px / Lens ) ); // it has just passed something by: how many
                                                                            // pixels off
        g0 = g;
        s0 = s;
        lo = s;
        g_lo = g;
        s += clamp( 0.45 * g, 0.004 + 0.0015 * s, 0.45 );
        if ( s > Far )
            break;
    }
    if ( hit )
    {
        // halve the last step six times, then draw a line between the two ends: a rib must not show stairs
        for ( int i = 0; i < 6; ++i )
        {
            float mid = 0.5 * ( lo + s ), gm = roomOf( gEye + rd * mid, gHigh );
            if ( gm < 0.0 )
            {
                s = mid;
                g = gm;
            }
            else
            {
                lo = mid;
                g_lo = gm;
            }
        }
        s = lo + ( s - lo ) * g_lo / max( g_lo - g, 1e-7 );
    }
    else
        s = Far;
    vec3 q = gEye + rd * s, col;
    vec2 grad, run = vec2( -0.100 * sceneTime - 0.200 * audioAdvance, 0.048 * sceneTime + 0.095 * audioAdvance );
    // the light behind the vault goes before us; the haze takes its colour from there and is deep everywhere else
    float home = pow( max( dot( normalize( rd.xz ), gAhead.xz ), 0.0 ), 5.0 );
    vec3  haze = ( 0.42 * gGlass + 0.10 * gGround ) * ( 1.0 - home ) * ( 1.0 - home )
                 + mix( gAmber, palOf( 4.0 ), 0.30 ) * 1.10 * home * home;
    {
        vec2  f = planOf( q.xz ), d = logOf( planOf( q.xz + vec2( 0.002, 0.0 ) ), f ) / 0.002;
        float m = sqrt( dot( f, f ) ), R = 2.0 * m / ( 1.0 + m * m ), L = log( max( m, 1e-6 ) ), th = atan( f.y, f.x ),
              bay = bayOf( q.xz, grad ), y = min( abs( q.y ) / ( gHigh * bay ), 6.0 );
        vec2  g_l = vec2( d.x, -d.y ), g_t = vec2( d.y, d.x ),
              gxz = -R * tanh( L ) * g_l + Neck * sinh( y ) * y / bay * grad;
        vec3  n = normalize( vec3( gxz.x, -Neck * sinh( y ) / ( gHigh * bay ) * ( q.y < 0.0 ? -1.0 : 1.0 ), gxz.y )
                             + 1e-6 );
        // the net: two families of ribs, winding round the columns the one way and the other
        vec2  uv = vec2( gNum * th + gLen * L, gNum * th - gLen * L ) / Tau + run;
        vec3  gu = vec3( gNum * g_t.x + gLen * g_l.x, 0.0, gNum * g_t.y + gLen * g_l.y ) / Tau,
              gv = vec3( gNum * g_t.x - gLen * g_l.x, 0.0, gNum * g_t.y - gLen * g_l.y ) / Tau;
        vec3  tu = gu - n * dot( gu, n ), tv = gv - n * dot( gv, n );
        float lu = max( length( tu ), 1e-4 ), lv = max( length( tv ), 1e-4 ), ndv = max( -dot( rd, n ), 0.10 );
        // a pixel, in coffers
        vec3 ex = ( gRt + rd * dot( gRt, n ) / ndv ) * s * px / Lens,
             ey = ( gUp + rd * dot( gUp, n ) / ndv ) * s * px / Lens;
        vec2 ax = vec2( dot( gu, ex ), dot( gv, ex ) ), ay = vec2( dot( gu, ey ), dot( gv, ey ) ),
             fw = vec2( length( vec2( ax.x, ay.x ) ), length( vec2( ax.y, ay.y ) ) );
        // how the look goes on behind the ribs' faces, down to the windows
        float depth1 = min( ( 0.26 + 0.12 * clamp( audioBassSlow, 0.0, 1.0 ) ) / max( lu, lv ), 0.055 );
        vec3  on = depth1 * ( rd / ndv + n );
        on *= min( 1.0, 0.28 / max( length( on ), 1e-4 ) );
        vec2 far1 = logOf( planOf( q.xz + on.xz ), f ),
             ab = vec2( gNum * far1.y + gLen * far1.x, gNum * far1.y - gLen * far1.x ) / Tau,
             w1 = min( vec2( 0.095 ), 0.022 * vec2( lu, lv ) );
        // the light behind: strongest ahead of us, and slow broad waves of it go through the whole vault
        vec2  gap = q.xz - gEye.xz - 2.1 * gAhead.xz;
        float glow = 0.62 + 0.75 * exp( -dot( gap, gap ) / 2.6 )
                     + 0.17 * sin( dot( q.xz, vec2( 1.9, -1.4 ) ) + 0.31 * sceneTime );
        glow *= mix( 0.44, 1.0, smoothstep( 1.3 * Neck, 0.75, R ) );
        float high = smoothstep( 1.6 * Neck, 0.72, R );
        vec3  grain = matGrain( vec3( 1.0 ), 0.5 + 0.21 * q.xz, 3.2, 0.40 ), du = tu / lu, dv = tv / lv;
        vec2  sub = 0.25 * ax + 0.125 * ay;
        col = 0.5
              * ( cofferAt( uv + sub, ab, w1, fw, n, du, dv, rd, glow, high, grain )
                  + cofferAt( uv - sub, ab, w1, fw, n, du, dv, rd, glow, high, grain ) );
        // too far to tell rib from window: their mean
        vec3 mean1 = ( gRibU + gRibV ) * 0.13 + mix( gGlass, gAmber, 0.25 ) * glow * 0.40;
        col = mix( col, mean1, smoothstep( 0.20, 0.50, max( fw.x, fw.y ) ) );
        col *= mix( 0.55, 1.0, smoothstep( 0.02, 0.22, -dot( rd, n ) ) );
    }
    col *= mix( 0.60, 1.0, smoothstep( 0.0, 1.3, edge ) );
    col = mix( col, haze, hit ? 1.0 - exp( -Fog * s * s ) : 1.0 );
    float sf = -gEye.y / min( rd.y, -1e-4 ); // where the look meets the floor
    if ( rd.y < 0.0 && s > sf )
    {
        // the floor: black glass, the clearer a mirror the flatter one looks; it keeps clear farther off than the vault
        vec3 low = col * mix( 0.50, 0.90, pow( 1.0 - abs( rd.y ), 5.0 ) ) + gGround * 0.06;
        col = mix( low, haze, max( 1.0 - exp( -0.4 * Fog * sf * sf ), smoothstep( 0.35 * Far, 0.95 * Far, sf ) ) );
    }
    return min( col, vec3( 1.3 ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float px = 1.0 / resolution.y;
    gHigh = ( mix( 0.92, 1.18, tallP ) + 0.10 * clamp( audioSwell, 0.0, 1.0 ) ) / 2.2924317;
    gNum = 10.0 + 2.0 * floor( cofferP * 2.999 );
    gLen = gNum * mix( 0.55, 0.85, slantP );
    // the eye glides along the middle of an aisle, always under the crowns, and looks slowly about
    float way = 0.066 * sceneTime + 0.105 * audioAdvance + 40.0 * startSeed.x;
    float yaw = 0.40 * sin( 0.029 * sceneTime + Tau * startSeed.y ),
          pit = 0.45 + 0.07 * sin( 0.023 * sceneTime + Tau * startSeed.z ), rol = 0.07 * sin( 0.019 * sceneTime + 1.0 );
    gEye = vec3( way, 0.33, 0.5 + 0.15 * sin( 0.037 * sceneTime + 5.0 * startSeed.y ) );
    vec3 fwd = vec3( cos( yaw ) * cos( pit ), sin( pit ), sin( yaw ) * cos( pit ) );
    gRt = vec3( -sin( yaw ), 0.0, cos( yaw ) );
    gUp = vec3( -cos( yaw ) * sin( pit ), cos( pit ), -sin( yaw ) * sin( pit ) );
    gAhead = vec3( cos( yaw ), 0.0, sin( yaw ) );
    gLamp = normalize( -0.62 * gRt - vec3( 0.0, 0.22, 0.0 ) - 0.62 * fwd );
    vec3 A = palOf( 1.0 ), B = palOf( 2.0 ), hot = palOf( 3.0 ), light = palOf( 4.0 );
    gGround = palOf( 0.0 );
    gGlass = A * clamp( 0.20 / max( luma( A ), 0.01 ), 1.0, 1.8 );
    gAmber = mix( light, vec3( 1.0, 0.56, 0.13 ), 0.80 ) * 0.72;
    gRare = max( mix( vec3( luma( B ) ), B, 1.30 ), 0.0 ) * 0.72;
    // the ribs of two colours, neither of them pale
    gRibU = B * clamp( 0.20 / max( luma( B ), 0.01 ), 1.0, 1.7 );
    gRibU *= min( 1.0, 0.38 / max( luma( gRibU ), 0.01 ) );
    gRibV = max( mix( vec3( luma( hot ) ), hot, 1.35 ), 0.0 );
    vec3 c1 = hot - luma( hot ), c2 = A - luma( A );
    gRibV = mix( gRibV, vec3( 1.0, 0.50, 0.14 ),
                 smoothstep( 0.35, 0.85, dot( c1, c2 ) / max( length( c1 ) * length( c2 ), 1e-4 ) ) ); // too like the
                                                                                                       // glass: gold
                                                                                                       // instead
    gRibV = mix( gRibV * min( 1.0, 0.27 / max( luma( gRibV ), 0.01 ) ), gGround, 0.10 );
    vec2 p = rot2( rol ) * screenP(), h = vec2( 0.125, -0.25 ) * px;
    vec3 col = 0.5
               * ( lookOf( normalize( Lens * fwd + ( p.x + h.x ) * gRt + ( p.y + h.y ) * gUp ), px )
                   + lookOf( normalize( Lens * fwd + ( p.x - h.x ) * gRt + ( p.y - h.y ) * gUp ), px ) );
    // the middle tones lie low, so that the show's exposure leaves the lights their full strength
    col *= mix( 0.80, 1.0, smoothstep( 0.70, 1.40, luma( col ) ) );
    matFinish( col );
}
