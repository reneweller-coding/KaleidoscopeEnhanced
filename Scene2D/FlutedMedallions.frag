#version 330 core
/*****************************************************************************\
 *                              FlutedMedallions.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Rosettes of glazed clay, plate upon plate, leaning towers of them, giant and small, seen from above: every plate
 *  is born as a button in the middle, lies folded under the next one while it grows, then bursts open: the flutes
 *  shoot out like petals, the gadroons unwind, the hollow ones push their lip outward; it becomes a wreath as broad
 *  as a hand and at last slides under the next rosette.
 *
 *  The quiet plates between show their work when they are near: a chrysanthemum cut into the hollow ones, a
 *  slanting border inlaid in the round ones.
 *
 *  Why it works: the plates of a rosette grow by the same factor from one to the next, so when each has become as
 *  large as the one
 *  before it, the picture is the same again.  Which plate lies on top is one number for the whole plane: its place
 *  in its own
 *  rosette less where that one's clock began.  That number never changes, however unevenly a rosette grows, so each
 *  may rest and
 *  push in its own time; the plates of two neighbours lie between each other like the leaves of two books, and
 *  nothing is ever cut
 *  off, taken away or put in.
 *
 *  The music: the beat's energy makes them grow and turns the plates (integrated); the slow bass deepens the
 *  flutes; the swell
 *  draws the scallops longer.
 *
 *  Knobs: sizeP how large, finesP how many flutes, slantP how far the gadroons slant, schemeP the palette.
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
uniform float finesP;  ///< Fines knob, 0..1.
uniform float slantP;  ///< Slant knob, 0..1.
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

const float  Tau = 6.2831853; ///< A turn.
uniform vec3 startSeed;       ///< Three random numbers of this appearance.
const float  Grow = 0.40;     ///< From plate to plate, in the logarithm of the size.

/**  One rosette.
 *
 * @param g     Its place in the lattice of triangles. (in)
 * @param t     The clock of the growing, in plates. (in)
 * @param s     Its size. (out)
 * @param late  Its own clock: it rests, then pushes a whole plate up. (out)
 * @param off   Where its clock began. (out)
 * @param sort  0 a giant, 1 a middle one, 2 a small one. (out)
 *
 * @return
 *   Its middle.
 **/
vec2 rosette( vec2 g, float t, out float s, out float late, out float off, out float sort )
{
    vec2 h = hash22( g + 41.0 );
    sort = mod( g.x - g.y + 300.0, 3.0 );
    s = ( sort < 0.5 ? 1.0 : sort < 1.5 ? 0.52
                                        : 0.36 )
        * ( 0.92 + 0.16 * h.x );
    off = 4.0 * h.y;
    late = t + off - 0.137 * sin( Tau * ( t + off ) );
    return vec2( g.x + 0.5 * g.y, 0.8660254 * g.y )
           + 0.07
                 * vec2( cos( 0.17 * sceneTime * ( 0.6 + h.x ) + Tau * h.y ),
                         sin( 0.15 * sceneTime * ( 0.6 + h.y ) + Tau * h.x ) );
}

/**  What a plate is made of.
 *
 * @param num   Its number. (in)
 * @param sort  The rosette's sort. (in)
 *
 * @return
 *   0 fat flutes, 1 plain and round, 2 slanting gadroons, 3 plain and hollow.
 **/
float kindOf( float num, float sort )
{
    return mod( num + sort + 4000.0, 4.0 );
}

/**  The place among a plate's flutes.
 *
 * @param num   Its number. (in)
 * @param kind  What it is made of. (in)
 * @param a     The direction. (in)
 * @param n     The flutes. (out)
 *
 * @return
 *   The place, in flutes.
 **/
float fluteAt( float num, float kind, float a, out float n )
{
    n = kind < 0.5 ? 12.0 + 4.0 * floor( finesP * 2.999 ) : 24.0 + 6.0 * floor( finesP * 2.999 );
    float way = mod( num, 2.0 ) < 0.5 ? 1.0 : -1.0;
    return n * ( a / Tau + way * ( 0.014 * sceneTime + 0.026 * audioAdvance ) ) + 0.5 * mod( num, 7.0 );
}

/**  How far a plate has come out from under the next one: it lies folded, then it bursts open.
 *
 * @param kind  What it is made of. (in)
 * @param part  Its size as a part of its rosette. (in)
 *
 * @return
 *   0 folded, 1 open.
 **/
float burstOf( float kind, float part )
{
    float at = kind < 0.5 ? 0.38 : kind < 1.5 ? 0.16
                               : kind < 2.5   ? 0.30
                                              : 0.46;
    return smoothstep( at, at * 1.40, part );
}

