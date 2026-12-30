#version 330 core
/*****************************************************************************\
 *                              WhiplashVines.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Whip lines grown into garlands: broad limbs of lacquer, hemmed with gold and laid out with leaves, shoot out of
 *  one curl, swing round in long bows, let go, find another limb and grow together with it round a leaf as large as
 *  a hand.
 *
 *  Below them flutes of satin, strings of pearls and twisted cords stream into curls of their own.
 *
 *  Why it works: the lines are the lines of equal phase of an elliptic function whose zeros and poles are the
 *  curls.
 *  Round a curl the phase grows by a whole number, so every line closes up with itself or its neighbours.  The
 *  function has
 *  a second part that grows along the lines exactly as fast as the phase grows across them: leaves, pearls and
 *  cords drawn in
 *  the two keep their shape everywhere, tiny in the curls and large where two limbs meet.  When the curls wander,
 *  limbs let go
 *  of one curl and swing over to another.  Where the ground's function stands still four fields meet in a gusset;
 *  there a
 *  blossom sits, its petals in the four corners.
 *
 *  The music: the beat's energy makes the lines stream along (integrated); the swell broadens the limbs and opens
 *  the
 *  leaves; the slow bass rounds the flutes.
 *
 *  Knobs: curlP how tightly they roll, sizeP how large, bandP how the ground is divided, schemeP the palette.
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

uniform float curlP;   ///< Curl knob, 0..1.
uniform float sizeP;   ///< Size knob, 0..1.
uniform float bandP;   ///< Band knob, 0..1.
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

uniform vec3 startSeed;                      ///< Three random numbers of this appearance.
const float  Pi = 3.14159265;                ///< Pi.
const vec3   Gold = vec3( 1.0, 0.76, 0.36 ); ///< The gold.
vec3         gTone;                          ///< The colour here.
float        gMetal;                         ///< 1 where it is gold, 0 lacquer.
float        gShade;                         ///< Its own shadows.
vec2         gSlope;                         ///< How it rises, across and along the line.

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
    return vec2( dot( a, b ), a.y * b.x - a.x * b.y ) / max( dot( b, b ), 1e-12 );
}

/**  The complex sine and cosine.
 *
 * @param z  The number. (in)
 *
 * @return
 *   The sine in xy, the cosine in zw.
 **/
vec4 csincos( vec2 z )
{
    float e = exp( z.y ), f = 1.0 / e, ch = 0.5 * ( e + f ), sh = 0.5 * ( e - f ), s = sin( z.x ), c = cos( z.x );
    return vec4( s * ch, c * sh, c * ch, -s * sh );
}

/**  How the logarithm of a theta function grows (its zero is the lattice of whole numbers), and the function itself.
 *
 * @param z  The place, the cell is the unit square. (in)
 * @param f  The function. (out)
 *
 * @return
 *   The derivative of its logarithm.
 **/
vec2 theta( vec2 z, out vec2 f )
{
    z -= vec2( 0.0, 0.0 );
    vec4        a = csincos( Pi * z ), b = csincos( 3.0 * Pi * z ), c = csincos( 5.0 * Pi * z );
    const float Q1 = 0.0018674427; // e^(-2 pi) : the second term's share
    const float Q2 = 6.5124121e-9; // e^(-6 pi) : the third's
    f = a.xy - Q1 * b.xy + Q2 * c.xy;
    return cdiv( Pi * ( a.zw - 3.0 * Q1 * b.zw + 5.0 * Q2 * c.zw ), f );
}

/**  The phase of the whip lines at a place.
 *
 * @param p     The place. (in)
 * @param mv    How far the curls stand from their seats: the sources' way, the sinks' way. (in)
 * @param arms  Lines sets a curl swallows, and how steeply they roll in. (in)
 * @param gr    How the phase grows. (out)
 * @param seat  The nearest curl's middle, from the place. (out)
 *
 * @return
 *   The phase, in sets of lines, and the way along a line in the same measure: both grow equally fast, square to
 *   each other, so what is drawn in them keeps its shape.
 **/
