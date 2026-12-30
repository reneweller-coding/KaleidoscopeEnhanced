#version 330 core
/*****************************************************************************\
 *                              LoopedBraids.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Plaits of very different size run side by side: a mighty one of three strands as thick as an arm, a flat one of
 *  five, a middling one of three, strings of large pearls and golden cords between them.
 *
 *  One strand is a rope, one a garland of leaves, one a lacquered band with beads.  Waves of slack run along the
 *  plaits: they open into wide loops, stones come to light in the eyes, and they are pulled tight again.
 *
 *  Why it works: all strands of a plait swing along the same sine line, each a part of a period later, and rise and
 *  fall twice as
 *  fast as they swing.  Where two of them meet, the one is then always exactly as high as the other is low, so over
 *  and under
 *  come right by themselves, for three strands as for five.  The places of the crossings follow from the count
 *  alone, and so
 *  do the eyes between them, where the stones lie.  Every strand has a length of its own that is known, therefore
 *  beads,
 *  leaves and plies run along it evenly.  The whole is bent by a map that keeps angles.
 *
 *  The music: the beat's energy pulls the plaits along (integrated); the swell deepens the slack and spreads the
 *  leaves; the
 *  slow bass rounds the strands.
 *
 *  Knobs: sizeP how large, tightP how thick the strands are, looseP how much slack runs through, schemeP the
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
uniform float tightP;  ///< Tight knob, 0..1.
uniform float looseP;  ///< Loose knob, 0..1.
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
vec2         gSlope;                         ///< How it rises, in the picture's directions.
vec2         gAx;                            ///< The direction across a strand, in the picture.
vec2         gAy;                            ///< The direction along it.

/**  Lays a rounded piece over what is there: colour, relief and the shadow round it.
 *
 * @param d      The distance to its outline, positive inside. (in)
 * @param px     A pixel in the same measure. (in)
 * @param tone   Its colour. (in)
 * @param metal  1 gold, 0 enamel. (in)
 * @param sl     Its slope, across and along the band. (in)
 * @param reach  How far its shadow reaches. (in)
 **/
void lay( float d, float px, vec3 tone, float metal, vec2 sl, float reach )
{
    float on = smoothstep( -px, px, d );
    gShade *= mix( 0.30, 1.0, smoothstep( 0.0, reach, -d + 0.15 * reach ) );
    gTone = mix( gTone, tone, on );
    gMetal = mix( gMetal, metal, on );
    gSlope = mix( gSlope, gAx * sl.x + gAy * sl.y, on );
    gShade = mix( gShade, mix( 0.42, 1.0, smoothstep( 0.0, 0.22 * reach + 2.0 * px, d ) ), on );
}

/**  A round stone's slope.
 *
 * @param a  The place from its middle. (in)
 * @param R  Its radius. (in)
 *
 * @return
 *   The slope.
 **/
vec2 dome( vec2 a, float R )
{
    return a * -1.15 / sqrt( max( R * R - dot( a, a ), 0.12 * R * R ) );
}

/**  A garland of leaves: shingled, their tips along the way, each with a rib and veins.
 *
 * @param x     Across the garland, -1 .. 1. (in)
 * @param r     The way along it, in rows of leaves; after six rows the colours come again. (in)
 * @param P     From row to row, in halves of the garland's breadth. (in)
 * @param px    A pixel in the same measure. (in)
 * @param one   The leaves' colour. (in)
 * @param two   Every third row's. (in)
 * @param open  How far they spread. (in)
 **/