/**  A strong colour of middle lightness: pale ones are deepened, dark ones left.
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The colour.
 **/
vec3 strong( vec3 c )
{
    c.g *= 1.0 - 0.21 * smoothstep( 0.25, 0.60, min( c.r, c.g ) - c.b ); // yellow made darker is olive: it goes toward
                                                                         // amber instead
    float l = luma( c );
    return max( mix( vec3( l ), c, 1.0 + 0.8 * smoothstep( 0.35, 0.75, l ) ), 0.0 ) * min( 1.0, 0.48 / max( l, 0.01 ) );
}

/**  A plate's rim in one direction.
 *
 * @param num   Its number. (in)
 * @param kind  What it is made of. (in)
 * @param rho   How far it reaches. (in)
 * @param part  The same as a part of its rosette, 0..0.95: a young plate is still shut. (in)
 * @param a     The direction. (in)
 *
 * @return
 *   The rim's distance from the middle.
 **/
float rimAt( float num, float kind, float rho, float part, float a )
{
    float open1 = burstOf( kind, part );
    if ( kind > 0.5 && kind < 1.5 )
        return rho * mix( 0.74, 0.84, open1 );
    if ( kind > 2.5 )
        return rho * mix( 0.72, 0.96, open1 );
    float n, b = fluteAt( num, kind, a, n ),
             long1 = kind < 0.5 ? mix( 0.02, 0.190 + 0.050 * clamp( audioSwell, 0.0, 1.0 ), open1 )
                                : mix( 0.01, 0.055, open1 );
    return rho * mix( 0.73, 1.0, open1 ) * ( 1.0 - long1 + long1 * sqrt( abs( sin( 0.5 * Tau * b ) ) + 0.0004 ) );
}

/**  How a stack leans, seen from above: its top stands nearer to the eye than its foot, so it is pushed away from the
 * point right below the eye.
 *
 * @param c      Its top, from the point below the eye. (in)
 * @param scale  The picture's height. (in)
 *
 * @return
 *   How far a plate's middle stays behind the top, as a part of the plate's radius.
 **/
vec2 leanOf( vec2 c, float scale )
{
    vec2 e = 0.36 * c / ( 0.9 * scale );
    return e * min( 1.0, 0.38 / max( length( e ), 1e-4 ) );
}

/**  The smallest circle of a leaning stack that reaches a place: the root of |v + e r| = r.
 *
 * @param v  The place, from the top. (in)
 * @param e  The lean. (in)
 *
 * @return
 *   Its radius.
 **/
float reachOf( vec2 v, vec2 e )
{
    float b = dot( v, e ), f = 1.0 - dot( e, e );
    return max( ( b + sqrt( b * b + f * dot( v, v ) ) ) / f, 1e-4 );
}

/**  Satin glaze under one lamp: a broad soft sheen and one small clear light, no room mirrored in it, or it is
 * plastic.
 *
 * @param base   The colour. (in)
 * @param n      The normal. (in)
 * @param gloss  0 dull, 1 the lamp stands clear in it. (in)
 *
 * @return
 *   The lit colour.
 **/