vec2 whip( vec2 p, vec4 mv, vec2 arms, out vec2 gr, out vec2 seat )
{
    vec2 z = fract( p ) - 0.5, f1, f2, f3, f4;
    vec2 c1 = mv.xy + vec2( -0.25 ), c2 = -mv.xy + vec2( 0.25 ), c3 = mv.zw + vec2( 0.25, -0.25 ),
         c4 = -mv.zw + vec2( -0.25, 0.25 );
    vec2 g = theta( z - c1, f1 ) + theta( z - c2, f2 ) - theta( z - c3, f3 ) - theta( z - c4, f4 );
    vec2 num = cmul( f1, f2 ), den = cmul( f3, f4 ), el = cdiv( num, den );
    vec2 lg = vec2( 0.5 * log( max( dot( num, num ), 1e-20 ) / max( dot( den, den ), 1e-20 ) ), atan( el.y, el.x ) );
    vec2 turn = vec2( arms.y, -arms.x ) / ( 2.0 * Pi ), D = cmul( turn, g );
    gr = vec2( D.x, -D.y );
    float best = 1e3;
    for ( int i = 0; i < 4; ++i )
    {
        vec2 s = z - ( i == 0 ? c1 : i == 1 ? c2
                                 : i == 2   ? c3
                                            : c4 );
        s -= floor( s + 0.5 );
        if ( dot( s, s ) < best )
        {
            best = dot( s, s );
            seat = s;
        }
    }
    return cmul( turn, lg );
}

/**  The way to the nearest gusset, a place where the function stands still and four fields meet.
 *
 * @param p    The place. (in)
 * @param mv   How far the curls stand from their seats. (in)
 * @param how  How sharply the fields turn there, and which way; nothing where no gusset is near. (out)
 *
 * @return
 *   The place, seen from the gusset.
 **/
vec2 gusset( vec2 p, vec4 mv, out vec2 how )
{
    const float Q1 = 0.0018674427; // e^(-2 pi) : the second term's share
    vec2        z = fract( p ) - 0.5, z0 = z, go = vec2( 0.0 );
    how = vec2( 1.0, 0.0 );
    for ( int n = 0; n < 4; ++n )
    {
        vec2 g = vec2( 0.0 ), h = vec2( 0.0 );
        for ( int i = 0; i < 4; ++i )
        {
            vec2  c = i == 0 ? mv.xy - 0.25 : i == 1 ? 0.25 - mv.xy
                                          : i == 2   ? mv.zw + vec2( 0.25, -0.25 )
                                                     : vec2( -0.25, 0.25 ) - mv.zw;
            vec4  a = csincos( Pi * ( z - c ) ), b = csincos( 3.0 * Pi * ( z - c ) );
            vec2  f = a.xy - Q1 * b.xy, d = cdiv( Pi * ( a.zw - 3.0 * Q1 * b.zw ), f ),
                  e = cdiv( -Pi * Pi * ( a.xy - 9.0 * Q1 * b.xy ), f ) - cmul( d, d );
            float s = i < 2 ? 1.0 : -1.0;
            g += s * d;
            h += s * e;
        }
        how = h;
        go = cdiv( g, h );
        z -= go * min( 1.0, 0.10 / max( length( go ), 1e-6 ) );
    }
    // on the borders between two gussets' reaches the search does not settle: there is none
    if ( dot( go, go ) > 1e-6 || dot( z0 - z, z0 - z ) > 0.04 )
    {
        how = vec2( 0.0 );
        return vec2( 9.0 );
    }
    return z0 - z;
}

