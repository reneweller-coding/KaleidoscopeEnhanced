#version 330 core
/*****************************************************************************\
 *                              GlassMarquise.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Two blossoms of jewels share one plane: out of the heart of the one, wreath after wreath of petals is born, each
 *  petal a cut stone in pearls and gold; they grow until they fill the space between, and there they bow round the
 *  other heart, grow small again and are drunk by it.
 *
 *  Why it works: the two hearts are the two ends of one map that keeps every angle, so a petal stays a petal of the
 *  right form wherever it is, large in the middle and small at both ends, and nothing is ever cut.  A wreath keeps
 *  its
 *  number, its stones and its way of leaning from its birth to its end; the inner one always lies on the outer one.
 *  The
 *  stones are really cut: two tiers of facets round a table, and through it the star of the lower facets, which is
 *  seen
 *  shifted by the slope of the facet one looks through; so while the petals lean and turn, light jumps from facet
 *  to facet.
 *
 *  The music: the beat's energy drives the petals from heart to heart (integrated); the slow bass makes them
 *  broader; the
 *  swell lets the stones glow.
 *
 *  Knobs: leavesP how many petals to a wreath, leanP how far they lean over, seatP where the hearts lie, schemeP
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

uniform float leavesP; ///< Leaves knob, 0..1.
uniform float leanP;   ///< Lean knob, 0..1.
uniform float seatP;   ///< Seat knob, 0..1.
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

const float Tau = 6.2831853;                ///< A turn.
const float Step = 0.62;                    ///< From wreath to wreath, in logarithms of the radius.
const float Root = 0.30;                    ///< Where a petal begins, in its wreath's radius.
const vec3  Gold = vec3( 1.0, 0.76, 0.36 ); ///< The metal.

float gHigh1; ///< The lowest cut's height so far.
float gHigh2; ///< The second lowest one's.
vec2  gFall1; ///< How the lowest cut falls.
vec2  gFall2; ///< How the second lowest falls.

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
    return vec2( dot( a, b ), a.y * b.x - a.x * b.y ) / max( dot( b, b ), 1e-9 );
}

/**  A pointed lens that lies along x with one point at 0, the figure two equal circles cut out of each other.
 *
 * @param q     The place. (in)
 * @param len   Its length. (in)
 * @param wid   Half its width. (in)
 * @param away  The way out of it across the nearest edge. (out)
 * @param ring  The upper circle's radius, how deep its middle lies, and the place's angle on it. (out)
 *
 * @return
 *   How far inside its edge the place lies, negative outside.
 **/
float lensOf( vec2 q, float len, float wid, out vec2 away, out vec3 ring )
{
    float h = 0.5 * len, big = ( h * h + wid * wid ) / ( 2.0 * wid ), c = big - wid, up = q.y < 0.0 ? -1.0 : 1.0;
    vec2  u = vec2( q.x - h, abs( q.y ) ), e = u + vec2( 0.0, c );
    ring = vec3( big, c, atan( e.x, e.y ) );
    if ( e.y * h < c * abs( u.x ) )
    {
        vec2 k = vec2( abs( u.x ) - h, u.y );
        away = k / max( length( k ), 1e-4 ) * vec2( u.x < 0.0 ? -1.0 : 1.0, up );
        return -length( k );
    }
    away = e / max( length( e ), 1e-4 ) * vec2( 1.0, up );
    return big - length( e );
}

/**  One more cut through the stone: the lowest of all cuts is its surface.
 *
 * @param dir   Which way the cut falls. (in)
 * @param tall  How steeply. (in)
 * @param high  Its height at the place. (in)
 **/
void cutBy( vec2 dir, float tall, float high )
{
    if ( high < gHigh1 )
    {
        gHigh2 = gHigh1;
        gFall2 = gFall1;
        gHigh1 = high;
        gFall1 = dir * tall;
    }
    else if ( high < gHigh2 )
    {
        gHigh2 = high;
        gFall2 = dir * tall;
    }
}

/**  The light of one lower facet: they flash in turn while the stone turns to the lamp.
 *
 * @param one   The facet's number round the stone. (in)
 * @param many  Facets to a turn. (in)
 * @param beta  How far the petal is turned on the screen. (in)
 *
 * @return
 *   0 dark .. 1 light.
 **/
