#version 330 core
/*****************************************************************************\
 *                              GimbalField.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Broad enamelled hoops, five in each other, hung like a ship's compass: every hoop turns on two pins in the next
 *  larger one and takes all the smaller ones along, so that ellipses open and shut, line up to a target and fall
 *  apart into a cage again, over a plane of turned dishes.
 *
 *  Why it works: a hoop is the belt of a ball between two cuts, so it can take any turn inside the next belt
 *  without
 *  touching it.  Each hoop's stand is that of the one outside times its own turn about the pins, and the pins sit
 *  by
 *  turns on two axles square to each other, as in a real gimbal.  The look downward is cut exactly with each belt's
 *  outside, its two flat sides and its inside; the shadows are the belts seen from the lamp.
 *
 *  The music: the beats' energy turns the hoops (integrated); the slow bass broadens the belts; the swell widens
 *  the
 *  inlay on them.
 *
 *  Knobs: sizeP how large; beltP slim or broad hoops; waveP how the turning differs from place to place; schemeP
 *  the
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
uniform float beltP;   ///< Belt knob, 0..1.
uniform float waveP;   ///< Wave knob.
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

uniform vec3 startSeed;                              ///< Three random numbers of this appearance.
const vec3   Lamp = vec3( -0.4243, 0.5657, 0.7071 ); ///< The way to the lamp.
const int    Hoops = 5;                              ///< Hoops in a nest.
const float  Step1 = 0.165;                          ///< From hoop to hoop.
const float  Wall = 0.100;                           ///< A hoop's thickness.
float        gClock;                                 ///< The turning's clock.
float        gBelt;                                  ///< Half a hoop's breadth.

/**  A turn about the x axis.
 *
 * @param a  The angle. (in)
 *
 * @return
 *   The matrix.
 **/
mat3 aboutX( float a )
{
    float c = cos( a ), s = sin( a );
    return mat3( 1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c );
}

/**  A turn about the y axis.
 *
 * @param a  The angle. (in)
 *
 * @return
 *   The matrix.
 **/
mat3 aboutY( float a )
{
    float c = cos( a ), s = sin( a );
    return mat3( c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c );
}

/**  How a nest begins: turned as a whole by its number.
 *
 * @param who  The nest's number. (in)
 *
 * @return
 *   The frame that the outermost hoop turns in.
 **/
mat3 nest( float who )
{
    float c = cos( 6.28 * who ), s = sin( 6.28 * who );
    return mat3( c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0 );
}

/**  The next hoop of a nest: each hangs in the one outside it.
 *
 * @param k    The hoop, 0 the outermost.  Hoops are asked for one after another. (in)
 * @param lag  How far this nest is ahead of the others. (in)
 * @param F    The frame of the hoop outside, then this hoop's own: F[2] is its axis, square to its plane. (in,out)
 * @param pin  The way to the pins that carry the next hoop. (out)
 *
 * The hoops stood in three arrays of five until 29.12.2026.  An array that is written and read at a running index lies
 * in the card's memory and not in its registers: 7 ms a picture.
 **/
