#version 330 core
/*****************************************************************************\
 *                              PearlingSteel.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  A whirl of steel discs without end: brushed in circles and tempered in colours, they rise out of a deep eye,
 *  grow from grains of dust to shields as large as half the picture, and lie over one another like coins poured
 *  into a funnel.
 *
 *  Every disc carries an hourglass of light, and all the hourglasses turn.
 *
 *  Why it works: the discs' middles form a hexagonal lattice in the logarithm of the plane.  There a zoom and a
 *  turn are
 *  one and the same thing, a shift, so the whirl feeds itself for ever.  The lattice closes round the eye because a
 *  whole
 *  number of its steps makes exactly one turn.  The larger disc always lies over the smaller one, and as all of
 *  them grow
 *  alike, nobody ever changes places.  Every third arm is fluted, and its discs turn.  Threads that were brushed in
 *  circles shine only across their run, so the light on
 *  a disc is a double wedge that points at the lamp; every disc rocks a little like a coin that comes to rest, each
 *  at its
 *  own moment, and its wedge swings along.
 *
 *  The music: the beats' energy drives the whirl and carries the lamp round (integrated); the slow bass dishes the
 *  discs;
 *  the swell tempers the steel further.
 *
 *  Knobs: armsP how many arms cross, tintP how much tempered colour, bellP the shape of the discs' middles, schemeP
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

uniform float armsP;   ///< Arms knob, 0..1.
uniform float tintP;   ///< Tint knob, 0..1.
uniform float bellP;   ///< Bell knob, 0..1.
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

/**  Takes the glare out of a pale colour: it grows a little deeper and more coloured, so that it stays a colour in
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

/**  A disc of the whirl.
 *
 * @param g     Its place in the lattice, two whole numbers. (in)
 * @param a     The lattice's first step, in logarithm and angle. (in)
 * @param b     Its second step. (in)
 * @param from  Where the lattice stands now. (in)
 * @param over  How far a disc reaches, as a share of its way from the eye. (in)
 * @param R     Its radius. (out)
 *
 * @return
 *   Its middle, from the eye.
 **/