float flashOf( float one, float many, float beta )
{
    float k = mod( one + 8.0 * many, many );
    return 0.5 + 0.5 * sin( 3.0 * ( Tau * ( k + 0.5 ) / many + beta - 2.2 ) + 2.4 * k );
}

/**  A stone cut like a marquise, lit.
 *
 * @param u      The place from its middle, x along it. (in)
 * @param ring   Its lens (lensOf()). (in)
 * @param base   Its colour. (in)
 * @param light  The colour of its lights. (in)
 * @param beta   How far it is turned on the screen. (in)
 * @param px1    A pixel. (in)
 *
 * @return
 *   The colour.
 **/
vec3 stoneOf( vec2 u, vec3 ring, vec3 base, vec3 light, float beta, float px1 )
{
    float big = ring.x, c = ring.y, w = big - c, h = sqrt( max( big * big - c * c, 1e-6 ) ),
          wide = asin( clamp( h / big, 0.0, 1.0 ) );
    vec2  flip = vec2( u.x < 0.0 ? -1.0 : 1.0, u.y < 0.0 ? -1.0 : 1.0 ), U = abs( u );
    gHigh1 = 0.40 * w;
    gFall1 = vec2( 0.0 );
    gHigh2 = 1e3;
    gFall2 = vec2( 0.0 );
    for ( int i = 0; i < 3; ++i )
    {
        float a = wide * ( 0.17 + 0.33 * float( i ) ), b = wide * 0.34 * float( i );
        vec2  d1 = vec2( sin( a ), cos( a ) ), d2 = vec2( sin( b ), cos( b ) );
        cutBy( d1, 1.30, 1.30 * ( big - c * d1.y - dot( U, d1 ) ) );
        cutBy( d2, 0.60, 0.60 * ( big - c * d2.y - dot( U, d2 ) ) + 0.17 * w );
    }
    cutBy( vec2( 1.0, 0.0 ), 0.30, 0.30 * ( h - U.x ) + 0.10 * w );
    float gap = ( gHigh2 - gHigh1 ) / max( length( gFall2 - gFall1 ), 0.05 ),
          half1 = 0.5 - 0.5 * smoothstep( 0.0, 1.3 * px1, gap );
    vec2  fall = mix( gFall1, gFall2, half1 ) * flip;
    // the lower facets, seen through this one
    vec2  v = ( u + fall * 0.22 * w ) / vec2( h, w );
    float rv = length( v ), av = atan( v.y, v.x ) / Tau, fl = 0.0;
    for ( int k = 0; k < 2; ++k )
    {
        float many = k == 0 ? 14.0 : 9.0, x = av * many, one = floor( x ), f = x - one,
              next = f < 0.5 ? one - 1.0 : one + 1.0;
        float soft = 0.5 * smoothstep( 1.4 * px1 / w * many / Tau / max( rv, 0.05 ), 0.0, min( f, 1.0 - f ) ),
              lit = mix( flashOf( one, many, beta ), flashOf( next, many, beta ), soft );
        fl = k == 0 ? lit
                    : mix( fl, 1.0 - lit,
                           smoothstep( 0.50 + 1.3 * px1 / w, 0.50 - 1.3 * px1 / w,
                                       rv * cos( ( f - 0.5 ) * Tau / many ) ) );
    }
    vec2  sl = -vec2( cos( beta ) * fall.x - sin( beta ) * fall.y, sin( beta ) * fall.x + cos( beta ) * fall.y );
    vec3  n3 = matNormal( sl ), deep = base * base * 0.55 + 0.10 * base;
    vec3  glow = mix( mix( deep, base, smoothstep( 0.05, 0.55, fl ) ), mix( base * 1.30, light, 0.38 ),
                      smoothstep( 0.60, 1.0, fl ) );
    float dif = max( dot( n3, normalize( vec3( -0.45, 0.6, 0.75 ) ) ), 0.0 );
    vec3  col = glow * ( 0.42 + 0.95 * dif ) + matRoom( n3, 0.02 ) * ( 0.16 + 0.75 * pow( 1.0 - n3.z, 1.5 ) );
    return col + light * 0.16 * smoothstep( 2.2 * px1, 0.4 * px1, gap );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float t = 0.5 * clockNow() + 0.9 * audioAdvance, px = 1.0 / resolution.y;
    vec2  P = screenP();
    // the two hearts go round each other
    float go = Tau * seatP + 0.021 * clockNow();
    vec2  mid = 0.05 * vec2( sin( 0.033 * clockNow() ), cos( 0.027 * clockNow() ) ),
          arm = vec2( 0.49, 0.27 ) * vec2( cos( go ), sin( go ) );
    vec2  z1 = P - mid - arm, z2 = P - mid + arm, g = cdiv( vec2( 1.0, 0.0 ), z1 ) - cdiv( vec2( 1.0, 0.0 ), z2 );
    float r1 = max( length( z1 ), 1e-4 ), r2 = max( length( z2 ), 1e-4 ), rate = max( length( g ), 1e-4 ),
          dir_g = atan( g.y, g.x );
    float s = log( r1 / r2 ) / Step - 0.115 * t + 40.0, an = atan( z1.y, z1.x ) - atan( z2.y, z2.x ), k0 = floor( s );
    float many = leavesP < 0.34 ? 7.0 : leavesP < 0.67 ? 8.0
                                                       : 10.0,
          broad = 1.16 + 0.18 * clamp( audioBassSlow, 0.0, 1.0 );
    float glow = 0.95 + 0.25 * clamp( audioSwell, 0.0, 1.0 ), dark = 1.0, pass = 1.0;
    vec3  col = vec3( 0.0 ), T1 = palOf( 1.0 ), T2 = palOf( 2.0 ), T3 = palOf( 3.0 ), T4 = palOf( 4.0 ) * 0.95;
    // from the inner wreath, which lies on top, outward and down; in a wreath each petal lies over the next
    for ( int j = -1; j <= 2; ++j )
    {
        float id = k0 + float( j ), kind = mod( id, 4.0 ), way = mod( id, 2.0 ) < 0.5 ? 1.0 : -1.0,
              rr = exp( Step * ( s - id ) );
        if ( pass < 0.02 )
            break;
        if ( rr > 2.45 )
            continue;
        bool  slim = kind == 1.0 || kind == 3.0;
        float n = slim ? floor( 1.6 * many + 0.5 ) : many, pitch = 0.5 * Tau / n, a0 = an - way * 0.040 * t - 2.4 * id;
        float leaf = floor( a0 / ( 2.0 * pitch ) + 0.5 );
        a0 -= leaf * 2.0 * pitch;
        float len = kind == 0.0 ? 1.92 : kind == 1.0 ? 1.62
                                     : kind == 2.0   ? 1.80
                                                     : 1.50,
              wid = broad * pitch * ( Root + 0.5 * len );
        float lean = way * mix( 0.16, 0.50, leanP ) * sin( 0.17 * t + 1.1 * id ), px1 = px * rr * rate;
        for ( int m = 1; m >= -1; --m )
        {
            if ( pass < 0.02 )
                break;
            float a = a0 - float( m ) * 2.0 * pitch, cl = cos( lean ), sl = sin( lean );
            vec2  q = rr * vec2( cos( a ), sin( a ) ) - vec2( Root, 0.0 ), away, off;
            vec3  ring, own;
            q = vec2( cl * q.x + sl * q.y, cl * q.y - sl * q.x );
            float d = lensOf( q, len, wid, away, ring );
            if ( d < -1.5 * px1 )
            {
                dark *= mix( 0.40, 1.0, smoothstep( 0.0, 0.20, -d ) );
                continue;
            }
            float       beta = lean - a - dir_g, cb = cos( beta ), sb = sin( beta );
            mat2        out1 = mat2( cb, sb, -sb, cb ); // from the petal's own frame to the screen's
            vec3        c;
            const float Hem = 0.040; // the golden edge's width
            float       x = q.x / len, y = q.y / wid;
            if ( kind == 0.0 || kind == 2.0 )
            {
                // glazed ground, a cut stone near the point, a string of pearls round it
                float gl = 0.66 * len, gw = 0.52 * wid, e = lensOf( q - vec2( 0.27 * len, 0.0 ), gl, gw, off, own );
                vec3  body = kind == 0.0 ? T1 : T2, gem = kind == 0.0 ? T2 : T1;
                vec3  ground = matGrain( body, 0.5 + 0.2 * q + 0.13 * leaf, 3.8, 0.15 );
                c = matGloss(
                    ground,
                    matNormal( out1
                               * ( -away * matRound( d - Hem, 0.10 ) * 0.8 + vec2( -0.55 * ( x - 0.5 ), -0.5 * y ) ) ),
                    0.08 );
                const float Far = 0.062, RB = 0.050; // how far the pearls lie from the stone, how thick they are
                float reach = own.x + Far, most = acos( clamp( own.y / reach, 0.0, 1.0 ) ), beads = floor( gl / 0.098 );
                float       at = clamp( floor( ( own.z / most * 0.5 + 0.5 ) * beads ), 0.0, beads - 1.0 ),
                            pa = ( ( at + 0.5 ) / beads * 2.0 - 1.0 ) * most;
                vec2        bc = reach * vec2( sin( pa ), cos( pa ) ) - vec2( 0.0, own.y ),
                            bv = vec2( q.x - 0.27 * len - 0.5 * gl, abs( q.y ) ) - bc;
                float       rb = min( RB, 0.92 * reach * most / beads ), dist = length( bv ),
                            show_b = smoothstep( 1.5 * px1, 3.5 * px1, rb );
                c *= mix( 0.40, 1.0, smoothstep( -0.02, 0.09, -e - 0.10 ) );
                vec2 bs = vec2( bv.x, bv.y * ( q.y < 0.0 ? -1.0 : 1.0 ) );
                vec3 bead = matGloss(
                    kind == 0.0 ? T4 : T3,
                    matNormal( out1 * bs * -1.0 / sqrt( max( rb * rb - dist * dist, 0.12 * rb * rb ) ) ), 0.06 );
                c = mix( c, bead * ( 0.45 + 0.55 * smoothstep( 1.0, 0.6, dist / rb ) ),
                         smoothstep( px1, -px1, dist - rb ) * show_b );
                // the stone in its thin golden setting
                float set1 = abs( e + 0.004 ) - 0.014;
                if ( e > -2.0 * px1 )
                    c = mix( c, stoneOf( vec2( q.x - 0.27 * len - 0.5 * gl, q.y ), own, gem, T4, beta, px1 ) * glow,
                             smoothstep( -px1, px1, e ) );
                c = mix( c, matMetal( Gold, matNormal( out1 * off * ( 0.004 + e ) * 80.0 ), 0.3 ),
                         smoothstep( px1, -px1, set1 ) );
            }
            else if ( kind == 1.0 )
            {
                // light enamel over rays that run to the point, and a drop of the accent
                float edge = max( sqrt( max( ring.x * ring.x - ( q.x - 0.5 * len ) * ( q.x - 0.5 * len ), 0.0 ) )
                                      - ring.y,
                                  0.02 ),
                      yy = q.y / edge;
                float rays = 9.0, fine = smoothstep( 0.35, 0.15, px1 * rays / ( 2.0 * edge ) ),
                      f = fract( yy * rays * 0.5 ) - 0.5;
                vec2  slope = -away * matRound( d - Hem, 0.10 ) * 0.8
                              + vec2( -0.5 * ( x - 0.5 ), -0.4 * y - 2.0 * f * fine * 0.55 );
                vec3  n3 = matNormal( out1 * slope ),
                      clay = mix( T4 * 0.92, mix( T4, T2, 0.80 ) * 0.85, smoothstep( 0.80, 0.30, x ) );
                c = 0.65 * matGloss( clay, n3, 0.12 ) + 0.55 * matSatin( clay, out1 * vec2( 1.0, 0.0 ), n3, 2.2 );
                vec2  dv = q - vec2( 0.66 * len, 0.0 );
                float rd = 0.30 * wid, dd = length( dv * vec2( 0.66, 1.0 ) ) - rd, set1 = abs( dd ) - 0.020;
                c *= mix( 0.40, 1.0, smoothstep( 0.0, 0.08, dd ) );
                vec3 drop = matGloss(
                                T3, matNormal( out1 * dv * vec2( 0.6, 1.0 ) * -1.3 * dot( dv, dv ) / ( rd * rd * rd ) ),
                                0.05 )
                            * ( 0.45 + 0.55 * smoothstep( 0.0, -0.4 * rd, dd ) );
                c = mix( c, drop, smoothstep( px1, -px1, dd ) );
                c = mix(
                    c,
                    matMetal( Gold, matNormal( out1 * normalize( dv * vec2( 0.5, 1.0 ) + 1e-4 ) * dd * -60.0 ), 0.3 ),
                    smoothstep( px1, -px1, set1 ) );
            }
            else
            {
                // a golden leaf, chased: a rib along the middle, slanting ones to the edge
                float ribs = 9.0, b = x * ribs - 1.7 * abs( y ), f = fract( b ) - 0.5,
                      fine = smoothstep( 0.30, 0.12, px1 * ribs / len );
                vec2  grow = normalize( vec2( 1.0, -1.1 * sign( q.y ) ) );
                vec2  slope = -grow * f * 2.2 * fine
                              + vec2( -0.4 * ( x - 0.6 ), -sign( q.y ) * ( 0.35 + 1.3 * exp( -abs( y ) * 14.0 ) ) )
                              - away * matRound( d, 0.07 ) * 0.8;
                vec3  n3 = matNormal( out1 * slope );
                c = matMetal( mix( Gold, T2, 0.18 ), n3, 0.30 )
                    * ( 0.45 + 0.55 * smoothstep( 0.5, 0.30, abs( f ) ) * fine + 0.45 * ( 1.0 - fine ) );
                c += Gold * 0.20 * max( dot( n3, vec3( -0.45, 0.6, 0.66 ) ), 0.0 );
                c *= mix( 1.0, 0.30 + 0.70 * smoothstep( 0.0, 2.2 * px1 * ribs / len, 0.5 - abs( f ) ),
                          fine ); // the
                                  // groove
                                  // hides
                                  // the
                                  // kink
                                  // between
                                  // two
                                  // ribs
            }
            if ( kind != 3.0 )
            {
                vec3 hem = matMetal( Gold,
                                     matNormal( out1 * away * ( 0.5 * Hem - d ) / Hem
                                                * mix( 0.8, 2.4, smoothstep( 3.0 * px1, 9.0 * px1, Hem ) ) ),
                                     0.25 );
                c = mix( hem, c * ( 0.45 + 0.55 * smoothstep( Hem, Hem + 0.045, d ) ),
                         smoothstep( Hem - px1, Hem + px1, d ) );
            }
            float cover = smoothstep( -px1, px1, d );
            col += pass * c * cover * dark;
            pass *= 1.0 - cover;
            dark *= 0.40; // what lies under the petal has its shadow to the very edge
        }
    }
    col += pass * palOf( 0.4 ) * 0.5 * dark;
    // the hearts: a round stone in a golden ring
    for ( int i = 0; i < 2; ++i )
    {
        vec2  z = i == 0 ? z1 : z2;
        float r = i == 0 ? r1 : r2, hub = 0.030;
        if ( r > hub + 0.05 )
            continue;
        vec2 o = z / r;
        vec3 ball = matGloss( i == 0 ? T3 : T4, matNormal( -o * 1.5 * pow( r / ( 0.8 * hub ), 2.0 ) ), 0.05 )
                    * ( 0.45 + 0.55 * smoothstep( 0.8 * hub, 0.5 * hub, r ) );
        vec3 loop = matMetal( Gold, matNormal( o * ( 0.9 * hub - r ) / ( 0.1 * hub ) * 1.2 ), 0.25 );
        col = mix( col * ( 0.35 + 0.65 * smoothstep( hub, hub + 0.035, r ) ), loop,
                   smoothstep( hub + px, hub - px, r ) );
        col = mix( col, ball, smoothstep( 0.8 * hub + px, 0.8 * hub - px, r ) );
    }
    matFinish( 1.20 * col );
}