/**  Lays a rounded piece over what is there: colour, relief and the shadow round it.
 *
 * @param d      The distance to its outline, positive inside. (in)
 * @param px     A pixel in the same measure. (in)
 * @param tone   Its colour. (in)
 * @param metal  1 gold, 0 lacquer. (in)
 * @param sl     Its slope, across and along. (in)
 * @param reach  How far its shadow reaches. (in)
 **/
void lay( float d, float px, vec3 tone, float metal, vec2 sl, float reach )
{
    float on = smoothstep( -px, px, d );
    gShade *= mix( 0.30, 1.0, smoothstep( 0.0, reach, -d + 0.15 * reach ) );
    gTone = mix( gTone, tone, on );
    gMetal = mix( gMetal, metal, on );
    gSlope = mix( gSlope, sl, on );
    gShade = mix( gShade, mix( 0.42, 1.0, smoothstep( 0.0, 0.22 * reach + 2.0 * px, d ) ), on );
}

/**  A garland of leaves in a limb: shingled, their tips along the way, each with a rib and veins.
 *
 * @param x     Across the limb, -1 .. 1. (in)
 * @param r     The way along it, in rows of leaves. (in)
 * @param px    A pixel in halves of the limb's breadth. (in)
 * @param one   The leaves' colour. (in)
 * @param two   Every third row's. (in)
 * @param open  How far they spread. (in)
 **/
void leaves( float x, float r, float px, vec3 one, vec3 two, float open )
{
    const float P = 0.80; // from row to row
    float       k0 = floor( r );
    for ( int k = 1; k >= -2; --k )
    {
        float n = k0 + float( k ), odd = mod( n + 900.0, 2.0 );
        for ( int c = 0; c < 2; ++c )
        {
            // one leaf in the middle, then a pair beside it
            float side = c == 0 ? -1.0 : 1.0, cx = odd > 0.5 ? 0.46 * side : 0.0;
            if ( odd < 0.5 && c == 1 )
                continue;
            float lean = 0.42 * cx * open;
            vec2  a = vec2( x - cx * 0.92, ( r - n ) * P );
            a = vec2( a.x * cos( lean ) - a.y * sin( lean ), a.x * sin( lean ) + a.y * cos( lean ) );
            const float L = 2.0 * P;
            float       v = a.y / L; // 0 at the foot, 1 at the tip
            if ( v < 0.0 || v > 1.0 )
                continue;
            float wide = ( odd > 0.5 ? 0.44 : 0.54 ) * open * pow( max( 4.0 * v * ( 1.0 - v ), 0.0 ), 0.60 )
                         * ( 1.2 - 0.45 * v ),
                  d = ( wide - abs( a.x ) ) * 0.8;
            float y = a.x / max( wide, 1e-3 ), rib = exp( -abs( a.x ) * 20.0 );
            vec2  sl = vec2( -0.75 * y + 0.8 * sign( a.x ) * rib, -0.60 * ( v - 0.25 ) );
            float vein = abs( fract( ( a.y - 0.8 * abs( a.x ) ) / ( 0.115 * L ) ) - 0.5 ) * 2.0,
                  seen = smoothstep( 2.5, 6.0, 0.115 * L / px );
            vec3  tone = ( mod( n + 900.0, 3.0 ) < 0.5 ? two : one ) * ( 0.66 + 0.48 * v )
                         * ( 1.0 - 0.20 * seen * smoothstep( 0.5, 1.0, vein ) );
            lay( d, px, mix( tone, Gold, 0.55 * rib * seen ), 0.0, sl, 0.20 );
        }
    }
}

/**  A blossom of four broad petals and four small ones over their gaps, with a knob, and its shadow.
 *
 * @param col   What lies below. (in)
 * @param q     The place from its middle. (in)
 * @param R     Its radius. (in)
 * @param ori   Where the first petal points. (in)
 * @param one   The broad petals' colour. (in)
 * @param two   The small ones'. (in)
 * @param mid   The knob's. (in)
 * @param open  How far it has opened, 0..1. (in)
 * @param turn  How far the drawing is turned in the picture. (in)
 * @param px    A pixel. (in)
 *
 * @return
 *   The picture with the blossom.
 **/
