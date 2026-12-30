#version 330 core
/*****************************************************************************\
 *                              CarouselOfBowls.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  In every bowl a carousel of bowls rolls round a jewel, and in each of these another one, without an end; the
 *  ring sits off the middle, so every bowl swells on one side and shrinks on the other while it goes round.
 *
 *  The way leads down into one of them, and into one of its, for ever.
 *
 *  Why it works: a ring of equal discs between two circles round one middle always closes; a map that takes the big
 *  circle to itself and circles to circles pushes the inner one aside, and the ring still closes, now with large
 *  and small
 *  discs that touch as before.  To step into a disc is a map of the same kind; it has a place that stands still, so
 *  a part of the
 *  step can be taken as well as the whole: that is the dive, and when a step is done the next bowl lies exactly
 *  where the
 *  last one lay.
 *
 *  The music: the beats' energy carries the dive and rolls the rings (integrated); the slow bass domes the jewels,
 *  the
 *  swell draws the rings farther off the middle.
 *
 *  Knobs: seatsP how many bowls to a ring, leanP how far the rings sit off the middle, jewelP the jewels' cut,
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

uniform float seatsP;  ///< Seats knob, 0..1.
uniform float leanP;   ///< Lean knob, 0..1.
uniform float jewelP;  ///< Jewel knob, 0..1.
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

uniform vec3 startSeed;    ///< Three random numbers of this appearance.
const float  Inner = 0.89; ///< A bowl's inside, as a part of its whole breadth; the rest is its rim.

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
    return vec2( dot( a, b ), a.y * b.x - a.x * b.y ) / max( dot( b, b ), 1e-14 );
}

/**  The conjugate number.
 *
 * @param a  The number. (in)
 *
 * @return
 *   Its mirror image.
 **/
vec2 conj2( vec2 a )
{
    return vec2( a.x, -a.y );
}

/**  A square root of a complex number.
 *
 * @param a  The number. (in)
 *
 * @return
 *   The root on the right.
 **/
vec2 csqrt2( vec2 a )
{
    float l = length( a ), x = sqrt( max( 0.5 * ( l + a.x ), 0.0 ) ), y = sqrt( max( 0.5 * ( l - a.x ), 0.0 ) );
    return vec2( x, a.y < 0.0 ? -y : y );
}

/**  A direction as a number of length one.
 *
 * @param a  The angle. (in)
 *
 * @return
 *   The number.
 **/
vec2 cis( float a )
{
    return vec2( cos( a ), sin( a ) );
}

/**  A complex number times a row of a map's matrix.
 *
 * @param a  The number. (in)
 * @param v  The row: two numbers. (in)
 *
 * @return
 *   The row.
 **/
vec4 crow( vec2 a, vec4 v )
{
    return vec4( cmul( a, v.xy ), cmul( a, v.zw ) );
}

/**  How large the circle on the screen is that a map takes to the unit circle.
 *
 * @param top     The matrix's upper row. (in)
 * @param bottom  Its lower row. (in)
 *
 * @return
 *   The radius, in heights of the picture.
 **/
float circleOf( vec4 top, vec4 bottom )
{
    return length( cmul( top.xy, bottom.zw ) - cmul( top.zw, bottom.xy ) )
           / max( abs( dot( top.xy, top.xy ) - dot( bottom.xy, bottom.xy ) ), 1e-9 );
}

/**  A bowl's ring: how many seats, how far it has rolled, and which way it is pushed aside.
 *
 * @param k     The bowl's number, counted from the first one passed. (in)
 * @param n     The seats. (out)
 * @param roll  The angle it has rolled. (out)
 * @param c     Where its middle has gone. (out)
 **/
void ringOf( float k, out float n, out float roll, out vec2 c )
{
    float h = hash11( mod( k, 64.0 ) + 5.0 + 13.0 * startSeed.x ), g = hash11( mod( k, 64.0 ) + 71.0 ),
          way = mod( k, 2.0 ) < 0.5 ? 1.0 : -1.0;
    n = floor( mix( 5.0, 6.0, seatsP ) + 2.5 * h );
    roll = way * ( 0.045 * sceneTime + 0.110 * audioAdvance ) + 6.2831853 * g;
    c = ( mix( 0.20, 0.34, leanP ) + 0.06 * clamp( audioSwell, 0.0, 1.0 ) )
        * cis( 6.2831853 * h + way * ( 0.030 + 0.015 * g ) * sceneTime );
}

