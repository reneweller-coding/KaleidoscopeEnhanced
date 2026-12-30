#version 330 core
/*****************************************************************************\
 *                              IrisWells.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  A heap of lacquered irises in golden rings: the curved blades of one stand shut round a stone, then they fly
 *  open to the rim, and in the deep well a second iris lies, wound the other way, which opens after it; both shut
 *  again, and the stone turns out to be the next iris, comes up out of the well, spreads over the blades that let
 *  it through, and opens in its turn.
 *
 *  Why it works: a blade's edge is a piece of a circle that turns about a pin on the rim, as in a camera.  Where
 *  such an
 *  edge lies at a distance from the middle has one solution, so the blade that is uppermost at a place is found
 *  without a
 *  search, and every edge has its true distance, its rounding and the shadow it throws on the blade below.  An iris
 *  has
 *  three ages: a stone in the middle of an older one, a growing iris, an open ring that the next one covers; the
 *  old one
 *  is taken away when the young one has just its size, so the coming up never ends and nothing jumps.  Every place
 *  has its own
 *  clock, so somewhere an iris is always opening; between the studded ones lie quiet ones of plain lacquer, where
 *  the eye rests.
 *
 *  The music: the beats' energy lets them grow and open (integrated); the swell opens the wells a little wider; the
 *  slow
 *  bass arches the blades.
 *
 *  Knobs: sizeP how large; bladeP how many blades; mixP how unequal in size; schemeP the palette.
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
uniform float bladeP;  ///< Blade knob, 0..1.
uniform float mixP;    ///< Mix knob.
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

uniform vec3 startSeed;                      ///< Three random numbers of this appearance.
const vec3   Gold = vec3( 1.0, 0.67, 0.34 ); ///< The gold.
const float  Arc = 0.95;                     ///< The radius of a blade's edge; the ring of blades has 1.
const float  Inner = 0.845;                  ///< Where the ring of blades ends and the setting begins.
vec2         gLamp;                          ///< Toward the lamp, in the plane's directions.
mat2         gBack;                          ///< From the plane's directions to the picture's.

/**  Gold in the light: the room in it and a little of the lamp's own shine, so that it is never brown.
 *
 * @param n      The normal. (in)
 * @param rough  How rough. (in)
 *
 * @return
 *   The colour.
 **/
vec3 ore( vec3 n, float rough )
{
    return matMetal( Gold, n, rough ) * 0.95
           + Gold * ( 0.07 + 0.26 * max( dot( n, vec3( -0.4243, 0.5657, 0.7071 ) ), 0.0 ) );
}

/**  A bead under one clear lamp; no room mirrored in it, or it looks blotched.
 *
 * @param c  Its colour. (in)
 * @param n  The normal. (in)
 *
 * @return
 *   The lit colour.
 **/
vec3 beadOf( vec3 c, vec3 n )
{
    const vec3 L = vec3( -0.424, 0.565, 0.707 );
    float      spot = dot( vec3( 2.0 * n.z * n.xy, 2.0 * n.z * n.z - 1.0 ), L );
    return c * ( 0.34 + 0.88 * max( dot( n, L ), 0.0 ) )
           + vec3( 1.0, 0.97, 0.92 )
                 * ( 0.60 * smoothstep( 0.940, 0.988, spot ) + 0.14 * smoothstep( 0.3, 1.0, spot ) );
}

/**  A light colour that stays a colour in the light: a little deeper than the palette's.
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The colour, deeper where it was pale.
 **/
vec3 deeper( vec3 c )
{
    float l = luma( c ), k = smoothstep( 0.45, 0.90, l );
    return max( mix( vec3( l ), c, 1.0 + 0.9 * k ), 0.0 ) * mix( 1.0, 0.76, k );
}

/**  A strong colour of middle lightness: pale ones are deepened, dark ones left.
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The colour.
 **/
vec3 rich( vec3 c )
{
    c.g *= 1.0 - 0.21 * smoothstep( 0.25, 0.60, min( c.r, c.g ) - c.b ); // yellow made darker is olive: it goes toward
                                                                         // amber instead
    float l = luma( c );
    return max( mix( vec3( l ), c, 1.0 + 0.7 * smoothstep( 0.35, 0.75, l ) ), 0.0 ) * min( 1.0, 0.52 / max( l, 0.01 ) );
}

/**  The normal of a round stone.
 *
 * @param at  The place across it, -1..1 in both ways, in the plane's directions. (in)
 *
 * @return
 *   The normal, in the picture's directions.
 **/