void leaves( float x, float r, float P, float px, vec3 one, vec3 two, float open )
{
    float k0 = floor( r );
    for ( int k = 1; k >= -2; --k )
    {
        float n = k0 + float( k ), odd = mod( n + 900.0, 2.0 );
        for ( int c = 0; c < 2; ++c )
        {
            // one leaf in the middle, then a pair beside it
            float side = c == 0 ? -1.0 : 1.0, cx = odd > 0.5 ? 0.46 * side : 0.0;
            if ( odd < 0.5 && c == 1 )
                continue;
            float lean = 0.42 * cx * open, L = 2.0 * P;
            vec2  a = vec2( x - cx * 0.92, ( r - n ) * P );
            a = vec2( a.x * cos( lean ) - a.y * sin( lean ), a.x * sin( lean ) + a.y * cos( lean ) );
            float v = a.y / L; // 0 at the foot, 1 at the tip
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

/**  Dresses a strand: a rope, a garland of leaves, a lacquered band with beads or a bundle of cords.
 *
 * @param what  Which of them. (in)
 * @param v     Across the strand, -1 .. 1. (in)
 * @param s     The way along it, in halves of its breadth. (in)
 * @param px    A pixel in the same measure. (in)
 * @param one   Its first colour. (in)
 * @param two   Its second colour. (in)
 * @param fat   How round it is. (in)
 **/
void dress( int what, float v, float s, float px, vec3 one, vec3 two, float fat )
{
    float e = 1.0 - abs( v ), sg = v < 0.0 ? -1.0 : 1.0, z = clamp( v, -0.97, 0.97 ),
          roll = -0.85 * fat * z / sqrt( 1.0 - 0.92 * z * z );
    vec3  four = palOf( 4.0 ) * 0.93, dark = palOf( 0.0 );
    if ( what == 0 )
    {
        // a rope: every third ply is light, a golden wire in each groove
        float r = s * 0.62 + 0.62 * v, k = floor( r ), f = 2.0 * ( r - k ) - 1.0, ply = mod( k + 9000.0, 3.0 ),
              fine = 2.0 * abs( fract( 4.0 * r ) - 0.5 ), seen = smoothstep( 0.10, 0.05, px );
        lay( e, px, ( ply < 0.5 ? four : ply < 1.5 ? one
                                                   : one * 0.84 )
                        * ( 1.0 - 0.25 * seen * smoothstep( 0.45, 1.0, fine ) ),
             0.0, vec2( roll, 0.0 ) + vec2( -0.42, -0.75 ) * f * ( 0.5 + 0.5 * f * f ), 0.10 );
        gShade *= 0.30 + 0.70 * smoothstep( 1.0, 0.70, abs( f ) );
        lay( 0.085 - 0.75 * ( 1.0 - abs( f ) ), px, Gold, 1.0, vec2( 0.75 * roll, 0.0 ), 0.06 );
        gShade *= smoothstep( -px, 0.14, e ) * 0.5 + 0.5;
    }
    else if ( what == 1 )
    {
        // a garland between two rolls
        float ch = 0.74;
        lay( e, px, mix( one, dark, 0.60 ), 0.0, vec2( -0.4 * v, 0.0 ), 0.10 );
        leaves( v / ch, s / ( 0.80 * ch ), 0.80, px / ch, four, two, 0.95 + 0.14 * clamp( audioSwell, 0.0, 1.0 ) );
        float in1 = abs( v ) - ch, r1 = 2.0 * in1 / ( 1.0 - ch ) - 1.0;
        gShade *= mix( 0.40, 1.0, smoothstep( 0.0, 0.16, -in1 ) );
        lay( min( in1, e ), px, one * 1.1, 0.0, vec2( -sg * 1.0 * r1 / sqrt( max( 1.0 - 0.8 * r1 * r1, 0.2 ) ), 0.0 ),
             0.06 );
        lay( 0.040 - abs( in1 ), px, Gold, 1.0, vec2( sg * 1.2 * clamp( in1 / 0.040, -1.0, 1.0 ), 0.0 ), 0.05 );
        gSlope += gAx * -0.35 * fat * v * smoothstep( -px, px, e );
    }
    else if ( what == 2 )
    {
        // a lacquered band, hemmed with gold, a string of beads let in
        float P = 0.86, c = s / P, k = floor( c ), b = ( c - k - 0.5 ) * P, B = 0.37;
        lay( e, px, one, 0.0, vec2( 0.9 * roll, 0.0 ), 0.10 );
        lay( 0.46 - abs( v ), px, mix( one, dark, 0.72 ), 0.0, vec2( 1.0 * v, 0.0 ), 0.08 );
        lay( B - length( vec2( v, b ) ), px, mod( k + 9000.0, 3.0 ) < 0.5 ? two : four, 0.0, dome( vec2( v, b ), B ),
             0.14 );
        lay( 0.050 - abs( abs( v ) - 0.50 ), px, Gold, 1.0,
             vec2( -sg * 1.2 * clamp( ( abs( v ) - 0.50 ) / 0.050, -1.0, 1.0 ), 0.0 ), 0.05 );
        lay( 0.050 - abs( e - 0.050 ), px, Gold, 1.0,
             vec2( -sg * 1.2 * clamp( ( 0.050 - e ) / 0.050, -1.0, 1.0 ), 0.0 ), 0.05 );
    }
    else
    {
        // three cords side by side, each twisted, the middle one the other way
        float u = 1.5 * v + 1.5, k = clamp( floor( u ), 0.0, 2.0 ), c = 2.0 * ( u - k ) - 1.0,
              w = k == 1.0 ? 1.0 : -1.0, r = 1.75 * s + 0.55 * w * c, f = 2.0 * ( r - floor( r ) ) - 1.0,
              cz = clamp( c, -0.96, 0.96 ), seen = smoothstep( 0.16, 0.08, px );
        lay( e, px, ( k == 1.0 ? two : one ) * ( 0.92 + 0.10 * f ), 0.0,
             vec2( -0.75 * fat * cz / sqrt( 1.0 - 0.9 * cz * cz ) - 0.45 * v, 0.0 )
                 + vec2( 0.25 * w, -0.62 ) * f * seen,
             0.10 );
        gShade *= ( 0.35 + 0.65 * smoothstep( 1.0, 0.70, abs( c ) ) )
                  * mix( 1.0, 0.50 + 0.50 * smoothstep( 1.0, 0.68, abs( f ) ), seen );
    }
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float scale = mix( 6.4, 8.2, sizeP ), t = 0.55 * sceneTime + 1.0 * audioAdvance, turn = -0.62 + 0.010 * sceneTime,
          swell = clamp( audioSwell, 0.0, 1.0 ), fat = 0.80 + 0.40 * clamp( audioBassSlow, 0.0, 1.0 );
    const float K = 0.23, Bend = 0.20;
    vec2        p = rot2( turn ) * screenP() * scale, s0 = vec2( K * p.x + 0.030 * t + 6.28 * startSeed.x, K * p.y );
    float       e1 = exp( s0.y ), ch = 0.5 * ( e1 + 1.0 / e1 ), sh = 0.5 * ( e1 - 1.0 / e1 );
    vec2        z = p + Bend / K * vec2( sin( s0.x ) * ch, cos( s0.x ) * sh ),
                f = vec2( 1.0 + Bend * cos( s0.x ) * ch, -Bend * sin( s0.x ) * sh );
    float       m = max( length( f ), 0.05 ), px = scale * m / resolution.y;
    f /= m;
    mat2 back = rot2( -turn ) * mat2( f.x, -f.y, f.y, f.x ); // from the plaits' directions to the picture's
    z += vec2( 0.16 * t + 14.0 * startSeed.y, 0.0 );
    // the lanes: a mighty plait, a flat one of five, a middling one, a string of pearls after each
    const float Gap = 1.06, W0 = 5.10, W1 = 3.50, W2 = 3.10, E1 = W0 + Gap, E2 = E1 + W1 + Gap, All = E2 + W2 + Gap;
    float       cell_no = floor( z.x / All ), x = z.x - cell_no * All;
    int         kind = x < E1 ? 0 : x < E2 ? 1
                                           : 2,
                n = kind == 1 ? 5 : 3;
    float       size = kind == 0 ? 1.0 : kind == 1 ? 0.88
                                                   : 0.60,
                broad = kind == 0 ? W0 : kind == 1 ? W1
                                                   : W2,
                left = kind == 0 ? 0.0 : kind == 1 ? E1
                                                   : E2;
    float lead = cell_no * 3.0 + float( kind ), h = hash11( lead + 0.3 ), lane = min( x - left, left + broad - x );
    gMetal = 0.0;
    gShade = 1.0;
    gAx = back * vec2( 1.0, 0.0 );
    gAy = back * vec2( 0.0, 1.0 );
    vec3 one = palOf( 1.0 ), two = palOf( 2.0 ), three = palOf( 3.0 ), four = palOf( 4.0 ) * 0.93;
    if ( lane < 0.0 )
    {
        // a string of large pearls between two golden cords
        float side = x < left + 0.5 * broad ? -1.0 : 1.0, c = side * ( -lane - 0.5 * Gap ), P = 0.76,
              cell = z.y / P - 0.42 * t, k = floor( cell ), b = ( cell - k - 0.5 ) * P, R = 0.36;
        gTone = mix( one, palOf( 0.0 ), 0.50 );
        gSlope = gAx * 0.7 * c;
        lay( R - length( vec2( c, b ) ), px, mod( k + 9000.0, 3.0 ) < 0.5 ? three : four, 0.0, dome( vec2( c, b ), R ),
             0.12 );
        float cw = 0.090, cx = abs( c ) - ( 0.5 * Gap - cw ), sg = c < 0.0 ? -1.0 : 1.0,
              tw = fract( z.y * 2.7 + 0.45 * cx / cw * sg ) - 0.5;
        lay( cw - abs( cx ), px, Gold, 1.0,
             vec2( -1.1 * sg * cx / sqrt( max( cw * cw - cx * cx, 0.12 * cw * cw ) ) + 0.5 * tw, -1.5 * tw ), 0.05 );
        if ( abs( cx ) < cw )
            gShade *= 0.35 + 0.65 * smoothstep( 0.5, 0.34, abs( tw ) );
    }
    else
    {
        // the plait's own measure
        float xx = x - left - 0.5 * broad, way = kind == 1 ? -1.0 : 1.0,
              y = z.y + way * ( 0.62 + 0.10 * h ) * t + 40.0 * h, dn = float( n );
        float w = ( kind == 1 ? 0.40 : 0.70 * size ) * mix( 0.90, 1.06, tightP ), A0 = kind == 1 ? 1.12 : 1.55 * size,
              k = ( kind == 1 ? 1.05 : 0.98 ) / A0;
        float slack = mix( 0.07, 0.13, looseP ) * ( 0.8 + 0.4 * swell ),
              A = A0 * ( 1.0 + slack * sin( 0.42 * y - 0.95 * t + 3.0 * h ) ), th = k * y;
        // the ground: a ribbed silk; pearls in the notches at the edges
        float rib = 2.0 * ( fract( 3.0 * xx / size ) - 0.5 );
        gTone = mix( kind == 1 ? two : one, palOf( 0.0 ), 0.42 );
        gSlope = gAx * -0.6 * rib;
        gShade = 0.45 + 0.55 * smoothstep( 1.0, 0.7, abs( rib ) );
        float sg = xx < 0.0 ? -1.0 : 1.0, half1 = Pi / dn, at = th - 0.5 * Pi - ( sg < 0.0 ? Pi : 0.0 ) - half1,
              yn = ( at - floor( at / ( 2.0 * half1 ) + 0.5 ) * 2.0 * half1 ) / k, R = 0.42 * w;
        vec2  a = vec2( xx - sg * ( A + 0.55 * w ), yn );
        lay( R * 1.30 - length( a ), px, Gold, 1.0,
             a / max( length( a ), 1e-4 ) * -1.2 * clamp( ( length( a ) - 1.15 * R ) / ( 0.15 * R ), -1.0, 1.0 ),
             0.3 * R );
        lay( R - length( a ), px, four, 0.0, dome( a, R ), 0.2 * R );
        // a stone in every eye
        for ( int d = 1; d < 5; ++d )
        {
            if ( d >= n )
                break;
            float c = Pi * float( d ) / dn, u = th - 0.5 * Pi + c - half1,
                  ye = ( u - floor( u / ( 2.0 * half1 ) + 0.5 ) * 2.0 * half1 ) / k, re = 0.62 * w;
            vec2  q = vec2( xx - A * cos( c ) * cos( half1 ), ye );
            float l = length( q );
            if ( l > 2.0 * re )
                continue;
            lay( 1.25 * re - l, px, Gold, 1.0,
                 q / max( l, 1e-4 ) * -1.2 * clamp( ( l - 1.125 * re ) / ( 0.125 * re ), -1.0, 1.0 ), 0.3 * re );
            lay( re - l, px, three, 0.0, dome( q, re ), 0.15 * re );
        }
        // the strands: the nearest place on each, the highest of those that cover the place
        vec4  best = vec4( 0.0 );
        float high = -9.0, who_n = -1.0;
        for ( int i = 0; i < 5; ++i )
        {
            if ( i >= n )
                break;
            float ph = 2.0 * Pi * float( i ) / dn, u = th + ph, dx = xx - A * sin( u ), sl = A * k * cos( u ),
                  yy = y + dx * sl / ( 1.0 + sl * sl );
            for ( int j = 0; j < 2; ++j )
            {
                // Newton: the way to the line, square to it
                u = k * yy + ph;
                dx = xx - A * sin( u );
                sl = A * k * cos( u );
                yy -= ( ( yy - y ) - dx * sl ) / ( 1.0 + sl * sl + dx * A * k * k * sin( u ) );
            }
            u = k * yy + ph;
            sl = A * k * cos( u );
            vec2  o = vec2( xx - A * sin( u ), y - yy ), nrm = vec2( 1.0, -sl ) / sqrt( 1.0 + sl * sl );
            float far = length( o ), c = dot( o, nrm ) < 0.0 ? -far : far, e = w - far, up = sin( 2.0 * u );
            if ( e > -2.0 * px && up > high )
            {
                high = up;
                who_n = float( i );
                best = vec4( c, yy, sl, u );
            }
            gShade *= mix( 0.28, 1.0, smoothstep( 0.0, 0.55 * w, -e ) );
        }
        if ( who_n > -0.5 )
        {
            float s2 = 1.0 + best.z * best.z, A2 = A0 * k, root = sqrt( 1.0 + A2 * A2 ),
                  c0 = 0.25 * ( 1.0 + 2.0 * sqrt( 1.0 + 0.5 * A2 * A2 ) + root ),
                  along = c0 * best.y + ( root - 1.0 ) / ( 4.0 * k ) * sin( 2.0 * best.w );
            float edge = w - abs( best.x );
            vec2  ay = vec2( best.z, 1.0 ) / sqrt( s2 );
            gAy = back * ay;
            gAx = back * vec2( ay.y, -ay.x );
            int  i = int( who_n + 0.5 ), what = kind == 1 ? ( i == 0 ? 2 : i == 1 ? 3
                                                                       : i == 2   ? 0
                                                                       : i == 3   ? 3
                                                                                  : 2 )
                                                : i == 0  ? 0
                                                : i == 1  ? 1
                                                          : 2;
            vec3 c1 = kind == 0   ? ( i == 0 ? two : one )
                      : kind == 1 ? ( what == 2   ? one
                                      : what == 3 ? ( i == 1 ? two : four )
                                                  : three )
                                  : ( i == 0 ? one : two );
            vec3 c2 = what == 1 ? ( kind == 0 ? three : one ) : what == 2 ? three
                                                            : what == 3   ? ( i == 1 ? four : one )
                                                                          : four;
            dress( what, best.x / w, along / w + 3.0 * h, px / w, c1, c2, fat );
            // it rises over one neighbour and dips below the next; the strand above casts its shadow
            float in1 = smoothstep( -px, px, edge );
            gSlope += gAy * 0.42 * cos( 2.0 * best.w ) * in1;
            for ( int j = 0; j < 5; ++j )
            {
                if ( j >= n )
                    break;
                if ( j == i )
                    continue;
                float ph = 2.0 * Pi * float( j ) / dn, u = th + ph, dx = xx - A * sin( u ), sl = A * k * cos( u ),
                      yy = y + 0.8 * dx * sl / ( 1.0 + sl * sl );
                u = k * yy + ph;
                sl = A * k * cos( u );
                dx = ( xx - A * sin( u ) - ( y - yy ) * sl ) / sqrt( 1.0 + sl * sl );
                float up = sin( 2.0 * u ), above = smoothstep( 0.0, 0.6, up - high );
                gShade *= mix( 1.0, mix( 0.22, 1.0, smoothstep( -0.1 * w, 0.75 * w, abs( dx ) - w ) ), above * in1 );
            }
            gShade *= mix( 1.0, 0.80 + 0.20 * smoothstep( -0.8, 0.6, high ), in1 );
        }
        // toward the lane's border it is a little darker
        gShade *= 0.6 + 0.4 * smoothstep( 0.0, 0.22, lane );
    }
    vec3 nn = matNormal( gSlope ), tone = matGrain( gTone, 0.5 + 0.10 * z, 3.5, 0.18 );
    vec3 col = mix( matGloss( tone, nn, 0.12 ) * 1.14, matMetal( Gold, nn, 0.35 ), gMetal ) * gShade;
    matFinish( col );
}