vec3 flower( vec3 col, vec2 q, float R, float ori, vec3 one, vec3 two, vec3 mid, float open, float turn, float px )
{
    vec2 fall = q - rot2( turn ) * vec2( 0.09, -0.12 ) * R;
    for ( int i = 0; i < 2; ++i )
    {
        float L = i == 0 ? R : 0.66 * R, a0 = ori + ( i == 0 ? 0.0 : 0.25 * Pi ),
              wide = ( i == 0 ? 0.40 : 0.27 ) * R * ( 0.94 + 0.12 * open );
        // the shadow first, then the petal
        float af = atan( fall.y, fall.x ) - a0, a = atan( q.y, q.x ) - a0;
        af = a0 + floor( af / ( 0.5 * Pi ) + 0.5 ) * 0.5 * Pi;
        a = a0 + floor( a / ( 0.5 * Pi ) + 0.5 ) * 0.5 * Pi;
        vec2 uf = vec2( cos( af ), sin( af ) ), u = vec2( cos( a ), sin( a ) ), S = vec2( 0.46 * L, wide );
        vec2 gf = vec2( dot( fall, uf ) - 0.54 * L, dot( fall, vec2( -uf.y, uf.x ) ) ) / S,
             g = vec2( dot( q, u ) - 0.54 * L, dot( q, vec2( -u.y, u.x ) ) ) / S;
        col *= mix( 0.30, 1.0, smoothstep( 0.80, 1.45, length( gf ) ) );
        float l = length( g ), d = ( 1.0 - l ) * l / max( length( g / S ), 1e-3 ),
              rib = exp( -abs( g.y ) * 9.0 ) * smoothstep( 0.95, 0.4, g.x ), v = 0.5 + 0.5 * g.x;
        vec2  sl = u * ( -0.55 * g.x )
                   + vec2( -u.y, u.x ) * ( -0.95 * g.y * ( 0.4 + 0.6 * g.y * g.y ) + 0.85 * sign( g.y ) * rib );
        float vein = 2.0 * abs( fract( 5.0 * ( g.x - 0.45 * abs( g.y ) ) ) - 0.5 ), hem = 0.055 * R;
        vec3  tone = ( i == 0 ? one : two ) * mix( 0.50, 1.08, smoothstep( 0.0, 0.75, v ) )
                     * ( 1.0 - 0.16 * smoothstep( 0.5, 1.0, vein ) * smoothstep( 3.0 * px, 7.0 * px, 0.09 * L ) );
        vec3  leaf = matGloss( tone, matNormal( rot2( -turn ) * sl ), 0.13 ) * 1.10
                     * ( 0.50 + 0.50 * smoothstep( 0.0, 0.10 * R, d - hem ) );
        vec2  o = normalize( g / S + 1e-6 );
        o = u * o.x + vec2( -u.y, u.x ) * o.y;
        vec3 rim = matMetal( Gold, matNormal( rot2( -turn ) * o * -1.2 * clamp( 1.0 - 2.0 * d / hem, -1.0, 1.0 ) ),
                             0.3 );
        col = mix( col, mix( rim, leaf, smoothstep( -px, px, d - hem ) ), smoothstep( -px, px, d ) );
    }
    float r = length( q ), B = 0.17 * R, W = 0.05 * R;
    vec2  o = rot2( -turn ) * q / max( r, 1e-5 );
    col *= mix( 0.35, 1.0, smoothstep( 0.9 * ( B + W ), 1.7 * ( B + W ), length( fall ) ) );
    col = mix( col,
               matMetal( Gold, matNormal( o * -1.2 * clamp( ( r - B - 0.5 * W ) / ( 0.5 * W ), -1.0, 1.0 ) ), 0.3 ),
               smoothstep( px, -px, r - B - W ) );
    return mix( col,
                matGloss( mid, matNormal( o * -1.2 * r / sqrt( max( B * B - r * r, 0.12 * B * B ) ) ), 0.12 )
                    * ( 0.55 + 0.45 * smoothstep( B, 0.8 * B, r ) ),
                smoothstep( px, -px, r - B ) );
}