vec3 domeOf( vec2 at )
{
    return normalize( vec3( 1.02 * ( gBack * at ), sqrt( max( 1.05 - dot( at, at ), 0.05 ) ) ) );
}

/**  How large an iris is.
 *
 * @param a  Its age, 0..3: a stone until 1, growing until 2, then its full size. (in)
 *
 * @return
 *   The radius.
 **/
float sizeAt( float a )
{
    return 0.150 * smoothstep( 0.0, 0.75, a ) + 0.800 * smoothstep( 0.95, 1.50, a );
}

/**  How wide an iris stands open of itself: shut while it grows, then once wide open and shut again before the next
 * one comes.
 *
 * @param a     Its age, 0..3. (in)
 * @param late  How much later: the inner iris follows the outer one. (in)
 *
 * @return
 *   0 shut, 1 wide open.
 **/
float wideAt( float a, float late )
{
    return smoothstep( 1.40 + late, 1.64 + late, a ) * ( 1.0 - smoothstep( 1.84 - 0.5 * late, 2.05 - 0.5 * late, a ) );
}

/**  An iris's site in the heap.
 *
 * @param g     Its place in the lattice. (in)
 * @param t     The clock. (in)
 * @param ph    Its own clock: the whole number counts the irises that came up here. (out)
 * @param off   Where its clock began. (out)
 * @param rate  How fast its clock goes. (out)
 * @param many  Its size. (out)
 *
 * @return
 *   Its middle.
 **/
vec2 siteAt( vec2 g, float t, out float ph, out float off, out float rate, out float many )
{
    vec2 h = hash22( g + 151.0 );
    rate = 0.90 + 0.20 * h.x;
    off = 7.0 * h.y;
    ph = t * rate + off;
    many = mix( 1.02, 0.94, mixP ) + mix( 0.08, 0.30, mixP ) * fract( h.x * 17.0 );
    return g + 0.5 + 0.26 * ( hash22( g + 7.7 ) - 0.5 );
}

/**  The ring of blades, its outer radius 1.
 *
 * @param q      The place from its middle. (in)
 * @param w      The radius of its opening. (in)
 * @param n      Its blades, an even number. (in)
 * @param wind   Which way it is wound, 1 or -1. (in)
 * @param one    The colour of every other blade. (in)
 * @param two    The colour of the ones between. (in)
 * @param inlay  The colour of the studs or of the lines on the blades. (in)
 * @param work   0 studs, 1 plain lacquer, 2 reeds along the edge. (in)
 * @param pw     A pixel. (in)
 * @param hole   How far inside the opening the place lies; negative on the blades. (out)
 *
 * @return
 *   The lit colour; only right outside the opening.
 **/