vec3 glazeOf( vec3 base, vec3 n, float gloss )
{
    const vec3 L = vec3( -0.424, 0.565, 0.707 );
    float      s = dot( vec3( 2.0 * n.z * n.xy, 2.0 * n.z * n.z - 1.0 ), L ), dif = max( dot( n, L ), 0.0 );
    return base * ( 0.24 + 1.12 * dif + 0.26 * pow( 1.0 - clamp( n.z, 0.0, 1.0 ), 2.0 ) )
           + mix( vec3( 1.0, 0.97, 0.91 ), base, 0.25 )
                 * ( 0.42 * gloss * smoothstep( 0.950, 0.985, s )
                     + 0.20 * smoothstep( 0.35, 1.0, s ) * smoothstep( 0.35, 1.0, s ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float scale = mix( 1.20, 1.70, sizeP ), t = 0.130 * sceneTime + 0.220 * audioAdvance,
          tilt = 0.4 + 0.013 * sceneTime;
    vec2  mid = vec2( 0.040, -0.027 ) * sceneTime + 60.0 * startSeed.xy, p = rot2( tilt ) * screenP() * scale + mid;
    float px = scale / resolution.y, s, late, off, sort;
    vec2  g = floor( vec2( p.x - p.y * 0.57735027, p.y * 1.1547005 ) + 0.5 );
    // the plate on top: the highest place in the common order among all plates that cover the place
    float rank = -1e5, top = 1.0, num = 0.0, S = 1.0, kind = 1.0, so = 0.0, who = 0.0;
    vec2  q = vec2( 0.0 ), knob_v = vec2( 1.0 );
    for ( int i = 0; i < 25; ++i )
    {
        vec2  o = g + vec2( i % 5 - 2, i / 5 - 2 ), c = rosette( o, t, s, late, off, sort ),
              e = leanOf( c - mid, scale ), v = p - c;
        float least = reachOf( v, e );
        float k = floor( late - log( least / ( 0.95 * s ) ) / Grow );
        if ( k - off < rank )
            continue; // even its best plate lies lower
        float kd = kindOf( k, sort ), rho = 0.95 * s * exp( Grow * ( late - k ) );
        vec2  w = v + e * rho;
        if ( length( w ) > rimAt( k, kd, rho, rho / s, atan( w.y, w.x ) ) )
        {
            k = float( int( k ) - 1 );
            kd = kindOf( k, sort );
            rho *= exp( Grow );
            w = v + e * rho;
        }
        if ( k - off > rank )
        {
            rank = k - off;
            top = rho / s;
            num = k;
            S = s;
            kind = kd;
            q = w;
            so = sort;
            who = hash21( o + 9.0 );
            knob_v = v;
        }
    }
    // the plates that lie higher throw their shadows on it: from every rosette the largest of them
    vec2  lamp = rot2( tilt ) * vec2( -0.55, 0.80 );
    float dark = 1.0;
    for ( int i = 0; i < 25; ++i )
    {
        vec2  c = rosette( g + vec2( i % 5 - 2, i / 5 - 2 ), t, s, late, off, sort );
        float k = floor( rank + off + 0.002 ) + 1.0, rho = 0.95 * s * exp( Grow * ( late - k ) );
        vec2  v = p - c + leanOf( c - mid, scale ) * rho;
        float r = length( v );
        if ( r > rho * 1.35 )
            continue;
        float kd = kindOf( k, sort ), away = r - rimAt( k, kd, rho, rho / s, atan( v.y, v.x ) );
        vec2  w = v + lamp * 0.10 * rho;
        float over = length( w ) - rimAt( k, kd, rho, rho / s, atan( w.y, w.x ) );
        dark *= mix( 0.38, 1.0, smoothstep( -0.055, 0.075, over / rho ) )
                * mix( 0.60, 1.0, smoothstep( 0.0, 0.05, away / rho ) );
    }
    float r = max( length( q ), 1e-4 ), rho = top * S, a = atan( q.y, q.x ), n, b = fluteAt( num, kind, a, n ),
          d = rimAt( num, kind, rho, top, a ) - r;
    float x = clamp( d / ( rho * 0.33 ), 0.0, 1.0 ), deep = 0.80 + 0.45 * clamp( audioBassSlow, 0.0, 1.0 ); // 0 at the
                                                                                                            // rim, 1
                                                                                                            // under the
                                                                                                            // next
                                                                                                            // plate
    vec2 o = q / r, side = vec2( -o.y, o.x ), slope;
    mat2 back = rot2( -tilt );
    // glaze: thin and pale on the ridges, deep where it has run together
    vec3 main1 = strong( palOf( 1.0 ) ), second = strong( palOf( 2.0 ) ), white = palOf( 4.0 ), hot = palOf( 3.0 );
    vec3 c1 = hot - luma( hot ), c2 = main1 - luma( main1 );
    hot = strong( mix( hot, vec3( 1.0, 0.62, 0.16 ),
                       smoothstep( 0.30, 0.80, dot( c1, c2 ) / max( length( c1 ) * length( c2 ), 1e-4 ) ) ) ); // an
                                                                                                               // accent
                                                                                                               // too
                                                                                                               // like
                                                                                                               // the
                                                                                                               // main
                                                                                                               // colour
                                                                                                               // gives
                                                                                                               // way to
                                                                                                               // gold
    vec3 A = so < 0.5 ? main1 : so < 1.5 ? second
                            : who < 0.5  ? main1
                                         : hot,
         B = so < 0.5 ? second : main1;
    // colour goes with the plates' ages, a round of twelve: three strong colours by turns; ivory stays on the lips, a
    // whole plate of it looks like an eyeball
    vec3  ivory = mix( white, vec3( 1.0, 0.86, 0.62 ), 0.35 );
    float age = mod( num + 4000.0, 12.0 ), third = floor( age / 4.0 ), near1 = smoothstep( 0.13, 0.30, rho / scale ),
          high = 1.0, gloss = 0.7;
    vec3  body = kind < 0.5   ? ( third < 0.5 ? B : third < 1.5 ? A
                                                                : hot )
                 : kind < 1.5 ? ( third < 0.5 ? mix( hot, ivory, 0.22 ) * 0.85 : third < 1.5 ? A * 0.7
                                                                                             : B )
                 : kind < 2.5 ? ( third < 0.5 ? A : third < 1.5 ? hot
                                                                : B )
                              : ( third < 0.5 ? A * 0.60 : third < 1.5 ? B * 0.60
                                                                       : A * 0.75 );
    vec3  inlay = kind < 0.5   ? ( third < 0.5 ? A : third < 1.5 ? hot
                                                                 : A * 0.8 )
                  : kind < 1.5 ? ( third < 0.5 ? B : mix( hot, white, 0.30 ) )
                               : mix( body, hot, 0.60 );
    float burst = burstOf( kind, top );
    body *= clamp( 0.15 / max( luma( body ), 0.01 ), 1.0, 1.7 );
    if ( kind < 0.5 )
    {
        // fat flutes, round across and along
        float s1 = sin( 0.5 * Tau * b ), c1 = cos( 0.5 * Tau * b ) * sign( s1 );
        high = abs( s1 );
        slope = side * c1 * 1.05 * deep * mix( 0.5, 1.0, burst ) * mix( 1.0, 0.55, x )
                - o * ( matRound( d, 0.16 * rho ) * 0.95 - 0.35 * x );
        // come near, every flute carries a raised panel of its own outline, in a lighter glaze
        float u = 2.0 * fract( b ) - 1.0, wide = Tau * r / n * 0.5, e1 = ( 1.0 - abs( u ) ) * wide, e2 = d,
              e = ( e1 + e2 - sqrt( ( e1 - e2 ) * ( e1 - e2 ) + 0.06 * wide * wide ) ) - 0.46 * wide, fz = 1.2 * px,
              lip = 0.13 * wide;
        float in1 = smoothstep( -fz, fz, e ) * near1;
        slope += ( side * sign( u ) * smoothstep( 0.2, -0.2, ( e1 - e2 ) / wide )
                   + o * smoothstep( -0.2, 0.2, ( e1 - e2 ) / wide ) )
                 * -1.2 * near1 * smoothstep( lip, 0.0, abs( e - 0.5 * lip ) ) * step( 0.0, e );
        body = mix( body, mix( body, inlay, 0.90 ), in1 );
        // and in the panel a slender blade of gold, pointed at both ends
        float len1 = clamp( ( e2 - 0.42 * wide ) / ( 0.24 * rho ), 0.0, 1.0 ),
              blade = 0.13 * wide * 4.0 * len1 * ( 1.0 - len1 ) - abs( u ) * wide;
        body = mix( body, vec3( 1.0, 0.70, 0.30 ) * 0.80,
                    near1 * smoothstep( 0.0, 2.0 * fz, blade ) * smoothstep( 1.5, 4.0, 0.13 * wide / px ) );
        body *= mix( 1.0, 0.45, near1 * smoothstep( 0.075 * wide + fz, 0.0, abs( e ) ) );
    }
    else if ( kind < 1.5 )
    {
        // plain: one broad round shoulder; come near, a border of slanting reeds is let into it between two grooves
        slope = -o * ( 0.10 + 1.35 * pow( 1.0 - x, 2.5 ) );
        float y = d / rho, half1 = 0.052 * near1, e = half1 - abs( y - 0.150 ), fz = 1.5 * px / rho;
        if ( half1 > 0.006 )
        {
            float c = 2.0 * b + 16.0 * ( y - 0.150 ) * ( mod( num, 2.0 ) < 0.5 ? 1.0 : -1.0 ),
                  v = 2.0 * fract( c ) - 1.0, in1 = smoothstep( -fz, fz, e ) * smoothstep( 0.006, 0.026, half1 );
            slope += ( side * v * 0.95 + o * sign( y - 0.150 ) * -1.1 * smoothstep( 0.018, 0.0, e ) ) * near1 * in1;
            body = mix( body, inlay * mix( 0.45, 1.0, smoothstep( 1.0, 0.70, abs( v ) ) ), in1 );
            high = mix( 1.0, 0.42, smoothstep( 0.006, 0.030, half1 ) * near1 * smoothstep( 0.011, 0.002, abs( e ) ) );
        }
    }
    else if ( kind < 2.5 )
    {
        // gadroons that slant round the plate
        float c = b
                  + mix( 0.5, 1.6, slantP ) * mix( 3.4, 1.15, burst ) * ( 1.0 - exp( -4.5 * d / rho ) )
                        * ( mod( num, 2.0 ) < 0.5 ? 1.0 : -1.0 ),
              s1 = sin( 0.5 * Tau * c ), c1 = cos( 0.5 * Tau * c ) * sign( s1 );
        high = abs( s1 );
        slope = side * c1 * 0.95 * deep - o * ( matRound( d, 0.12 * rho ) - 0.5 * x );
    }
    else
    {
        // plain and hollow, with a round lip
        float lip = clamp( d / ( 0.075 * rho ), 0.0, 1.0 );
        if ( lip < 1.0 )
            gloss = smoothstep( 5.0, 15.0, 0.075 * rho / px ); // a thin lip shines evenly, or it would look dotted
        slope = lip < 1.0 ? -o * cos( 3.14159265 * lip ) * 1.3 : o * 0.75 * ( 1.0 - x );
        high = lip < 1.0 ? 1.0 : 0.55 + 0.45 * smoothstep( 1.0, 0.2, x );
        // come near, a chrysanthemum is cut into the hollow: shallow petals with round ends, that reach under the next
        // plate
        float v = 2.0 * fract( b ) - 1.0, y = d / rho, fz = 1.5 * px / rho,
              e = y - 0.115 - 0.085 * ( 1.0 - sqrt( max( 1.0 - v * v, 0.0 ) ) ),
              in1 = smoothstep( -fz, fz, e ) * step( 1.0, lip );
        slope += ( side * v * 0.62 + o * 0.95 * smoothstep( 0.030, 0.0, e ) ) * near1 * in1;
        body = mix( body,
                    mix( body, inlay, 0.55 * near1 * smoothstep( 0.34, 0.12, y ) )
                        * mix( 1.0, mix( 0.45, 1.0, smoothstep( 1.0, 0.80, abs( v ) ) ), near1 ),
                    in1 );
        high *= mix( 1.0, 0.55, near1 * smoothstep( 0.016, 0.0, abs( e ) ) * step( 1.0, lip ) );
        body = mix( body, white * 0.9, smoothstep( 1.0, 0.86, d / ( 0.075 * rho ) ) );
    }
    body = matGrain( body, 0.5 + 0.25 * q / S + who, 3.6, 0.14 );
    vec3 thin = mix( min( 1.50 * body, vec3( 1.0 ) ), ivory, 0.17 ),
         pool = mix( body * body * 0.9 + 0.22 * body, ( A.b - A.r > B.b - B.r ? A : B ) * 0.60,
                     0.75 * smoothstep( 0.42, 0.58, min( body.r, min( body.g, body.b ) ) ) ); // on a pale body the
                                                                                              // glaze that has run
                                                                                              // together has the cooler
                                                                                              // colour, as on porcelain

    vec3 clay = kind < 0.5 || ( kind > 1.5 && kind < 2.5 )
                    ? mix( pool, thin, smoothstep( 0.10, 1.0, high ) * smoothstep( 0.10, 1.0, high ) )
                    : body * high;
    vec3 col = glazeOf( clay, matNormal( back * slope ), gloss ) * 1.10;
    if ( kind < 0.5 || ( kind > 1.5 && kind < 2.5 ) )
        col *= mix( 0.40, 1.0, smoothstep( 0.0, 0.42, high ) );
    col *= dark * mix( 0.25, 1.0, smoothstep( 0.0, 3.0 * px, d ) );
    // the button: a small melon, where the youngest plates come out
    q = knob_v;
    r = max( length( q ), 1e-4 );
    o = q / r;
    float hub = 0.055 * S, y = r / hub;
    col *= mix( 0.40, 1.0, smoothstep( hub, hub * 1.9, length( q + lamp * 0.35 * hub ) ) );
    float lobe = 8.0 * ( atan( o.y, o.x ) / Tau + 0.02 * sceneTime ), ls = sin( 0.5 * Tau * lobe ),
          lc = cos( 0.5 * Tau * lobe ) * sign( ls ),
          lk = smoothstep( 0.12, 0.45, y ) * smoothstep( 5.0, 12.0, hub / px );
    vec3  knob = ( so < 1.5 ? hot : white * 0.9 ) * mix( 1.0, mix( 0.45, 1.0, sqrt( abs( ls ) ) ), lk );
    knob = glazeOf( knob, matNormal( back * ( o * -1.7 * y * y + vec2( -o.y, o.x ) * lc * 0.75 * lk ) ), 1.0 )
           * mix( 0.35, 1.0, smoothstep( 1.0, 0.80, y ) );
    col = mix( col, knob, smoothstep( px, -px, r - hub ) );
    // the middle tones lie low, so that the show's exposure leaves the lights their full strength
    col *= mix( 0.72, 1.0, smoothstep( 0.70, 1.40, luma( col ) ) );
    matFinish( col );
}