/**  A round stone in a golden setting with a wreath of beads, and its shadow.
 *
 * @param col    What lies below. (in)
 * @param q      The place from the stone's middle. (in)
 * @param R      Its radius. (in)
 * @param tone   Its colour. (in)
 * @param pearl  The beads' colour. (in)
 * @param many   How many beads. (in)
 * @param spin   How far the wreath is turned. (in)
 * @param turn   How far the drawing is turned in the picture. (in)
 * @param px     A pixel. (in)
 *
 * @return
 *   The picture with the stone.
 **/
vec3 jewel( vec3 col, vec2 q, float R, vec3 tone, vec3 pearl, float many, float spin, float turn, float px )
{
    float r = length( q ), W = 0.005 + 0.05 * R, s = sin( Pi / many ) * 0.94, RB = ( R + 2.0 * W ) / ( 1.0 - s ),
          b = RB * s;
    vec2  o = rot2( -turn ) * q / max( r, 1e-4 ), fall = rot2( -turn ) * q - vec2( 0.30, -0.40 ) * R;
    col *= mix( 0.25, 1.0, smoothstep( 0.85 * ( RB + b ), 1.35 * ( RB + b ), length( fall ) ) );
    // the wreath
    float a = atan( q.y, q.x ) - spin, c = floor( a * many / ( 2.0 * Pi ) + 0.5 ) * 2.0 * Pi / many + spin;
    vec2  g = q - RB * vec2( cos( c ), sin( c ) );
    float e = length( g ), bed = r - RB;
    vec3  low = matMetal( Gold, matNormal( o * 0.8 ), 0.4 ) * 0.35;
    vec3  bead = matGloss( pearl, matNormal( rot2( -turn ) * g * -1.1 / sqrt( max( b * b - e * e, 0.12 * b * b ) ) ),
                           0.12 );
    col = mix( col, low, smoothstep( px, -px, abs( bed ) - 0.55 * b ) );
    col = mix( col, bead * ( 0.5 + 0.5 * smoothstep( b, 0.7 * b, e ) ), smoothstep( px, -px, e - b ) );
    vec3 stone = matGloss( tone, matNormal( o * -1.3 * r / sqrt( max( R * R - r * r, 0.15 * R * R ) ) ), 0.12 );
    vec3 ring = matMetal( Gold, matNormal( o * ( R + W - r ) / W * 1.3 ), 0.2 );
    return mix( col, mix( stone * ( 0.55 + 0.45 * smoothstep( R, 0.85 * R, r ) ), ring, smoothstep( -px, px, r - R ) ),
                smoothstep( px, -px, r - R - 2.0 * W ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float t = 0.05 * sceneTime + 0.11 * audioAdvance, turn = 6.28 * startSeed.x + 0.011 * sceneTime;
    float scale = mix( 0.66, 0.88, sizeP ), px = scale / resolution.y, swell = clamp( audioSwell, 0.0, 1.0 );
    vec2  p = rot2( turn ) * screenP() * scale + vec2( 0.010, 0.0075 ) * sceneTime + startSeed.yz;
    vec4  mv = 0.13
               * vec4( cos( 0.067 * sceneTime ), sin( 0.051 * sceneTime ), sin( 0.045 * sceneTime + 2.0 ),
                       cos( 0.059 * sceneTime ) );
    vec4  mw = 0.12
               * vec4( sin( 0.049 * sceneTime + 1.0 ), cos( 0.061 * sceneTime ), cos( 0.055 * sceneTime ),
                       sin( 0.043 * sceneTime + 4.0 ) );
    mat2  back = rot2( -turn );
    float curl = mix( 1.6, 3.0, curlP ), fat = 0.75 + 0.45 * clamp( audioBassSlow, 0.0, 1.0 );
    // the ground: a broad flute, pearls, a second flute, a cord
    vec2  gr, seat, gr2, seat2, F = whip( p, mv, vec2( 3.0, curl ), gr, seat );
    float phi = F.x - 1.2 * t, n = floor( phi ), x = phi - n, steep = max( length( gr ), 1e-3 ), unit = 1.0 / steep;
    vec2  way = gr * unit, run = vec2( -way.y, way.x );
    float a = mix( 0.36, 0.46, bandP ), arm = mod( n + 3000.0, 3.0 );
    float lo = x < a ? 0.0 : x < a + 0.12 ? a
                         : x < 0.89       ? a + 0.12
                                          : 0.89,
          hi = x < a ? a : x < a + 0.12 ? a + 0.12
                       : x < 0.89       ? 0.89
                                        : 1.0;
    float y = 2.0 * ( x - lo ) / ( hi - lo ) - 1.0, half_w = 0.5 * ( hi - lo ) * unit,
          rim = ( 1.0 - abs( y ) ) * half_w, h1 = px / half_w;
    gMetal = 0.0;
    gShade = 1.0;
    gSlope = vec2( 0.0 );
    bool  first = x < a, second = x >= a + 0.12 && x < 0.89;
    float satin = 0.0;
    if ( first || second )
    {
        // as the field grows broad, finer flutes come up between the large ones
        float u = 0.5 * ( y + 1.0 ) * ( first ? 3.0 : 2.0 ), f1 = 2.0 * ( fract( u ) - 0.5 ),
              wide = 2.0 * half_w / ( first ? 3.0 : 2.0 );
        float more = smoothstep( 0.030, 0.075, wide ), f2 = 2.0 * ( fract( 3.0 * u ) - 0.5 ),
              k1 = smoothstep( 3.0 * px, 8.0 * px, wide ), k2 = more * smoothstep( 3.0 * px, 8.0 * px, wide / 3.0 );
        gTone = first ? ( arm < 0.5   ? palOf( 1.0 )
                          : arm < 1.5 ? palOf( 2.0 ) * 0.85
                                      : mix( palOf( 1.0 ), palOf( 0.0 ), 0.40 ) )
                      : ( arm < 0.5   ? mix( palOf( 0.0 ), palOf( 1.0 ), 0.30 )
                          : arm < 1.5 ? mix( palOf( 3.0 ), palOf( 0.0 ), 0.42 )
                                      : palOf( 1.0 ) * 1.15 );
        gTone = matGrain( gTone, 0.5 + 0.8 * p + 0.31 * n, 3.0, 0.25 );
        gShade = mix( 1.0, 0.38 + 0.62 * smoothstep( 1.0, 0.72, abs( f1 ) ), k1 )
                 * mix( 1.0, 0.62 + 0.38 * smoothstep( 1.0, 0.65, abs( f2 ) ), k2 );
        f1 *= smoothstep( 1.0, 0.86, abs( f1 ) );
        f2 *= smoothstep( 1.0, 0.80, abs( f2 ) );
        gSlope = vec2(
            -fat * ( 0.35 * y + ( 0.75 * f1 + 0.35 * f1 * f1 * f1 ) * k1 * ( 1.0 - 0.45 * more ) + 0.7 * f2 * k2 ),
            0.0 );
        satin = 1.0;
    }
    else if ( x < a + 0.12 )
    {
        // pearls as round as their string is wide
        float many = floor( curl / 0.12 + 0.5 ) / curl, c = F.y * many + 1.1 * t, b = 2.0 * ( fract( c ) - 0.5 ),
              e = length( vec2( y, b ) );
        gTone = mix( palOf( 1.0 ), palOf( 0.0 ), 0.45 );
        gSlope = vec2( 0.9 * y, 0.0 );
        lay( 0.90 - e, h1, mod( floor( c ) + 3000.0, 3.0 ) < 0.5 ? palOf( 3.0 ) : palOf( 4.0 ) * 0.92, 0.0,
             -vec2( y, b ) / sqrt( max( 0.90 - e * e, 0.10 ) ), 0.4 );
    }
    else
    {
        // a cord of two strands
        float many = floor( curl / 0.16 + 0.5 ) / curl, s = F.y * many * 2.0 - 1.6 * t + 0.42 * y,
              f = 2.0 * ( fract( s ) - 0.5 );
        gTone = Gold;
        gMetal = 1.0;
        gSlope = vec2( -1.0 * y / sqrt( max( 1.0 - 0.85 * y * y, 0.15 ) ), 0.0 ) + vec2( 0.35, -0.8 ) * f;
        gShade = 0.30 + 0.70 * smoothstep( 1.0, 0.7, abs( f ) );
    }
    vec2 sl = way * gSlope.x + run * gSlope.y;
    vec3 nn = matNormal( back * sl ), lac = matGloss( gTone, nn, 0.14 );
    vec3 col = gMetal > 0.5  ? matMetal( gTone, nn, 0.3 )
               : satin > 0.5 ? 0.55 * lac + 0.95 * matSatin( gTone, back * run, nn, 2.2 )
                             : lac;
    col *= gShade;
    // golden wires between the fields
    float w = min( 0.0050 * scale / 0.75, 0.30 * half_w );
    col *= mix( 0.40, 1.0, smoothstep( 0.0, 0.016, rim - w ) );
    vec3 wire = matMetal(
        Gold, matNormal( back * way * sign( y ) * ( rim / w ) * 1.2 * smoothstep( 0.6, 2.6, w / px ) ), 0.3 );
    col = mix( col, wire * 0.9, smoothstep( px, -px, rim - w ) * smoothstep( 1.0, 2.0, w / px ) );
    // squeezed to a few pixels it melts into its mean
    col = mix( 0.40 * palOf( 1.0 ) + 0.22 * palOf( 2.0 ) + 0.05 * palOf( 4.0 ), col,
               smoothstep( 5.0, 16.0, unit / px ) );
    // a blossom where four fields meet; it closes before two of them would run into one
    float still = length( gr ) * 2.0 * Pi / length( vec2( 3.0, curl ) );
    if ( still < 7.0 )
    {
        vec2  how, q = gusset( p, mv, how );
        float R = 0.074 * smoothstep( 8.0, 26.0, length( how ) );
        how = cmul( how, vec2( curl, -3.0 ) );
        if ( R > 0.004 )
            col = flower( col, q, R, -0.5 * atan( how.y, how.x ), palOf( 3.0 ), palOf( 4.0 ) * 0.93, palOf( 2.0 ),
                          swell, turn, px );
    }
    // the limbs above it
    vec2  F2 = whip( p + vec2( 0.31, 0.17 ), mw, vec2( 2.0, -curl ), gr2, seat2 );
    float psi = F2.x + 0.9 * t, n2 = floor( psi ), yy = psi - n2 - 0.5, unit2 = 1.0 / max( length( gr2 ), 1e-3 ),
          sg = yy < 0.0 ? -1.0 : 1.0;
    vec2  way2 = gr2 * unit2, run2 = vec2( -way2.y, way2.x );
    float half2 = 0.165 + 0.035 * swell, d2 = ( half2 - abs( yy ) ) * unit2,
          away = max( dot( way2 * sg, rot2( turn ) * vec2( 0.6, -0.8 ) ), 0.0 );
    col *= mix( 1.0, mix( 0.22, 1.0, smoothstep( 0.0, 0.016 + 0.06 * away, -d2 ) ), smoothstep( -px, px, -d2 ) );
    if ( d2 > -2.0 * px )
    {
        bool  even = mod( n2, 2.0 ) < 0.5;
        float full = half2 * unit2, hem = min( 0.0080 * scale / 0.75, 0.12 * full ), roll = min( 0.024, 0.24 * full ),
              x2 = yy / half2 / 0.68;
        vec3  body = even ? palOf( 4.0 ) * 0.92 : palOf( 2.0 );
        // the bed of the leaves
        gTone = ( even ? mix( palOf( 1.0 ), palOf( 0.0 ), 0.55 ) : mix( palOf( 3.0 ), palOf( 0.0 ), 0.70 ) );
        gMetal = 0.0;
        gShade = 1.0;
        gSlope = vec2( -0.3 * x2, 0.0 );
        const float Rows = 6.0; // so many rows until the colours come again
        float       rows = Rows * floor( curl / ( 0.18 * 0.68 * 0.80 * Rows ) + 0.5 ) / curl;
        leaves( x2, F2.y * rows + 1.8 * t, px / full / 0.68, even ? palOf( 3.0 ) : palOf( 4.0 ) * 0.92,
                even ? palOf( 2.0 ) : palOf( 1.0 ), 0.92 + 0.14 * swell );
        gSlope *= 0.9;
        // the lacquered roll round them, a wire at its foot, the golden hem outside
        float in1 = d2 - 2.0 * hem - roll, r1 = clamp( 1.0 - 2.0 * ( d2 - 2.0 * hem ) / roll, -1.0, 1.0 );
        gShade *= mix( 0.35, 1.0, smoothstep( 0.0, 0.020, in1 - hem ) );
        lay( hem - abs( in1 ), px, Gold, 1.0, vec2( sg * -1.2 * clamp( -in1 / hem, -1.0, 1.0 ), 0.0 ), 0.010 );
        lay( -in1, px, body, 0.0, vec2( sg * -1.05 * r1, 0.0 ), 0.010 );
        lay( 2.0 * hem - d2, px, Gold, 1.0, vec2( sg * -1.3 * clamp( ( hem - d2 ) / hem, -1.0, 1.0 ), 0.0 ), 0.006 );
        vec3 n2v = matNormal( back * ( way2 * gSlope.x + run2 * gSlope.y ) );
        vec3 top = mix( matGloss( matGrain( gTone, 0.5 + 0.6 * p, 3.0, 0.2 ), n2v, 0.12 ) * 1.08,
                        matMetal( Gold, n2v, 0.45 ), gMetal )
                   * gShade;
        top = mix( body * 0.55, top, smoothstep( 3.0, 9.0, full / px ) );
        col = mix( col, top, smoothstep( -px, px, d2 ) );
    }
    // and one more where the limbs let go of each other
    still = length( gr2 ) * 2.0 * Pi / length( vec2( 2.0, curl ) );
    if ( still < 8.0 )
    {
        vec2  how, q = gusset( p + vec2( 0.31, 0.17 ), mw, how );
        float R = 0.088 * smoothstep( 8.0, 26.0, length( how ) );
        how = cmul( how, vec2( -curl, -2.0 ) );
        if ( R > 0.004 )
            col = flower( col, q, R, -0.5 * atan( how.y, how.x ), palOf( 2.0 ), palOf( 4.0 ) * 0.93, palOf( 3.0 ),
                          swell, turn, px );
    }
    // pearls in the ground's curls, cut stones in the limbs'
    vec3 pearl = mix( palOf( 4.0 ), 1.2 * matFilm( 1.0 + 0.8 * length( seat ) / 0.052 ), 0.25 );
    col = jewel( col, seat, 0.040, pearl, palOf( 2.0 ), 12.0, 0.35 * t, turn, px );
    col = jewel( col, seat2, 0.034, palOf( 3.0 ), palOf( 4.0 ) * 0.92, 12.0, -0.45 * t, turn, px );
    matFinish( col );
}