void hoop( int k, float lag, inout mat3 F, out vec3 pin )
{
    float f = float( k ), rate = k == 0 ? 0.62 : k == 1 ? -0.85
                                             : k == 2   ? 0.74
                                             : k == 3   ? -1.02
                                                        : 1.2;
    float a = rate * gClock + lag * ( 1.0 + 0.35 * f ) + 1.3 * f;
    a += 0.22 * sin( 2.0 * a );
    F = F * ( ( k & 1 ) == 0 ? aboutX( a ) : aboutY( a ) );
    pin = ( k & 1 ) == 0 ? F[1] : F[0];
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    gClock = 0.18 * sceneTime + 0.12 * audioAdvance + 6.28 * startSeed.x;
    gBelt = mix( 0.135, 0.20, beltP ) * ( 0.97 + 0.08 * clamp( audioBassSlow, 0.0, 1.0 ) );
    float scale = mix( 2.7, 3.7, sizeP ), px = scale / resolution.y,
          tilt = 0.18 + 0.010 * sceneTime + 6.28 * startSeed.y;
    mat2  turn = rot2( tilt ), back = rot2( -tilt );
    vec2  go = vec2( -0.047, 0.056 ) * sceneTime + 20.0 * startSeed.yz;
    vec3  sum = vec3( 0.0 );
    for ( int i = 0; i < 4; ++i )
    {
        vec2       jit = vec2( i == 0 || i == 3 ? 0.25 : -0.25, i < 2 ? 0.125 : -0.375 )
                         + vec2( 0.0, i == 1 || i == 3 ? 0.25 : 0.0 );
        vec2       p = turn * ( screenP() * scale + jit * px ) + go;
        const vec2 S = vec2( 2.02, 3.4987426 );
        vec2       a = floor( p / S + 0.5 ) * S, b = ( floor( p / S ) + 0.5 ) * S,
                   mid = dot( p - a, p - a ) < dot( p - b, p - b ) ? a : b;
        float      who = hash21( floor( mid * 2.0 + 0.5 ) + 9.0 ), pw = 1.3 * px;
        vec2       q = back * ( p - mid );
        float      rr = dot( q, q );
        float      lag = 0.45 * dot( mid, vec2( cos( 6.2831853 * waveP ), sin( 6.2831853 * waveP ) ) ) + 0.8 * who;
        mat3       start = nest( who ), F = start;
        vec3       axle = vec3( 0.0, 0.0, 1.0 ), run = vec3( 1.0, 0.0, 0.0 ), pin;
        float      best = -1e3;
        int        part = 0, which = 0; // 1 outside, 2 a flat side, 3 inside, 4 a ball
        vec3       n = vec3( 0.0, 0.0, 1.0 );
        for ( int k = 0; k < Hoops; ++k )
        {
            float ro = 1.0 - Step1 * float( k ), ri = ro - Wall, w = gBelt * ( 1.0 - 0.09 * float( k ) ), z = -1e3;
            if ( rr > ro * ro )
                break; // the hoops further in are smaller still
            hoop( k, lag, F, pin );
            vec3  c = F[2], m = vec3( 0.0 );
            float zo = sqrt( ro * ro - rr ), s = dot( vec3( q, zo ), c ), sg = s < 0.0 ? -1.0 : 1.0;
            int   what = 0;
            if ( abs( s ) <= w )
            {
                z = zo;
                what = 1;
                m = vec3( q, zo ) / ro;
            }
            else
            {
                float zc = ( sg * w - dot( q, c.xy ) ) / ( abs( c.z ) < 1e-4 ? 1e-4 : c.z ), e = rr + zc * zc;
                if ( sg * c.z > 0.0 && e >= ri * ri && e <= ro * ro )
                {
                    z = zc;
                    what = 2;
                    m = sg * c;
                }
                else if ( rr < ri * ri )
                {
                    float zi = -sqrt( ri * ri - rr );
                    if ( abs( dot( vec3( q, zi ), c ) ) <= w )
                    {
                        z = zi;
                        what = 3;
                        m = -vec3( q, zi ) / ri;
                    }
                }
            }
            if ( what > 0 && z > best )
            {
                best = z;
                part = what;
                which = k;
                n = m;
                axle = c;
                run = F[0];
            }
            // the pins that carry the next hoop
            if ( k < Hoops - 1 )
            {
                vec3 at = pin * ( ri - 0.5 * ( Step1 - Wall ) );
                for ( int j = 0; j < 2; ++j )
                {
                    vec2  d = q - ( j == 0 ? at.xy : -at.xy );
                    float g = 0.0030 - dot( d, d );
                    if ( g > 0.0 )
                    {
                        float zp = ( j == 0 ? at.z : -at.z ) + sqrt( g );
                        if ( zp > best )
                        {
                            best = zp;
                            part = 4;
                            which = 9;
                            n = vec3( d, sqrt( g ) ) / 0.0548;
                        }
                    }
                }
            }
        }
        const float Core = 0.205;
        if ( rr < Core * Core && sqrt( Core * Core - rr ) > best )
        {
            best = sqrt( Core * Core - rr );
            part = 4;
            which = 8;
            n = vec3( q, best ) / Core;
        }
        bool  dish = part == 0;
        float r = sqrt( rr );
        if ( dish )
            best = -0.80 - 0.22 * sqrt( max( 1.0 - rr, 0.0 ) );
        vec3 P = vec3( q, best );
        // the hoops between the place and the lamp
        float light1 = 1.0;
        F = start;
        for ( int k = 0; k < Hoops; ++k )
        {
            float R = 1.0 - Step1 * float( k ) - 0.5 * Wall, w = gBelt * ( 1.0 - 0.09 * float( k ) ),
                  e = dot( P, Lamp ), h = e * e - dot( P, P ) + R * R;
            hoop( k, lag, F, pin );
            if ( h <= 0.0 )
                continue;
            float s = sqrt( h ), t1 = -e - s, t2 = -e + s;
            if ( t2 > 0.13 )
            {
                float f = 0.015 + 0.07 * t2;
                light1 *= 1.0
                          - smoothstep( w + f, w - f, abs( dot( P + Lamp * t2, F[2] ) ) )
                                * smoothstep( 0.13, 0.22, t2 );
            }
            if ( t1 > 0.13 )
            {
                float f = 0.015 + 0.07 * t1;
                light1 *= 1.0
                          - smoothstep( w + f, w - f, abs( dot( P + Lamp * t1, F[2] ) ) )
                                * smoothstep( 0.13, 0.22, t1 );
            }
        }
        vec3 col;
        if ( dish )
        {
            // a turned dish with an inlaid star
            float sec = 0.26179939, f = abs( mod( atan( q.y, q.x ) + 0.1 * gClock, 2.0 * sec ) - sec );
            vec2  uv = 0.5 + vec2( who, fract( 7.7 * who ) ) + 0.34 * r * vec2( cos( f ), sin( f ) );
            float wave = sin( 46.0 * r ),
                  petal = f * r
                          - 0.80 * sec * r
                                * sqrt(
                                    max( 1.0 - pow( abs( 2.0 * clamp( ( r - 0.30 ) / 0.54, 0.0, 1.0 ) - 1.0 ), 2.0 ),
                                         0.0 ) );
            vec3  c = mix( palOf( 0.0 ), palOf( who < 0.62 ? 2.0 : 1.0 ), 0.80 );
            c = matGrain( mix( c, palOf( who < 0.62 ? 1.0 : 2.0 ), 0.55 * smoothstep( pw, -pw, petal ) ), uv, 3.0,
                          0.3 );
            col = matSatin( c, vec2( -q.y, q.x ), matNormal( q * 0.55 + q / max( r, 1e-3 ) * 0.10 * wave ), 2.2 ) * 1.7;
            col = mix( col, matMetal( vec3( 1.0, 0.76, 0.36 ), matNormal( q * 0.5 ), 0.35 ),
                       smoothstep( pw, -pw, abs( r - 0.93 ) - 0.012 ) );
            col *= smoothstep( 1.0, 0.97, r ) * 0.5 + 0.5;
            if ( r > 1.0 - pw )
            {
                // where three dishes meet: a pearl in a golden cup on a ground that all nests share
                float at = ( floor( atan( p.y - mid.y, p.x - mid.x ) / 1.0471976 ) + 0.5 ) * 1.0471976;
                vec2  d = back * ( p - mid - 1.1662 * vec2( cos( at ), sin( at ) ) );
                float e = length( d ), R = 0.112;
                vec3  gap = 0.42 * palOf( 1.0 ) * smoothstep( 0.0, 0.10, r - 0.985 );
                gap = mix( gap,
                           matMetal( vec3( 1.0, 0.76, 0.36 ),
                                     matNormal( d / max( e, 1e-4 ) * clamp( ( e - 0.125 ) * 26.0, -0.9, 0.9 ) ), 0.12 ),
                           smoothstep( pw, -pw, abs( e - 0.125 ) - 0.026 ) );
                gap = mix( gap, matGloss( palOf( 3.0 ), vec3( d, sqrt( max( R * R - e * e, 1e-5 ) ) ) / R, 0.06 ),
                           smoothstep( pw, -pw, e - R ) );
                float over = smoothstep( 1.0 - pw, 1.0 + pw, r );
                col = mix( col, gap, over );
                light1 = mix( light1, 1.0, over );
            }
        }
        else if ( part == 4 )
            col = which == 8 ? matGloss( palOf( 3.0 ), n, 0.04 ) : matMetal( vec3( 1.0, 0.76, 0.36 ), n, 0.1 );
        else
        {
            vec3  c = axle, e1 = run, e2 = cross( c, e1 );
            float s = dot( P, c ), w = gBelt * ( 1.0 - 0.09 * float( which ) ), rim = w - abs( s ),
                  sg = s < 0.0 ? -1.0 : 1.0;
            float turn_at = atan( dot( P, e2 ), dot( P, e1 ) ), role = which == 0 ? 1.0 : which == 1 ? 4.0
                                                                                      : which == 2   ? 2.0
                                                                                      : which == 3   ? 1.0
                                                                                                     : 4.0;
            vec3  own = palOf( role ) * ( role > 3.5 ? 0.86 : 1.0 );
            if ( part == 2 )
            {
                float e = length( P ), ro = 1.0 - Step1 * float( which ), d = min( ro - e, e - ro + Wall );
                vec3  o = P / e * ( e > ro - 0.5 * Wall ? 1.0 : -1.0 );
                // a little vaulted, so that a glint wanders over it instead of flashing up
                n = normalize( n + 0.8 * o * matRound( d, 0.022 )
                               + 0.55 * P / e * ( e - ro + 0.5 * Wall ) / ( 0.5 * Wall ) );
                col = mix( matMetal( vec3( 1.0, 0.78, 0.42 ), n, 0.45 ),
                           matSatin( vec3( 0.95, 0.66, 0.28 ), cross( c, P ).xy, n, 2.2 ), 0.45 );
            }
            else
            {
                n = normalize( n + 0.55 * sg * c * matRound( rim, max( 0.036, 2.5 * px ) ) );
                // an inlaid border: lozenges on one hoop, a zigzag on the next
                float b = 0.036, half1 = w - b, across = clamp( abs( s ) / half1, 0.0, 1.0 ),
                      m = which == 0   ? 18.0
                          : which == 1 ? 14.0
                          : which == 2 ? 12.0
                          : which == 3 ? 8.0
                                       : 6.0;
                float u = turn_at * m / 6.2831853, tri = abs( fract( u ) - 0.5 ) * 2.0,
                      cell = 6.2831853 * ( 1.0 - Step1 * float( which ) ) / m;
                float open = 0.84 + 0.06 * clamp( audioSwell, 0.0, 1.0 );
                float fig = ( which & 1 ) == 0
                                ? ( open - tri - across ) * 0.5 * cell * half1 / length( vec2( 0.5 * cell, half1 ) )
                                : ( s / half1 * 0.8 + 1.0 - 2.0 * tri ) * 0.35 * cell * half1
                                      / length( vec2( 0.5 * cell, half1 ) );
                vec2  uv = 0.5 + vec2( who + 0.21 * float( which ), fract( 5.1 * who ) )
                           + vec2( abs( turn_at ) * 0.12, 0.30 * s );
                vec3  ink = role == 1.0   ? ( which == 0 ? palOf( 2.0 ) : 0.86 * palOf( 4.0 ) )
                            : role == 2.0 ? palOf( 1.0 )
                                          : palOf( 1.0 );
                vec3  c1 = part == 3 ? mix( palOf( role == 2.0 ? 1.0 : 2.0 ), palOf( 0.0 ), 0.12 ) : own;
                if ( part == 1 )
                    c1 = mix( c1, ink, smoothstep( -pw, pw, fig ) * smoothstep( b, b + 2.0 * pw, rim ) );
                c1 = matGrain( c1, uv, 3.4, 0.25 );
                col = matGloss( c1, n, 0.13 );
                col = mix( col, matMetal( vec3( 1.0, 0.76, 0.36 ), n, 0.2 ),
                           smoothstep( pw, -pw, abs( rim - b ) - 0.010 ) );
            }
        }
        col *= ( 0.32 + 0.68 * light1 ) * mix( 0.75, 1.1, smoothstep( -0.95, 0.2, best ) );
        sum += min( col, 1.15 );
    }
    matFinish( 0.25 * sum );
}
