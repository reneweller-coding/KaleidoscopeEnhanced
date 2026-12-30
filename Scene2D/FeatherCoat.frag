#version 330 core
/*****************************************************************************\
 *                              FeatherCoat.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  A coat of peacocks' fans, great ones and small ones: out of the heart of every open wheel a new one rises as a
 *  folded bundle of plumes, spreads to both sides until its ends meet at the back, and lies over its parent and its
 *  neighbours; so one after another opens, somewhere every moment.
 *
 *  Broad plumes with eyes stand outside, plain ones in the middle, short ones round a scaly bud.
 *
 *  Why it works: a fan is three rings of feathers with one common root, and a ring has always the same feathers,
 *  only the angle from one
 *  to the next grows until they fill the circle.  In a ring every feather lies over the next one; how broad a
 *  feather is
 *  at a place's distance from the root tells at once which one is the uppermost there, in a closed bundle as in an
 *  open wheel.  All
 *  feathers are bent by turning the plane a little more the farther out it lies.  A vane is made of barbs; every
 *  barb carries its own
 *  piece of the eye, so that the eye is grown and not painted on, and barbs that come near split into finer ones.
 *  A bend of the picture that keeps angles makes giants here and small ones there.
 *
 *  The music: the beat's energy spreads the fans (integrated); the slow bass lifts the feathers; the swell makes
 *  the eyes larger.
 *
 *  Knobs: sizeP how large, swirlP how strongly the feathers are bent, sheenP how much of beetle and peacock colour,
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

uniform float sizeP;   ///< Size knob, 0..1.
uniform float swirlP;  ///< Swirl knob, 0..1.
uniform float sheenP;  ///< Sheen knob, 0..1.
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

uniform vec3 startSeed;                                  ///< Three random numbers of this appearance.
const float  Tau = 6.2831853;                            ///< A full turn.
const float  Pi = 3.14159265;                            ///< Half a turn.
const float  Long[3] = float[3]( 0.40, 0.70, 1.02 );     ///< The rings' lengths.
const float  Many[3] = float[3]( 8.0, 11.0, 14.0 );      ///< How many feathers a ring has.
const float  Width[3] = float[3]( 0.105, 0.160, 0.215 ); ///< Half their width.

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

/**  Silk whose gleam keeps the colour: matSatin() with less white in it, so that a pale feather in full light stays a
 * feather of its colour.
 *
 * @param base   The colour. (in)
 * @param along  The threads' run in the picture. (in)
 * @param n      The normal. (in)
 *
 * @return
 *   The lit colour.
 **/
vec3 silkOf( vec3 base, vec2 along, vec3 n )
{
    vec3  c = matSatin( base, along, n, 2.2 );
    float l = luma( c ), k = l / max( luma( base ), 0.02 );
    return mix( c, base * k, 0.55 * smoothstep( 0.7, 1.6, k ) ) * ( 1.0 - 0.16 * smoothstep( 0.45, 0.95, l ) );
}

/**  A wheel of one generation.
 *
 * @param g     Its place in the lattice. (in)
 * @param e     0 the present generation, 1 the one before. (in)
 * @param t     The clock. (in)
 * @param age   Its age, 0..2. (out)
 * @param who   Its number. (out)
 * @param born  When it began, in the clock's time. (out)
 *
 * @return
 *   Its middle.
 **/
vec2 wheelAt( vec2 g, int e, float t, out float age, out float who, out float born )
{
    vec2  h = hash22( g + 23.0 );
    float rate = 0.88 + 0.24 * h.x, off = 9.0 * h.y, ph = t * rate + off, num = float( int( floor( ph ) ) - e );
    age = ph - num;
    born = ( num - off ) / rate;
    who = hash21( g + 5.9 * num );
    return g + 0.5 + 0.07 * ( hash22( g + 7.3 ) - 0.5 );
}

/**  How large a wheel is; an old one draws itself in again when it is covered.
 *
 * @param age  Its age in generations, 0..2. (in)
 *
 * @return
 *   Its size: an outermost feather is 1.02 of it.
 **/
float sizeAt( float age )
{
    return 0.94 * ( 1.0 - exp( -3.0 * max( age, 0.0 ) ) ) * ( 1.0 - 0.36 * smoothstep( 1.45, 2.0, age ) );
}

/**  How far a ring's feathers are spread.
 *
 * @param m    The ring, 0 the innermost. (in)
 * @param age  The wheel's age. (in)
 *
 * @return
 *   The angle from the first to one beyond the last: a full turn when it is open.
 **/