vec3 blades( vec2 q, float w, float n, float wind, vec3 one, vec3 two, vec3 inlay, float work, float pw,
             out float hole )
{
    float r = max( length( q ), 1e-3 ), a = wind * atan( q.y, q.x ), c = Arc - w, part = 6.2831853 / n;
    float at_rim = acos( clamp( ( 1.0 + c * c - Arc * Arc ) / ( 2.0 * c ), -1.0, 1.0 ) );
    float kn = floor( ( a + 3.14159265 + at_rim ) / part + 0.5 ) * part - at_rim;
    hole = Arc - length( q - c * vec2( cos( kn ), wind * sin( kn ) ) );
    float phi = ( a - acos( clamp( ( r * r + c * c - Arc * Arc ) / ( 2.0 * r * c ), -1.0, 1.0 ) ) + at_rim ) / part,
          k = floor( phi );
    // this blade's edge circle and the next one's
    float a0 = k * part - at_rim, a1 = a0 + part;
    vec2  c0 = c * vec2( cos( a0 ), wind * sin( a0 ) ), c1 = c * vec2( cos( a1 ), wind * sin( a1 ) ), out0 = q - c0;
    float e0 = length( out0 ) - Arc, e1 = Arc - length( q - c1 ), odd = k - 2.0 * floor( 0.5 * k );
    out0 /= max( length( out0 ), 1e-3 );
    // the blade is vaulted: it rises from its own edge and falls again until it dives under the next
    float arch = 1.0 + 0.35 * clamp( audioBassSlow, 0.0, 1.0 );
    vec2  slope = 0.60 * arch * out0 * ( 1.0 - 2.4 * clamp( e0 / max( e0 + e1, 1e-3 ), 0.0, 1.0 ) );
    vec2  to = -c0 / max( length( c0 ), 1e-3 );
    float run = Arc * atan( wind * ( to.x * out0.y - to.y * out0.x ), dot( to, out0 ) );
    vec3  own = odd < 0.5 ? one : two, skin = matGrain( own, 0.5 + vec2( 0.10 * run, 0.55 * e0 ), 4.0, 0.10 ), col;
    if ( work < 0.5 )
    {
        // a row of studs along the edge, large outside, small toward the middle
        skin = mix( skin, mix( own, palOf( 0.0 ), 0.55 ), smoothstep( -pw, pw, e0 - 0.235 ) );
        float step1 = 0.118, at = ( fract( run / step1 ) - 0.5 ) * step1,
              big = 0.041 * smoothstep( 0.10, 0.55, r ) * smoothstep( 1.02, 0.90, r );
        vec2  g = vec2( at, e0 - 0.142 );
        float rs = length( g ), there = smoothstep( 2.0 * pw, 5.0 * pw, big ),
              stud = smoothstep( pw, -pw, rs - big ) * there;
        vec2  round1 = vec2( -out0.y, out0.x ) * wind * g.x + out0 * g.y;
        float ring = smoothstep( pw, -pw, abs( rs - big - 0.007 ) - 0.007 ) * there;
        vec3  nrm = matNormal(
            gBack * mix( slope, -1.5 * round1 / max( big, 1e-3 ) * min( rs / max( big, 1e-3 ), 1.0 ), stud ) );
        col = mix( matGloss( skin, nrm, 0.10 ), beadOf( inlay, nrm ), stud );
        col = mix( col, ore( nrm, 0.35 ) * 0.8, ring * ( 1.0 - stud ) );
    }
    else if ( work < 1.5 )
    {
        // plain lacquer with one fine line let in
        float line1 = smoothstep( 0.012 + pw, 0.012 - pw, abs( e0 - 0.165 ) ) * smoothstep( 0.012, 0.004, pw );
        col = matGloss( mix( skin, inlay, line1 ), matNormal( gBack * slope * 1.25 ), 0.22 );
    }
    else
    {
        // reeds that run along the edge, light and dark by turns
        float reed = ( e0 - 0.042 ) / 0.075, f = fract( reed ) - 0.5, on = smoothstep( 0.022, 0.008, pw );
        skin = mix( skin, mix( own, inlay, 0.55 ), on * ( mod( floor( reed ), 2.0 ) < 0.5 ? 0.0 : 1.0 ) );
        col = matGloss( skin, matNormal( gBack * ( slope - out0 * 1.9 * f * on ) ), 0.10 )
              * mix( 1.0, 0.45 + 0.55 * smoothstep( 0.5, 0.34, abs( f ) ), on );
    }
    // the blade's lip is a golden roll, a dark crease behind it
    float lip = clamp( e0 / 0.042, 0.0, 1.0 );
    col *= 0.45 + 0.55 * smoothstep( 0.038, 0.078, e0 );
    col = mix( col,
               ore( matNormal( gBack * out0 * 1.5 * ( 1.0 - 2.0 * lip ) ), 0.42 )
                   * mix( 0.50, 1.0, smoothstep( 0.05, 0.25, e0 + e1 ) ),
               smoothstep( pw, -pw, e0 - 0.042 ) );
    col *= mix( 0.30, 1.0, smoothstep( 0.0, 1.6 * pw, e0 ) );
    // the shadow of the next blade, long on the side away from the lamp
    float over1 = Arc - length( q + gLamp * 0.085 - c1 );
    col *= 0.22 + 0.78 * min( smoothstep( -0.03, 0.12, over1 ), smoothstep( 0.0, 0.040, e1 ) );
    return col;
}

/**  An iris in the light.
 *
 * @param q     The place from its middle. (in)
 * @param R     Its radius. (in)
 * @param a     Its age, 0..3. (in)
 * @param many  Its site's size. (in)
 * @param who   Its number. (in)
 * @param px    A pixel. (in)
 *
 * @return
 *   The colour.
 **/