/**  Clear glaze under one lamp: a crisp light with a form of its own, no room mirrored in it.
 *
 * @param base  The colour. (in)
 * @param n     The normal. (in)
 *
 * @return
 *   The lit colour.
 **/
vec3 glazeOf( vec3 base, vec3 n )
{
    const vec3 L = vec3( -0.424, 0.565, 0.707 );
    float      s = dot( vec3( 2.0 * n.z * n.xy, 2.0 * n.z * n.z - 1.0 ), L ), dif = max( dot( n, L ), 0.0 );
    return base * ( 0.30 + 1.08 * dif + 0.30 * pow( 1.0 - clamp( n.z, 0.0, 1.0 ), 2.0 ) )
           + vec3( 1.0, 0.97, 0.91 ) * ( 0.60 * smoothstep( 0.945, 0.975, s ) + 0.14 * smoothstep( 0.55, 1.0, s ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float way = 0.025 * sceneTime + 0.050 * audioAdvance + 5.0 * startSeed.y;
    float lap = floor( way ), part = way - lap, n, roll;
    vec2  c, p = screenP() * 0.97, dz = vec2( 0.97, 0.0 ), one = vec2( 1.0, 0.0 );
    vec4  mt = vec4( 0.97, 0.0, 0.0, 0.0 ), mb = vec4( 0.0, 0.0, 1.0, 0.0 ), row; // the whole map from the screen into
                                                                                  // the bowl, as a matrix
    // a part of the step into the next bowl
    ringOf( lap, n, roll, c );
    {
        float si = sin( 3.14159265 / n ), rho = ( 1.0 - si ) / ( 1.0 + si ), s = 0.5 * ( 1.0 - rho ) * Inner,
              m = 0.5 * ( 1.0 + rho );
        vec2  u = m * cis( roll ), al = vec2( s, 0.0 ), be = u + c, ga = s * conj2( c ),
              de = one + cmul( conj2( c ), u );
        vec2  h = de - al, root = csqrt2( cmul( h, h ) + 4.0 * cmul( ga, be ) );
        if ( dot( root, h ) < 0.0 )
            root = -root;
        vec2 q = -0.5 * ( h + root ), z1 = -cdiv( be, q ), z2 = cdiv( q, ga );
        vec2 k = cdiv( cmul( al, de ) - cmul( be, ga ), cmul( cmul( ga, z1 ) + de, cmul( ga, z1 ) + de ) );
        vec2 lk = part * vec2( log( length( k ) ), atan( k.y, k.x ) ), kf = exp( lk.x ) * cis( lk.y );
        vec2 w = cdiv( p - z1, p - z2 ), dw = cdiv( z1 - z2, cmul( p - z2, p - z2 ) );
        w = cmul( w, kf );
        dw = cmul( dw, kf );
        dz = cmul( dz, cmul( dw, cdiv( z1 - z2, cmul( one - w, one - w ) ) ) );
        p = cdiv( z1 - cmul( w, z2 ), one - w );
        row = crow( kf, mt - crow( z1, mb ) );
        mb = mt - crow( z2, mb );
        mt = crow( z1, mb ) - crow( z2, row );
        mb = mb - row;
    }
    const vec2 Lamp = vec2( -0.6, 0.8 );
    const vec3 Gold = vec3( 1.0, 0.76, 0.36 );
    float      pix = 1.0 / resolution.y, light = 1.0, k = lap;
    vec3       col = vec3( 0.0 ), sum = vec3( 0.0 );
    float      thr = 1.0; // what is still to come from the bowls farther in
    float      arch = 0.9 + 0.5 * clamp( audioBassSlow, 0.0, 1.0 );
    for ( int i = 0; i < 7; ++i )
    {
        float scale = max( length( dz ), 1e-9 ), px = scale * pix; // a pixel, in this bowl's own measure
        float tone = mod( k, 4.0 );
        vec3  floor1 = tone < 0.5 ? palOf( 1.0 ) : tone < 1.5 ? palOf( 2.0 )
                                               : tone < 2.5   ? mix( palOf( 0.0 ), palOf( 1.0 ), 0.6 )
                                                              : mix( palOf( 2.0 ), palOf( 4.0 ), 0.35 );
        vec3  other = tone < 0.5 ? mix( palOf( 3.0 ), palOf( 4.0 ), 0.40 ) : tone < 1.5 ? palOf( 1.0 )
                                                                         : tone < 2.5   ? palOf( 2.0 )
                                                                                        : palOf( 1.0 );
        // dark palettes are lifted, or the small bowls would sink into the shade
        floor1 *= clamp( 0.20 / max( luma( floor1 ), 0.01 ), 1.0, 1.9 );
        other *= clamp( 0.20 / max( luma( other ), 0.01 ), 1.0, 1.9 );
        float rp = length( p );
        vec2  dir_s = cmul( p / max( rp, 1e-5 ), conj2( dz ) / scale );
        // the rim's shadow on everything inside
        float reach = 0.05 + 0.38 * max( dot( dir_s, Lamp ), 0.0 );
        light *= mix( mix( 0.36, 0.85, smoothstep( 0.004, 0.03, px ) ), 1.0,
                      smoothstep( 0.0, reach, 1.0 - rp + ( i == 0 ? 3.0 * part : 0.0 ) ) );
        // too small for a carousel: a calm stone with one ring of light
        float ring1 = smoothstep( 0.60 - px, 0.60 + px, rp ) * smoothstep( 0.76 + px, 0.76 - px, rp );
        vec3  mean = glazeOf( mix( floor1, other, 0.22 * ring1 ),
                              matNormal( -dir_s * ( 1.25 * rp * rp + 0.6 * ring1 * ( rp - 0.68 ) / 0.08 ) ) )
                     * ( 0.45 + 0.55 * smoothstep( 1.0, 0.80, rp ) );
        // a bowl too small for a carousel of its own is a calm stone
        // the stone opens from its middle outward, like an iris, while the bowl comes nearer
        float open1 = i == 0 ? 1.0 : smoothstep( 0.031, 0.062, circleOf( mt, mb ) ), gap1 = 1.12 * open1 - 0.06 - rp,
              pe = max( px, 0.004 );
        float here = i == 0 ? 1.0 : i == 6 ? 0.0
                                           : smoothstep( -1.2 * pe, 1.2 * pe, gap1 );
        mean *= mix( 1.0, 1.0 + 0.45 * smoothstep( 0.07, 0.0, abs( gap1 + 0.05 ) ), smoothstep( 0.0, 0.1, open1 ) );
        sum += thr * ( 1.0 - here ) * mean * light;
        thr *= here;
        light *= mix( 1.0, 0.35 + 0.65 * smoothstep( 0.0, 0.16, gap1 ), smoothstep( 1.0, 0.85, open1 ) );
        if ( thr < 0.004 )
        {
            col = vec3( 0.0 );
            break;
        }
        ringOf( k, n, roll, c );
        float si = sin( 3.14159265 / n ), rho = ( 1.0 - si ) / ( 1.0 + si ), s = 0.5 * ( 1.0 - rho ),
              m = 0.5 * ( 1.0 + rho );
        // back to the ring round one middle
        vec2 den = one - cmul( conj2( c ), p ), z = cdiv( p - c, den ),
             g = ( 1.0 - dot( c, c ) ) * cdiv( one, cmul( den, den ) );
        vec2 back = cis( -roll );
        z = cmul( z, back );
        dz = cmul( dz, cmul( g, back ) );
        scale = max( length( dz ), 1e-9 );
        px = scale * pix;
        float rz = length( z ), sec = 6.2831853 / n, seat = floor( atan( z.y, z.x ) / sec + 0.5 );
        vec2  zs = cmul( z, cis( -seat * sec ) ), q = ( zs - vec2( m, 0.0 ) ) / s;
        float rq = length( q );
        if ( rz < rho * 0.985 )
        {
            // the ball in the middle: a melon of glazed clay, its lobes wound like a turban's; the glaze is thin on
            // their backs
            float r = rz / rho, pj = px / rho, a = atan( z.y, z.x ) + 1.4 * roll,
                  cut = n
                        * ( mod( k, 2.0 ) < 0.5 ? 2.0
                            : jewelP < 0.5      ? 3.0
                                                : 4.0 ),
                  rw = max( 0.045, 1.4 * pj );
            vec2  d2 = cmul( z / max( rz, 1e-5 ), conj2( dz ) / scale ), t2 = vec2( -d2.y, d2.x );
            float y = r / ( 1.0 - 2.0 * rw ), wind = ( mod( k, 2.0 ) < 0.5 ? 1.0 : -1.0 ) * 0.8,
                  b = cut * a / 6.2831853 + wind * log( max( y, 0.02 ) + 0.10 );
            float s1 = sin( 3.14159265 * b ), c1 = cos( 3.14159265 * b ) * sign( s1 ), high = abs( s1 ),
                  deep_g = smoothstep( 0.10, 0.30, y );
            vec3  accent = tone < 0.5 ? palOf( 2.0 ) : palOf( 3.0 );
            // come near, it bears a second storey: reeds on the lobes, a stone in each, and a small turban wound the
            // other way round the stalk
            float near1 = smoothstep( 0.09, 0.22,
                                      circleOf( ( mt - crow( c, mb ) ) / rho, mb - crow( conj2( c ), mt ) ) );
            float s3 = sin( 3.0 * 3.14159265 * b ), c3 = cos( 3.0 * 3.14159265 * b ) * sign( s3 );
            vec2  sl = -d2 * 1.45 * arch * y * y * y
                       + ( t2 + 0.35 * wind * d2 ) * ( c1 * 0.95 + 0.34 * near1 * c3 ) * deep_g;
            vec3  gem = mix( other * other * 0.9 + 0.30 * other, mix( other, palOf( 4.0 ), 0.22 ), high * high );
            gem = glazeOf( gem, matNormal( sl ) ) * mix( 1.0, mix( 0.35, 1.0, smoothstep( 0.0, 0.45, high ) ), deep_g )
                  * mix( 1.0, 0.72 + 0.28 * smoothstep( 0.0, 0.8, abs( s3 ) ), near1 * deep_g ) * 1.05;
            float half1 = 3.14159265 * 0.72 / cut, wa = min( 0.55 * half1, 0.115 ) * near1 + 1e-4,
                  la = 0.155 * near1 + 1e-4;
            vec2  w = vec2( ( fract( b ) - 0.5 ) * 2.0 * half1 / wa, ( y - 0.72 ) / la );
            float lens = 1.0 - abs( w.x ) - w.y * w.y, pl = pj / wa;
            vec3  stone = glazeOf( accent, matNormal( ( t2 * w.x + d2 * w.y * 0.8 ) * -1.35 ) )
                          * mix( 0.55, 1.0, smoothstep( 0.0, 0.30, lens ) );
            gem *= mix( 1.0, 0.40, near1 * smoothstep( -0.45, 0.0, lens ) );
            gem = mix( gem, stone, smoothstep( -pl, pl, lens ) * near1 );
            // the small turban
            float yi = y / ( 0.44 * near1 + 1e-4 ),
                  bi = cut * a / 6.2831853 - wind * 1.3 * log( max( y, 0.02 ) + 0.10 ), si2 = sin( 3.14159265 * bi ),
                  ci = cos( 3.14159265 * bi ) * sign( si2 );
            vec3  crown = glazeOf( mix( floor1 * 0.55, floor1 * 1.15, abs( si2 ) ),
                                   matNormal( -d2 * 1.5 * yi * yi * yi + ( t2 - 0.4 * wind * d2 ) * ci * 0.85 ) )
                          * mix( 0.35, 1.0, smoothstep( 0.0, 0.45, abs( si2 ) ) )
                          * mix( 0.5, 1.0, smoothstep( 1.0, 0.86, yi ) );
            float pi1 = pj / ( 0.44 * near1 + 1e-4 );
            gem *= mix( 1.0, mix( 0.35, 1.0, smoothstep( 1.0, 1.32, yi ) ), near1 );
            gem = mix( gem, crown, smoothstep( 1.0 + pi1, 1.0 - pi1, yi ) );
            // its stalk: a polished boss
            float yb = y / 0.17;
            gem = mix( gem * mix( 0.4, 1.0, smoothstep( 1.0, 1.7, yb ) ),
                       glazeOf( accent, matNormal( -d2 * 1.6 * yb * yb ) )
                           * mix( 0.4, 1.0, smoothstep( 1.0, 0.75, yb ) ),
                       smoothstep( 1.0 + pj / 0.17, 1.0 - pj / 0.17, yb ) );
            vec3 gold = matMetal( Gold, matNormal( d2 * clamp( ( r - 1.0 + rw ) / rw, -1.0, 1.0 ) * 1.3 ), 0.22 );
            col = mix( gem * mix( 0.45, 1.0, smoothstep( 1.0, 0.90, y ) ), gold,
                       smoothstep( -pj, pj, r - 1.0 + 2.0 * rw ) );
            col *= 0.4 + 0.6 * smoothstep( 0.0, 0.05, 1.0 - r );
            col = mix( col, mean, smoothstep( 0.10, 0.25, pj ) ) * light;
            break;
        }
        if ( rq < 0.985 )
        {
            float pq = px / s;
            if ( rq > Inner )
            {
                // a bowl's rim, turned and polished
                float x = ( rq - Inner ) / ( 0.985 - Inner ) * 2.0 - 1.0;
                vec2  d2 = cmul( cmul( q / rq, cis( seat * sec ) ), conj2( dz ) / scale );
                float next1 = mod( k + 1.0, 4.0 );
                vec3  tint = next1 < 0.5 || next1 > 2.5 ? Gold : next1 < 1.5 ? palOf( 4.0 )
                                                                             : vec3( 0.95, 0.55, 0.38 );
                float thick = smoothstep( 0.045, 0.015, pq ); // a thin rim shines evenly, or it would look dotted
                col = matMetal( tint, matNormal( d2 * x * mix( 0.3, 1.5, thick ) ), mix( 0.9, 0.2, thick ) )
                      * ( 0.45 + 0.55 * smoothstep( 1.0, 0.75, abs( x ) ) );
                col = mix( col, 0.45 * tint, smoothstep( 0.05, 0.14, pq ) ) * light;
                break;
            }
            // down into it
            float extra = seat == 0.0 ? 0.0 : 6.2831853 * hash21( vec2( mod( seat + n, n ), mod( k, 16.0 ) ) );
            vec2  turn = cis( roll + extra );
            p = cmul( q, turn ) / Inner;
            row = crow( cmul( back, cis( -seat * sec ) ), mt - crow( c, mb ) );
            mb = mb - crow( conj2( c ), mt );
            mt = crow( turn, row - m * mb ) / ( s * Inner );
            row = vec4( 1.0 / max( length( mt ), length( mb ) ) );
            mt *= row;
            mb *= row;
            dz = cmul( dz, turn ) / ( s * Inner );
            k = float( int( k ) + 1 );
            continue;
        }
        // the floor between the bowls: satin, with a pearl in every gap
        float al = 0.5 * sec, an = abs( atan( zs.y, zs.x ) );
        float R1 = ( ( 1.0 + s ) * ( 1.0 + s ) - m * m ) / ( 2.0 * ( 1.0 + s - m * cos( al ) ) ),
              e1 = ( 1.0 - R1 ) * 0.9;
        float R2 = ( m * m - ( s - rho ) * ( s - rho ) ) / ( 2.0 * ( m * cos( al ) + s - rho ) ),
              e2 = ( R2 - rho ) * 0.9;
        float side = zs.y < 0.0 ? -1.0 : 1.0;
        vec2  c1 = R1 * vec2( cos( al ), side * sin( al ) ), c2 = R2 * vec2( cos( al ), side * sin( al ) );
        vec2  v1 = ( zs - c1 ) / e1, v2 = ( zs - c2 ) / e2;
        bool  outer = length( v1 ) < length( v2 );
        vec2  v = outer ? v1 : v2;
        float e = outer ? e1 : e2, rv = length( v );
        vec2  dv = cmul( cmul( v / max( rv, 1e-5 ), cis( seat * sec ) ), conj2( dz ) / scale );
        vec2  dz_s = cmul( z / max( rz, 1e-5 ), conj2( dz ) / scale );
        vec3  n0 = matNormal( dz_s * ( rz - 0.6 ) * 0.9 );
        vec3  ground = matSatin( matGrain( floor1, 0.5 + 0.3 * z, 4.0, 0.06 ), vec2( -dz_s.y, dz_s.x ), n0, 2.2 ) * 1.5
                       + 0.40 * glazeOf( floor1, n0 );
        float gapd = min( min( ( rq - 1.0 ) * s, rz - rho ), 1.0 - rz );
        ground *= 0.30 + 0.70 * smoothstep( 0.0, 0.09, gapd );
        vec3 bead = outer ? glazeOf( palOf( 3.0 ), matNormal( -dv * 1.6 * rv * rv ) )
                          : matMetal( Gold, matNormal( -dv * 1.6 * rv * rv ), 0.45 );
        bead *= 0.4 + 0.6 * smoothstep( 1.0, 0.75, rv );
        ground *= mix( 0.45, 1.0, smoothstep( 0.0, 0.5, rv - 1.0 ) );
        col = mix( ground, bead, smoothstep( px, -px, ( rv - 1.0 ) * e ) * smoothstep( 0.25, 0.10, px / e ) );
        col = mix( col, mean, smoothstep( 0.05, 0.12, px ) ) * light;
        break;
    }
    col = sum + thr * col;
    // the middle tones lie low, so that the show's exposure leaves the lights their full strength
    col *= mix( 0.86, 1.0, smoothstep( 0.70, 1.40, luma( col ) ) );
    matFinish( col );
}