float spreadAt( int m, float age )
{
    float late = 0.07 * float( 2 - m );
    return Tau * mix( 0.130, 1.0, smoothstep( 0.08 + late, 0.66 + late, age ) );
}

/**  How much the feathers' bend turns the plane at one unit of the way outward.
 *
 * @param age  The wheel's age. (in)
 *
 * @return
 *   An angle.
 **/
float bendAt( float age )
{
    return mix( 0.40, 0.95, swirlP ) * ( 1.0 + 0.8 * ( 1.0 - smoothstep( 0.05, 0.95, age ) ) );
}

/**  A direction in a wheel's own frame, where its feathers run straight and the fan's middle lies at nought.
 *
 * @param r    The way from its middle, in its own size. (in)
 * @param a    The direction in the plane. (in)
 * @param who  Its number. (in)
 * @param age  Its age. (in)
 *
 * @return
 *   The angle, -half a turn .. half a turn.
 **/
float frameAt( float r, float a, float who, float age )
{
    float hand = who < 0.5 ? 1.0 : -1.0, x = hand * a + bendAt( age ) * r + 0.10 * sceneTime
                                             + 0.9 * smoothstep( 0.0, 1.0, age ) + Tau * 7.0 * who
                                             + 0.05 * sin( a + 0.55 * sceneTime + 9.0 * who ) * r;
    return x - Tau * floor( x / Tau + 0.5 );
}

/**  The distance to a feather's edge.
 *
 * @param o  The place in the feather's frame: along the shaft from the root, across. (in)
 * @param l  Its length. (in)
 * @param w  Half its width. (in)
 *
 * @return
 *   The distance, positive inside.
 **/
float vaneAt( vec2 o, float l, float w )
{
    float e = 1.7 * w, c = l - e;
    if ( o.x > c )
    {
        vec2 k = vec2( ( o.x - c ) / e, o.y / w );
        return ( 1.0 - length( k ) ) * w;
    }
    return w * mix( 0.30, 1.0, smoothstep( -0.1 * c, 0.80 * c, o.x ) ) - abs( o.y );
}

/**  How deep a place lies inside a fan: inside the nearest one of its outermost feathers.
 *
 * @param r    The way from its middle, in its own size. (in)
 * @param x    The direction in its frame. (in)
 * @param age  Its age. (in)
 *
 * @return
 *   The distance to its edge in its own size, negative outside.
 **/