vec3 irisOf( vec2 q, float R, float a, float many, float who, float px )
{
    float r = length( q ), x = r / R, pw = px / R;
    vec2  er = q / max( r, 1e-4 ), side = vec2( -er.y, er.x );
    float class0 = floor( 4.0 * fract( who * 7.13 ) ), kind = floor( 4.0 * fract( who * 31.7 ) ),
          work = floor( 3.0 * fract( who * 17.3 + 0.2 ) );
    // strong colours in pairs, the light one only for pearls: it is precious when there is little of it
    vec3 light = deeper( palOf( 4.0 ) ), A = palOf( 1.0 ), B = rich( palOf( 2.0 ) ), hot = rich( palOf( 3.0 ) ),
         low1 = mix( A, palOf( 0.0 ), 0.55 );
    A *= clamp( 0.17 / max( luma( A ), 0.01 ), 1.0, 1.8 );
    vec3 one = class0 < 0.5 ? A : class0 < 1.5 ? B
                              : class0 < 2.5   ? A
                                               : mix( hot, B, 0.25 ) * 0.85,
         two = class0 < 0.5 ? B : class0 < 1.5 ? low1
                              : class0 < 2.5   ? low1
                                               : A;
    vec3 third = class0 < 0.5 ? hot : class0 < 1.5 ? hot
                                  : class0 < 2.5   ? B
                                                   : light,
         gem_col = class0 < 0.5 ? hot : class0 < 1.5 ? A
                                    : class0 < 2.5   ? hot
                                                     : B,
         col = vec3( 0.0 ), gem;
    // a stone in a golden setting
    {
        // clear and polished: dark at the edge, alight within on the side away from the lamp, one round light on it
        float in1 = 0.84 * max( 1.0 - smoothstep( 0.155, 0.40, R / many ), 0.02 ), rs = x / in1,
              g = ( x - in1 ) / ( 0.19 * in1 ), pin = pw / in1;
        vec2  in2 = q / ( R * in1 );
        vec3  heart = mix( gem_col * 0.55, gem_col * 1.25,
                           smoothstep( 0.9, -0.7, dot( in2, gLamp ) ) * smoothstep( 1.05, 0.55, rs ) );
        vec3  ng = domeOf( in2 );
        gem = beadOf( heart, ng ) + 0.15 * heart;
        gem = mix( gem, ore( matNormal( gBack * er * 1.6 * ( 1.0 - 2.0 * g ) ), 0.2 ), smoothstep( -pw, pw, x - in1 ) )
              * ( 0.45 + 0.55 * smoothstep( 0.0, 0.08 * in1, abs( x - in1 ) ) );
    }
    float as_iris = smoothstep( 0.155, 0.40, R / many ), left = 1.0 - as_iris;
    if ( as_iris < 0.001 )
        return gem;
    float n = ( work == 1.0 ? 6.0 : 8.0 ) + 2.0 * floor( 2.99 * bladeP ) + 2.0 * floor( 2.0 * fract( who * 3.7 ) ),
          wind = fract( who * 5.1 ) < 0.5 ? 1.0 : -1.0;
    // the opening goes before the next one that comes up; while that one still waits, the iris opens wide once and
    // shuts
    float next = many * sizeAt( a - 1.0 ), least = next / R + 0.030,
          w = mix( max( least, 0.0 ), 0.70 + 0.04 * clamp( audioSwell, 0.0, 1.0 ), wideAt( a, 0.0 ) );
    w = min( max( max( w, least ), left ) / Inner, 0.84 );
    if ( x < Inner )
    {
        float hole;
        vec2  qi = q / ( R * Inner );
        col = blades( qi, w, n, wind, one, two, work > 1.5 && class0 > 2.5 ? palOf( 0.0 ) : third, work, pw / Inner,
                      hole );
        col *= 0.44
               + 0.56 * smoothstep( -0.03, 0.10, 1.0 - length( qi + gLamp * 0.07 ) )
                     * smoothstep( 0.0, 0.05, Inner - x );
        if ( hole > -pw )
        {
            // the well: a step of turned gold, and deeper the second iris, wound the other way, opens after the first
            // onto a floor of turned rings that are lit from below
            const float Well = 0.80;                        // the inner iris's size in the ring of blades
            vec2        q2 = ( qi - gLamp * 0.020 ) / Well; // it lies deeper, so it is seen a little aside
            float       x2 = length( q2 ), hole2 = 1.0, pw2 = pw / ( Inner * Well ),
                        w2 = mix( least, 0.50, wideAt( a, 0.10 ) ) / ( Inner * Well );
            w2 = min( max( w2, least / ( Inner * Well ) ), 0.86 );
            float wave = x * 20.0, wf = fract( wave ) - 0.5, on = smoothstep( 0.30, 0.12, 20.0 * pw ),
                  lit = smoothstep( 0.42, 0.12, x );
            vec3  nw = matNormal( gBack * er * ( 0.30 + 1.6 * wf * on ) ),
                  floor1 = fract( floor( wave ) * 0.381966 + who ) < 0.75
                               ? matGloss( mix( low1, palOf( 0.0 ), 0.20 ), nw, 0.35 )
                               : ore( nw, 0.4 ) * 0.85;
            floor1 = ( floor1 * mix( 0.90, 0.40, smoothstep( 0.16, 0.48, x ) ) + mix( hot, B, 0.2 ) * 0.80 * lit * lit )
                     * mix( 0.75, 0.40 + 0.60 * smoothstep( 0.5, 0.35, abs( wf ) ), on );
            if ( x2 < 1.0 )
            {
                vec3 deep = blades( q2, w2, n - 2.0, -wind, class0 < 2.5 ? mix( hot, B, 0.3 ) * 0.8 : B, low1, light,
                                    1.0, pw2, hole2 )
                            * 0.80;
                floor1 *= smoothstep( -0.01, 0.12, hole2 );
                floor1 = mix( deep, floor1, smoothstep( -pw2, pw2, hole2 ) );
            }
            else
                floor1 = ore( matNormal( gBack * er * 1.1 ), 0.3 ) * 0.55;
            floor1 *= smoothstep( 0.0, 0.035, abs( x2 - 1.0 ) );
            floor1 *= ( 0.40 + 0.66 * smoothstep( -0.02, 0.20, w - length( qi + gLamp * 0.15 ) ) )
                      * smoothstep( -0.01, 0.10, hole );
            col = mix( col, floor1, smoothstep( -pw, pw, hole ) );
        }
    }
    else
    {
        // the setting: a roll, a channel with pearls, rope or gadroons, a roll
        float u = ( x - Inner ) / ( 1.0 - Inner ), fine = smoothstep( 45.0, 100.0, R / px );
        float mid = 0.5 * ( 1.0 + Inner ) - 0.004, wide = 0.050, ang = atan( q.y, q.x ) + 0.10 * wind * a;
        vec3  back = matGloss( mix( one, palOf( 0.0 ), 0.45 ), matNormal( gBack * er * ( u - 0.5 ) * 1.6 ), 0.3 ) * 0.7;
        if ( kind < 0.5 )
        {
            float N = 48.0, c = ang * N / 6.2831853, f = ( fract( c ) - 0.5 ) * 6.2831853 * mid / N;
            vec2  g = vec2( f, x - mid ) / 0.053;
            float rp = length( g );
            vec3  pearl = beadOf( mod( floor( c ), 4.0 ) < 0.5 ? light : gem_col,
                                  domeOf( ( side * g.x + er * g.y ) * min( 1.0, 0.98 / max( rp, 1e-3 ) ) ) );
            col = mix( back * ( 0.35 + 0.65 * smoothstep( 0.9, 1.35, length( side * g.x + er * g.y + 0.5 * gLamp ) ) ),
                       pearl, smoothstep( pw / 0.053, -pw / 0.053, rp - 1.0 ) );
        }
        else if ( kind < 1.5 )
        {
            float N = 60.0, v = ( x - mid ) / wide, c = ang * N / 6.2831853 + 0.9 * v, f = fract( c ) - 0.5;
            vec2  sl = -( side - 0.35 * er ) * f * 2.4 - er * 1.1 * clamp( v, -1.0, 1.0 );
            col = matGloss( mod( floor( c ), 2.0 ) < 0.5 ? two : third * 0.9, matNormal( gBack * sl ), 0.12 )
                  * ( 0.30 + 0.70 * smoothstep( 0.5, 0.33, abs( f ) ) ) * smoothstep( 1.35, 0.9, abs( v ) );
        }
        else if ( kind > 2.5 )
        {
            // a plain broad roll of lacquer: nothing on it, the eye rests here
            float v = ( x - mid ) / wide;
            col = matGloss( two, matNormal( gBack * er * 1.5 * clamp( v, -1.0, 1.0 ) ), 0.04 )
                  * smoothstep( 1.35, 0.9, abs( v ) );
        }
        else
        {
            float N = 36.0, v = ( x - mid ) / wide, c = ang * N / 6.2831853, f = fract( c ) - 0.5;
            vec2  sl = -side * f * 3.0 - er * 1.6 * clamp( v + 0.2, -1.0, 1.0 );
            float lobe = 1.0 - smoothstep( 0.85, 1.05, length( vec2( f * 1.9, max( v, 0.0 ) ) ) );
            col = mix( back * 0.5, beadOf( mod( floor( c ), 2.0 ) < 0.5 ? one : third, matNormal( gBack * sl ) ), lobe )
                  * ( 0.35 + 0.65 * smoothstep( 0.5, 0.36, abs( f ) ) );
        }
        col = mix( back, col, fine * smoothstep( 0.02, 0.25, as_iris ) );
        vec3 g1 = ore( matNormal( -gBack * er * 1.3 * clamp( ( x - Inner - 0.012 ) / 0.013, -1.0, 1.0 ) ), 0.42 );
        vec3 g2 = ore( matNormal( -gBack * er * 1.3 * clamp( ( x - 0.985 ) / 0.015, -1.0, 1.0 ) ), 0.42 );
        col = mix( col, g1, smoothstep( pw, -pw, abs( x - Inner - 0.012 ) - 0.013 ) );
        col = mix( col, g2, smoothstep( -pw, pw, x - 0.970 ) );
    }
    // the stone shrinks in its setting while the blades draw round it; the next one is already there when it is gone
    float seat = 0.84 * left * 1.19;
    col *= 0.45 + 0.55 * smoothstep( 0.0, 0.10, x - seat );
    return mix( col, gem, smoothstep( pw, -pw, x - seat ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float t = 0.074 * sceneTime + 0.088 * audioAdvance + 5.0 * startSeed.x,
          tilt = 0.30 + 0.010 * sceneTime + 6.28 * startSeed.y;
    float scale = mix( 1.75, 2.45, sizeP ), px = scale / resolution.y;
    mat2  turn = rot2( tilt );
    gBack = rot2( -tilt );
    gLamp = turn * vec2( -0.6, 0.8 );
    vec2  p = turn * screenP() * scale + vec2( 0.021, 0.017 ) * sceneTime + 20.0 * startSeed.yz, base = floor( p ),
          b_q = vec2( 0.0 );
    float ph, off, rate, many, b_born = -1e5, b_age = 0.0, b_r = 1.0, b_many = 1.0, b_who = 0.0;
    // the youngest lies on top; at one site it is also the smallest
    for ( int j = -2; j <= 2; ++j )
        for ( int i = -2; i <= 2; ++i )
        {
            vec2  g = base + vec2( i, j ), q = p - siteAt( g, t, ph, off, rate, many );
            float r = length( q ), num = floor( ph ), a = ph - num;
            if ( r > 1.30 )
                continue;
            float e = r < many * sizeAt( a ) ? 0.0 : r < many * sizeAt( a + 1.0 ) ? 1.0
                                                                                  : 2.0,
                  R = many * sizeAt( a + e ), born = ( num - e - off ) / rate;
            if ( r < R && born > b_born )
            {
                b_born = born;
                b_age = a + e;
                b_r = R;
                b_many = many;
                b_who = hash21( g + 5.3 * ( num - e ) );
                b_q = q;
            }
        }
    // what lies above throws its shadow
    float dark = 1.0;
    for ( int j = -2; j <= 2; ++j )
        for ( int i = -2; i <= 2; ++i )
        {
            vec2  q = p - siteAt( base + vec2( i, j ), t, ph, off, rate, many );
            float num = floor( ph ), a = ph - num, r0 = length( q );
            if ( r0 > 1.60 )
                continue;
            for ( int e = 0; e < 3; ++e )
            {
                float born = ( num - float( e ) - off ) / rate;
                if ( born <= b_born + 1e-3 )
                    continue;
                float R = many * sizeAt( a + float( e ) ), high = 0.35 + 0.65 * smoothstep( 0.1, 0.5, R ),
                      there = smoothstep( 0.02, 0.09, R );
                dark = min( dark,
                            mix( 1.0,
                                 0.36 + 0.64 * smoothstep( -0.05, 0.15 * high, length( q + gLamp * 0.115 * high ) - R ),
                                 there ) );
                dark *= mix(
                    1.0, smoothstep( -0.5 * px, 2.0 * px, r0 - R ) * ( 0.55 + 0.45 * smoothstep( 0.0, 0.05, r0 - R ) ),
                    there );
            }
        }
    vec3 col = b_born > -1e4
                   ? irisOf( b_q, b_r, b_age, b_many, b_who, px )
                   : matSatin( mix( palOf( 1.0 ), palOf( 0.0 ), 0.4 ), vec2( 1.0, 0.0 ), vec3( 0.0, 0.0, 1.0 ), 2.0 );
    col *= dark * smoothstep( 0.0, 1.8 * px, b_r - length( b_q ) );
    matFinish( 1.72 * min( col, 1.1 ) );
}