vec2 discAt( vec2 g, vec2 a, vec2 b, vec2 from, float over, out float R )
{
    vec2  c = g.x * a + g.y * b + from;
    float e = exp( c.x );
    R = over * e;
    return e * vec2( cos( c.y ), sin( c.y ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float t = 0.060 * sceneTime + 0.110 * audioAdvance, lamp = 2.2 + 0.20 * sceneTime + 0.34 * audioAdvance,
          side = startSeed.x < 0.5 ? -1.0 : 1.0, px = 1.0 / resolution.y;
    vec2  eye = vec2( 0.34 * cos( 0.041 * sceneTime + Tau * startSeed.y ),
                      0.17 * sin( 0.053 * sceneTime + Tau * startSeed.z ) ),
          p = screenP() - eye;
    p.x *= side;
    float r = max( length( p ), 1e-5 );
    vec2  zeta = vec2( log( r ), atan( p.y, p.x ) );
    // a hexagonal lattice of which M steps one way and N the other way make one turn and lead back to the same distance
    float M = armsP < 0.36 ? 7.0 : armsP < 0.70 ? 8.0
                                                : 9.0,
          N = armsP < 0.36 ? 4.0 : 5.0, s = Tau / sqrt( M * M + M * N + N * N );
    float phi = 1.5707963 - atan( 0.8660254 * N, M + 0.5 * N );
    vec2  a = s * vec2( cos( phi ), sin( phi ) ), b = s * vec2( cos( phi + 1.0471976 ), sin( phi + 1.0471976 ) ),
          from = vec2( t, 0.42 * t );
    float over = 0.735 * s, det = a.x * b.y - a.y * b.x;
    vec2  z0 = zeta - from, g0 = floor( vec2( z0.x * b.y - z0.y * b.x, a.x * z0.y - a.y * z0.x ) / det + 0.5 ), g = g0,
          b_o = p;
    // the largest disc over a place lies on top
    float b_r = 0.0, R;
    for ( int j = -2; j <= 2; ++j )
        for ( int i = -2; i <= 2; ++i )
        {
            vec2 h = g0 + vec2( i, j ), o = p - discAt( h, a, b, from, over, R );
            if ( R > b_r && dot( o, o ) < R * R )
            {
                b_r = R;
                b_o = o;
                g = h;
            }
        }
    // the discs above throw their shadow
    float dark = 1.0;
    vec2  to_lamp = vec2( -0.6 * side, 0.8 );
    for ( int j = -2; j <= 2; ++j )
        for ( int i = -2; i <= 2; ++i )
        {
            vec2 h = g0 + vec2( i, j ), o = p - discAt( h, a, b, from, over, R );
            if ( R <= b_r * 1.0001 )
                continue;
            float d = length( o ) - R, far = length( o + to_lamp * 0.16 * R ) - R;
            dark = min( dark, 1.0 - 0.72 * smoothstep( 0.24 * R, -0.10 * R, far ) );
            dark *= 0.62 + 0.38 * smoothstep( 0.0, 0.07 * R, d );
        }
    if ( b_r <= 0.0 )
    {
        matFinish( 0.3 * palOf( 1.0 ) );
        return;
    }
    vec2  q = b_o / b_r; // the place on the disc, its radius 1
    float l = length( q ), pw = px / b_r, show = smoothstep( 4.0, 14.0, 1.0 / pw );
    vec2  o = q / max( l, 1e-4 );
    // which arm: the number is the same whichever way round the eye it is counted
    float num = g.x * N - g.y * M, arm = mod( num + 3000.0, 3.0 );
    float who = hash11( mod( num * 7.0 + 5.0 * arm, 61.0 ) + 0.5 );
    vec3  c1 = deeper( palOf( 1.0 ) ), c2 = deeper( palOf( 2.0 ) ), hot = palOf( 3.0 ),
          pale = mix( deeper( palOf( 4.0 ) ), palOf( 4.0 ), 0.45 );
    vec3  tone = arm < 0.5 ? c1 : arm < 1.5 ? c2
                                            : mix( pale, c1, 0.55 ) * 0.75;
    // tempered: straw, purple and blue follow one another toward the rim
    vec3 film = matFilm( 0.95 + 0.75 * l + 0.30 * who + 0.20 * clamp( audioSwell, 0.0, 1.0 ) );
    tone = mix( tone, film * ( 0.30 + 0.90 * luma( tone ) ), ( 0.10 + 0.32 * tintP ) * smoothstep( 0.35, 1.0, l ) );
    // the disc rocks: its normal goes round
    float roll = ( who < 0.5 ? 0.42 : -0.42 ) * sceneTime + Tau * who + 0.9 * num;
    vec2  rock = 0.20 * vec2( cos( roll ), sin( roll ) );
    float bell = mix( 0.17, 0.27, bellP ), step0 = 0.70, dish = 0.22 + 0.22 * clamp( audioBassSlow, 0.0, 1.0 );
    // the profile: a bell in the middle, a wide bow, a groove, a flat rim with a rounded edge
    vec2  slope = -o * dish * ( l - 0.45 ) - rock;
    float from_bell = l - bell, groove = l - step0;
    slope += o * 0.75 * exp( -pow( from_bell / 0.035, 2.0 ) );
    // two of three arms are brushed in circles, the third is fluted and turns
    bool  fluted = arm > 1.5;
    float rings = 52.0, wave = cos( Tau * l * rings ), fine = smoothstep( 2.6, 6.0, 1.0 / ( rings * pw ) );
    float spin = ( who < 0.5 ? 0.22 : -0.22 ) * sceneTime + 0.30 * num, ray = 30.0 * ( atan( o.y, o.x ) + spin ),
          flute = cos( ray ), wide_ray = smoothstep( 4.0, 12.0, Tau * l / ( 30.0 * pw ) );
    if ( fluted )
        slope += vec2( -o.y, o.x ) * 0.55 * sin( ray ) * wide_ray * smoothstep( bell + 0.02, bell + 0.12, l )
                 * smoothstep( step0 - 0.02, step0 - 0.10, l );
    else
        slope -= o * 0.10 * wave * fine;
    if ( l < bell )
        slope = -o * 1.45 * pow( l / bell, 2.0 ) - 0.5 * rock;
    slope += o * 0.9
             * ( smoothstep( 0.022, 0.0, abs( groove + 0.012 ) ) - smoothstep( 0.022, 0.0, abs( groove - 0.012 ) ) );
    slope -= o * 1.15 * matRound( 1.0 - l, 0.035 );
    slope.x *= side; // back into the picture
    vec2 run = vec2( -o.y, o.x * side );
    vec3 n = matNormal( slope ), lit;
    if ( l < bell )
    {
        vec3 knob = arm > 1.5 ? hot : mix( tone, pale, 0.25 );
        lit = arm > 1.5 ? matGloss( knob, n, 0.06 ) : matMetal( knob, n, 0.16 ) * 1.25 + 0.12 * knob;
        lit *= 0.55 + 0.45 * smoothstep( 1.0, 0.80, l / bell );
    }
    else
    {
        vec3 satin = matSatin( tone, fluted ? vec2( o.x * side, o.y ) : run, n, lamp + 0.5 * sin( 0.7 * num ) ),
             polish = matMetal( tone, n, 0.30 );
        lit = 1.35 * satin + 0.42 * polish;
        lit *= fluted ? 1.0 : mix( 1.0, 0.90 + 0.10 * wave, fine );
        if ( fluted )
            lit *= mix( 1.0, 0.80 + 0.20 * flute, wide_ray * step( l, step0 - 0.03 ) );
        lit *= 0.62 + 0.38 * smoothstep( 0.0, 0.05, abs( groove ) );
        lit *= 0.50 + 0.50 * smoothstep( 0.0, 0.07, from_bell );
        // the edge is polished
        lit = mix( lit, matMetal( mix( tone, pale, 0.45 ), n, 0.14 ) * 1.2,
                   smoothstep( 0.030 + pw, 0.030 - pw, 1.0 - l ) );
    }
    lit = mix( 0.50 * tone, lit, show );
    lit *= dark * mix( 1.0, smoothstep( 0.0, 2.0 * pw, 1.0 - l ), show );
    // the eye glows
    lit = mix( lit, hot * 0.9, 0.85 * smoothstep( 0.055, 0.004, r ) );
    matFinish( richer( 1.42 * lit ) );
}