float insideAt( float r, float x, float age )
{
    float s = spreadAt( 2, age ) / Many[2], mid = 0.5 * ( Many[2] - 1.0 ),
          f = x - ( clamp( floor( x / s + mid + 0.5 ), 0.0, Many[2] - 1.0 ) - mid ) * s;
    return vaneAt( r * vec2( cos( f ), sin( f ) ), Long[2], Width[2] );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float scale = mix( 1.12, 1.45, sizeP ), t = 0.080 * sceneTime + 0.080 * audioAdvance,
          turn_all = -0.35 + 0.008 * sceneTime;
    // a bend that keeps angles: giants here, small ones there
    const float KB = 1.6, AB = 0.36;
    vec2 p = rot2( turn_all ) * screenP(), s = vec2( KB * p.x - 0.042 * sceneTime + Tau * startSeed.x, KB * p.y );
    float       e1 = exp( s.y ), ch = 0.5 * ( e1 + 1.0 / e1 ), sh = 0.5 * ( e1 - 1.0 / e1 );
    vec2        bent = vec2( 1.0 + AB * cos( s.x ) * ch, -AB * sin( s.x ) * sh );
    p = scale * ( p + AB / KB * vec2( sin( s.x ) * ch, cos( s.x ) * sh ) ) + vec2( -0.026, 0.032 ) * sceneTime
        + 20.0 * startSeed.yz;
    float lean = turn_all - atan( bent.y, bent.x ), px = scale * length( bent ) / resolution.y, b_age = 1.0,
          b_who = 0.0, b_born = -1e5, age, who, born;
    mat2  back = rot2( -lean ); // into the picture
    vec2  base = floor( p ), b_c = p;
    for ( int j = -1; j <= 1; ++j )
        for ( int i = -1; i <= 1; ++i )
            for ( int e = 0; e < 2; ++e )
            {
                vec2  q = p - wheelAt( base + vec2( i, j ), e, t, age, who, born );
                float size = sizeAt( age ), r = length( q ) / max( size, 1e-3 );
                if ( born < b_born || r > 1.04 )
                    continue;
                if ( r < 0.09 || insideAt( r, frameAt( r, atan( q.y, q.x ), who, age ), age ) > 0.0 )
                {
                    b_age = age;
                    b_who = who;
                    b_born = born;
                    b_c = p - q;
                }
            }
    // the wheels above throw their shadow
    vec2  to_lamp = rot2( lean ) * vec2( -0.055, 0.075 );
    float dark = 1.0;
    for ( int j = -1; j <= 1; ++j )
        for ( int i = -1; i <= 1; ++i )
            for ( int e = 0; e < 2; ++e )
            {
                vec2  q = p - wheelAt( base + vec2( i, j ), e, t, age, who, born ), o = q + to_lamp;
                float size = sizeAt( age );
                if ( born <= b_born + 1e-3 || length( q ) > 1.04 * size + 0.20 )
                    continue;
                float r = length( q ) / max( size, 1e-3 ), ro = length( o ) / max( size, 1e-3 );
                float at = -insideAt( r, frameAt( min( r, 1.1 ), atan( q.y, q.x ), who, age ), age ) * size,
                      over = -insideAt( ro, frameAt( min( ro, 1.1 ), atan( o.y, o.x ), who, age ), age ) * size;
                float strong = smoothstep( 0.0, 0.25, size );
                dark = min( dark, 1.0 - 0.54 * strong * smoothstep( 0.08, -0.05, over ) );
                dark *= mix( 1.0, 0.62 + 0.38 * smoothstep( 0.0, 0.05, at ), strong );
            }
    vec2  q = p - b_c;
    float size = max( sizeAt( b_age ), 1e-3 ), r = length( q ) / size, a = atan( q.y, q.x ),
          x = frameAt( r, a, b_who, b_age ), pw = px / size;
    float hand = b_who < 0.5 ? 1.0 : -1.0, shear = -hand * r * bendAt( b_age ); // how the bend leans the shafts
    vec2  outw = q / max( length( q ), 1e-4 ), side = vec2( -outw.y, outw.x );
    // two kinds of wheel, three colours in each
    bool  kind = fract( 0.57 * b_born + 3.7 * b_who ) < 0.5;
    vec3  T1 = bodyOf( palOf( 1.0 ), 0.15, 0.40 ), T2 = bodyOf( palOf( 2.0 ), 0.18, 0.46 ),
          T3 = bodyOf( thirdOf(), 0.22, 0.56 ), T0 = palOf( 0.0 );
    vec3 c_out = kind ? bodyOf( T1, 0.13, 0.30 ) : bodyOf( T2, 0.16, 0.34 ), c_mid = kind ? T2 : T1, lit = 0.12 * c_out;
    float shade = 1.0;
    // first which feather it is, then its picture, once: inside the loop the card would work through it at every step
    bool  found = false;
    float ring = 0.0, id = 0.0, w = 1.0, l = 1.0, d = 1.0, whole = 1.0, strip = 1.0;
    vec2  o = vec2( 1.0, 0.0 );
    for ( int m = 0; m < 3 && !found; ++m )
    {
        w = Width[m];
        l = Long[m];
        if ( r > l + 0.12 )
            continue;
        // so far to either side a feather reaches at this distance from the root: the first one that reaches here lies
        // uppermost
        float e = 1.7 * w, c = l - e,
              half1 = asin(
                  clamp( w * mix( 0.30, 1.0, smoothstep( -0.1 * c, 0.80 * c, r ) ) / max( r, 1e-3 ), 0.0, 1.0 ) );
        if ( r > c )
        {
            float A = 1.0 / ( e * e ) - 1.0 / ( w * w ), B = c / ( r * e * e ),
                  C = ( c * c / ( e * e ) - 1.0 ) / ( r * r ) + 1.0 / ( w * w );
            half1 = min( half1, acos( clamp( ( B - sqrt( max( B * B - A * C, 0.0 ) ) ) / A, -1.0, 1.0 ) ) );
        }
        float s0 = spreadAt( m, b_age ) / Many[m], mid = 0.5 * ( Many[m] - 1.0 ),
              i0 = max( ceil( ( x - half1 ) / s0 + mid ) - 1.0, -2.0 );
        strip = 0.8 * s0 * r; // so much of a feather looks out from under the next one
        for ( int k = 0; k < 5 && !found; ++k )
        {
            float i = i0 + float( k ), own = mod( i + Many[m] + 0.5, Many[m] ) - 0.5, f = x - ( own - mid ) * s0;
            f -= Tau * floor( f / Tau + 0.5 );
            o = r * vec2( cos( f ), sin( f ) );
            if ( i > Many[m] + 1.0 || o.x < 0.0 )
                continue;
            d = whole = vaneAt( o, l, w );
            if ( m < 2 )
            {
                // the vane is torn here and there along its barbs, and the next feather looks through
                float z = hash11( own + 40.0 * float( m ) + 9.0 * b_who ), b = o.x - 0.62 * abs( o.y ),
                      where = l * ( 0.42 + 0.30 * fract( 7.0 * z ) ), y = ( z < 0.5 ? o.y : -o.y ) / w;
                d = min( d, abs( b - where ) + 0.003 - 0.014 * max( y - 0.35, 0.0 ) * step( z, 0.40 )
                                - ( y < 0.35 ? -1.0 : 0.0 ) );
            }
            if ( d < 0.0 )
            {
                shade = min( shade, 0.44 + 0.56 * smoothstep( 0.0, min( 0.045 + 0.02 * float( m ), strip ), -d ) );
                continue;
            }
            found = true;
            ring = float( m );
            id = own;
        }
    }
    if ( found )
    {
        float h = fract( 0.37 * id + 5.0 * b_who + 0.21 * ring ), way = clamp( o.y / ( 0.10 * w ), -1.0, 1.0 ),
              av = abs( o.y ), along0 = o.x / l, b = o.x - 0.95 * av;
        // the barbs: as fine as the eye can still follow, those that come near split in two
        float fine = max( log2( 0.030 / ( 5.0 * pw ) ), 0.0 ), f0 = floor( fine ),
              f1 = smoothstep( 0.25, 0.75, fine - f0 ), step0 = 0.030 * exp2( -f0 ),
              show = smoothstep( 2.5, 5.0, 0.030 / pw );
        float comb0 = b / step0, comb1 = 2.0 * comb0, wave0 = mix( cos( Tau * comb0 ), cos( Tau * comb1 ), f1 ),
              groove = mix( 0.5 - 0.5 * sin( Tau * comb0 ), 0.5 - 0.5 * sin( Tau * comb1 ), f1 );
        vec3  c = ring < 0.5 ? T3 : ring < 1.5 ? c_mid
                                               : c_out;
        c = mix( c, 0.64 * c, smoothstep( 0.70, 0.15, along0 ) ); // deeper toward the root
        // every barb has a tone of its own, and ends where it likes
        float tone0 = hash11( floor( comb0 ) + 31.0 * h + 0.5 ), rag = ( tone0 - 0.5 ) * show;
        c *= 1.0 + 0.22 * rag;
        if ( ring > 1.5 )
        {
            // the eye, barb by barb: a broad soft halo, a clear ring, the field, and a dark heart
            float big = ( 0.80 + 0.10 * clamp( audioSwell, 0.0, 1.0 ) ) * w, bc = l - 2.05 * w,
                  y = av / big + 0.09 * rag, bb = ( o.x - 0.35 * av - bc ) / big + 0.06 * rag,
                  soft = 0.03 + 1.2 * pw / big;
            float g = length( vec2( y, 0.86 * bb ) ), hollow = length( vec2( y, 0.86 * ( bb - 0.16 ) ) );
            vec3  halo = mix( T3, c_mid, 0.12 ), field = kind ? mix( T2, T3, 0.10 ) : T1 * 1.25;
            c *= mix( 0.62, 1.0, smoothstep( 0.0, 0.34 * w, whole + 0.05 * rag * w ) );
            c = mix( c, 0.55 * halo, smoothstep( 1.10, 0.96, g ) );
            c = mix( c, 1.10 * halo, smoothstep( 0.86 + soft, 0.86 - soft, g ) );
            c = mix( c, field, smoothstep( 0.62 + soft, 0.62 - soft, g ) );
            c = mix( c, 0.35 * T1 + 0.5 * T0, smoothstep( 0.36 + soft, 0.36 - soft, hollow ) );
        }
        else
        {
            // laced: a hem of the next ring's colour, a dark line inside it
            float hem = ( 0.17 + 0.05 * rag ) * w, soft = 0.012 * w + 1.2 * pw;
            c = mix( c, 0.40 * c,
                     smoothstep( hem + 0.09 * w + soft, hem + 0.09 * w - soft, whole )
                         * smoothstep( 0.30, 0.55, along0 ) );
            c = mix( c, ring > 0.5 ? c_out : c_mid,
                     smoothstep( hem + soft, hem - soft, whole ) * smoothstep( 0.30, 0.55, along0 ) );
        }
        vec3 film = matFilm( 1.15 + 0.9 * ( along0 - 0.6 ) + 0.35 * av / w + 0.10 * h );
        c = mix( c, film * ( 0.35 + 0.95 * luma( c ) ) + 0.25 * c,
                 ( 0.06 + 0.22 * sheenP ) * smoothstep( 0.35, 0.95, along0 ) );
        vec3  col = matGrain( c, 0.5 + 0.5 * o + h, 3.5, 0.10 );
        float lift = 0.5 + 0.5 * sin( 2.0 * a - 0.8 * sceneTime + 1.4 * ring + 9.0 * b_who );
        vec2  along = normalize( outw + side * shear ), across = hand * vec2( -along.y, along.x );
        // the vane is a flat roof, its tip bends down, the edge that lies on the next feather is raised
        vec2 slope = -across * ( 0.90 * o.y / w + way * 0.45 * matRound( d, 0.16 * w ) )
                     + along
                           * ( 0.30 - 0.80 * smoothstep( 0.55, 1.0, along0 )
                               - 0.30 * lift * ( 0.6 + 0.8 * clamp( audioBassSlow, 0.0, 1.0 ) ) );
        slope -= across * 0.35;
        slope += ( across * way * 0.72 - along * 0.69 ) * 0.22 * wave0 * show;
        vec3 n = matNormal( back * slope );
        vec2 barb = back * ( across * way * 0.72 + along * 0.69 );
        lit = silkOf( col, barb, n ) * 1.35 + 0.52 * matGloss( col, n, 0.85 );
        lit *= 1.0 - 0.24 * show * groove;
        // the shaft: a slim quill of the feather's own colour, it ends in the eye
        float thick = 0.0085 * ( 1.25 - along0 ), thin = smoothstep( 1.2 * pw, 4.5 * pw, strip ),
              quill = thin * smoothstep( l - 1.3 * w, l - 2.2 * w, o.x );
        lit *= 1.0 - 0.45 * quill * smoothstep( 0.018, 0.0, av - thick );
        vec3 bone = matGloss( mix( c, palOf( 4.0 ), 0.22 ) * 1.1,
                              matNormal( back * ( -across * clamp( o.y / thick, -1.0, 1.0 ) ) ), 0.6 );
        lit = mix( lit, bone, smoothstep( pw, -pw, av - max( thick, 0.9 * pw ) ) * quill );
        // (in a bundle so tight that hardly a pixel of each is seen, the single edges are left out)
        lit *= mix( 0.52,
                    mix( 1.0, shade, smoothstep( 0.02, 0.35, b_age ) )
                        * mix( 0.35, 1.0, smoothstep( 0.0, min( 1.8 * pw, 0.4 * strip ), d ) ),
                    thin );
    }
    // the bud that holds the roots: small scales in two sets of spirals
    float R = mix( 0.30, 0.080, smoothstep( 0.03, 0.35, b_age ) ), rho = r / R, dh = r - R;
    vec2  o0 = back * outw;
    if ( dh < 0.10 )
    {
        lit *= 0.35 + 0.65 * smoothstep( 0.0, 0.07, dh );
        float s1 = 9.0 * x / Tau, u1 = s1 + 2.6 * rho, u2 = -s1 + 2.6 * rho, v1 = fract( u1 ), v2 = fract( u2 ),
              up = min( v1, v2 ), clear = smoothstep( 2.0, 5.0, 0.14 * R / pw );
        vec3  bn = matNormal(
            -o0
            * ( 1.1 * rho / sqrt( max( 1.0 - 0.85 * min( rho * rho, 1.0 ), 0.15 ) ) - 1.5 * clear * ( 0.4 - up ) ) );
        vec3 bud = ( 0.8 * matGloss( T3, bn, 0.55 ) + 0.7 * matSatin( T3, o0, bn, 2.2 ) )
                   * mix( 1.0, 0.30 + 0.85 * smoothstep( 0.0, 0.34, up ), clear );
        lit = mix( lit, bud, smoothstep( pw, -pw, dh ) );
    }
    matFinish( 1.25 * lit * dark );
}
