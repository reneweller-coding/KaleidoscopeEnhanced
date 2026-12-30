#version 330 core
/*****************************************************************************\
 *                              HyperbolicPlait.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  A great wheel, plaited of five kinds of heavy trimming -- a garland of leaves, a row of cabochons, a plait round
 *  stones, a thick cord, pearls in rows.
 *
 *  They are really woven over and under each other: out of a deep eye they come as fine as thread, grow outward to
 *  the breadth of a third of the picture and sweep round.  Every one runs along itself, each its own way, and
 *  between them lie five-sided wells whose blossoms open and close in waves that travel round the wheel.
 *
 *  Why it works: in the hyperbolic plane there are pentagons with five right angles.  Four of them meet at a
 *  corner, so
 *  their sides join to endless straight lines that cross at right angles; a band on each line gives a plait.
 *  Folding a
 *  point back into one pentagon by mirrors tells which band it lies on and keeps the band's number, so every band
 *  has
 *  its kind for ever and no two of one kind cross.  Side k passes over side k + 1 at their corner: the mirrors keep
 *  that too, and over and under take turns along every line.  One of the plane's own shifts, by 5.2 units, leaves
 *  the plait as it is; the
 *  logarithm of the picture lays exactly this shift round the eye, so the wheel closes without a seam, and the
 *  plane's two horizons
 *  become the eye's rim and a circle far outside the picture.  Going along the shift turns the wheel.  The normal
 *  of the
 *  shift's axis is folded along with the point, and the side of it a band's normal shows says which way that band
 *  runs, the
 *  same along its whole length.
 *
 *  The music: the beats' energy turns the wheel and carries the bands on (integrated); the slow bass rounds them;
 *  the swell opens the
 *  blossoms and spreads the leaves.
 *
 *  Knobs: wideP how broad the bands are, cordP which colours the kinds have, bowlP how large the blossoms, schemeP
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

uniform float wideP;   ///< Wide knob, 0..1.
uniform float cordP;   ///< Cord knob, 0..1.
uniform float bowlP;   ///< Bowl knob, 0..1.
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

uniform vec3 startSeed;                                        ///< Three random numbers of this appearance.
const float  Pi = 3.14159265;                                  ///< Pi.
const vec3   Gold = vec3( 1.0, 0.76, 0.36 );                   ///< The gold.
const float  Halfside = 0.53063753;                            ///< Half a side of the pentagon.
const vec3   Ahead = vec3( 0.953256942, 0.302160887, 1.0 );    ///< Where the way leads to, at infinity ...
const vec3   Behind = vec3( -0.998355291, -0.057329867, 1.0 ); ///< ... and where it comes from.
const float  Lap = 5.22525987;                                 ///< After so much way the plait is the same again.
/// The normals of the pentagon's sides; inside, every product with them is positive.
const vec3 Side[5] = vec3[5]( vec3( -1.20300191, 0.0, -0.66874030 ), vec3( -0.37174804, -1.14412282, -0.66874030 ),
                              vec3( 0.97324900, -0.70710678, -0.66874030 ), vec3( 0.97324900, 0.70710678, -0.66874030 ),
                              vec3( -0.37174804, 1.14412282, -0.66874030 ) );
vec3       gTone;  ///< The colour here.
float      gMetal; ///< 1 where it is gold, 0 enamel.
float      gShade; ///< Its own shadows.
vec2       gSlope; ///< How it rises, in the picture's directions.
vec2       gAx;    ///< The direction across a band, in the picture.
vec2       gAy;    ///< The direction along it.

/**  The hyperbolic plane's own product of two vectors.
 *
 * @param a  One. (in)
 * @param b  The other. (in)
 *
 * @return
 *   The product; for a point and a line's normal the sine of their distance.
 **/
float lor( vec3 a, vec3 b )
{
    return a.x * b.x + a.y * b.y - a.z * b.z;
}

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

/**  One band, laid over what is there.
 *
 * @param k     Its number 0..4: what it is made of. (in)
 * @param c     Across it from its middle line. (in)
 * @param u     The way along it from the middle of a side, less than half a side. (in)
 * @param w     Half its breadth. (in)
 * @param run   How far its pattern has run, in sides. (in)
 * @param px    A pixel. (in)
 * @param tilt  Its slope along the way, over one neighbour and under the other. (in)
 **/
void band( int k, float c, float u, float w, float run, float px, float tilt )
{
    float e = w - abs( c ), sg = c < 0.0 ? -1.0 : 1.0, hem = 0.055 * w + 0.004, ch = 0.78 * w, x = c / ch,
          way = u / ( 2.0 * Halfside ) + run, h = px / ch; // 1 more from side to side
    vec3  one = palOf( 1.0 ), two = palOf( 2.0 ), three = palOf( 3.0 ), four = palOf( 4.0 ) * 0.93, dark = palOf( 0.0 );
    if ( cordP > 0.5 )
    {
        one = palOf( 2.0 );
        two = palOf( 1.0 );
    }
    if ( k == 0 )
    {
        lay( e, px, mix( one, dark, 0.55 ), 0.0, vec2( -0.3 * x, 0.0 ), 0.012 );
        leaves( x, way * 6.0, 2.0 * Halfside / 6.0 / ch, h, two, four, 0.96 + 0.12 * clamp( audioSwell, 0.0, 1.0 ) );
    }
    else if ( k == 1 )
    {
        // cabochons in golden collars, two small beads between
        const float Many = 3.0;
        float       P = 2.0 * Halfside / Many, s = way * Many, n = floor( s ), b = ( s - n - 0.5 ) * P, R = 0.70 * ch;
        lay( e, px, two * 0.95, 0.0, vec2( -0.55 * x, 0.0 ), 0.012 );
        vec2  a = vec2( c, b * 0.88 ), g = vec2( abs( c ) - 0.56 * ch, ( abs( b ) - 0.5 * P ) );
        float l = length( a ), B = 0.20 * ch, l2 = length( g );
        lay( R + 0.14 * ch - l, px, Gold, 1.0,
             a / max( l, 1e-4 ) * -1.2 * clamp( ( l - R - 0.07 * ch ) / ( 0.07 * ch ), -1.0, 1.0 ), 0.10 * ch );
        lay( R - l, px, mod( n + 30.0, 3.0 ) < 0.5 ? three : one, 0.0, dome( a, R ), 0.10 * ch );
        lay( B - l2, px, four, 0.0, dome( vec2( g.x * sg, g.y * ( b < 0.0 ? -1.0 : 1.0 ) ), B ), 0.10 * ch );
    }
    else if ( k == 2 )
    {
        // two strands plaited round a row of stones
        float P = Halfside, s = way * 2.0, n = floor( s ), f = s - n, A = 0.60 * ch, T = 0.30 * ch;
        lay( e, px, mix( two, dark, 0.60 ), 0.0, vec2( 0.4 * x, 0.0 ), 0.012 );
        vec2  a = vec2( c, ( f - 0.5 ) * P );
        float R = 0.34 * ch, l = length( a );
        lay( R + 0.09 * ch - l, px, Gold, 1.0,
             a / max( l, 1e-4 ) * -1.1 * clamp( ( l - R - 0.045 * ch ) / ( 0.045 * ch ), -1.0, 1.0 ), 0.08 * ch );
        lay( R - l, px, three, 0.0, dome( a, R ), 0.06 * ch );
        float first_up = mod( floor( s + 0.5 ) + 900.0, 2.0 ) < 0.5 ? 1.0 : 0.0;
        for ( int i = 0; i < 2; ++i )
        {
            float who = ( i == 0 ) == ( first_up > 0.5 ) ? 1.0 : 0.0, s1 = who > 0.5 ? 1.0 : -1.0; // the lower strand
                                                                                                   // first
            float m = s1 * A * sin( Pi * s ), dm = s1 * A * Pi / P * cos( Pi * s ),
                  d = ( c - m ) / sqrt( 1.0 + dm * dm ), z = d / T;
            vec2  na = normalize( vec2( 1.0, -dm ) );
            lay( T - abs( d ), px, abs( z ) < 0.40 ? four : ( who > 0.5 ? one : two ), 0.0,
                 na * -1.15 * z / sqrt( max( 1.0 - 0.85 * z * z, 0.12 ) ), i == 1 ? 0.18 * ch : 0.10 * ch );
            if ( abs( d ) < T )
                gShade *= mix( 0.50, 1.0, smoothstep( 0.0, 0.05 * ch + px, abs( abs( d ) - 0.40 * T ) ) );
        }
    }
    else if ( k == 3 )
    {
        // a thick cord of three strands
        float s = way * 6.0 + 0.62 * x, n = floor( s ), f = 2.0 * ( s - n ) - 1.0, who = mod( n + 30.0, 3.0 ),
              z = clamp( c / ch, -0.97, 0.97 );
        lay( e, px, dark, 0.0, vec2( 0.0 ), 0.012 );
        lay( ch - abs( c ), px,
             who < 0.5   ? four
             : who < 1.5 ? one
                         : four * 0.98,
             0.0,
             vec2( -0.95 * z / sqrt( 1.0 - z * z ), 0.0 )
                 + vec2( -0.45, -0.85 ) * f * smoothstep( 3.0, 8.0, 0.18 / px ),
             0.10 * ch );
        gShade *= mix( 1.0, 0.32 + 0.68 * smoothstep( 1.0, 0.68, abs( f ) ), smoothstep( 3.0, 8.0, 0.18 / px ) );
        if ( who < 0.5 )
            gTone = mix( gTone, three, smoothstep( 0.36 + 6.0 * px, 0.36 - 6.0 * px, abs( f ) ) );
    }
    else
    {
        // pearls in three rows, the middle one of larger ones
        lay( e, px, mix( one, dark, 0.25 ), 0.0, vec2( -0.5 * x, 0.0 ), 0.012 );
        float P = 2.0 * Halfside / 6.0, s = way * 6.0, n = floor( s ), B = 0.46 * ch, B2 = 0.23 * ch;
        vec2 a = vec2( c, ( s - n - 0.5 ) * P ), g = vec2( abs( c ) - 0.74 * ch, ( fract( 2.0 * s ) - 0.5 ) * 0.5 * P );
        B = min( B, 0.49 * P );
        B2 = min( B2, 0.245 * P );
        lay( B - length( a ), px, mod( n + 30.0, 3.0 ) < 0.5 ? three : four, 0.0, dome( a, B ), 0.10 * ch );
        lay( B2 - length( g ), px, Gold, 1.0, dome( vec2( g.x * sg, g.y ), B2 ), 0.08 * ch );
    }
    // two golden hems, a lacquered fillet between them and the pattern
    float in1 = abs( c ) - ch, r1 = 2.0 * ( e - 2.0 * hem ) / max( w - ch - 2.0 * hem, 1e-4 ) - 1.0;
    gShade *= mix( 0.45, 1.0, smoothstep( 0.0, 0.10 * ch, -in1 ) );
    lay( min( in1, e ), px, k == 0 || k == 2 ? one * 1.1 : k == 3 ? two
                                                                  : four,
         0.0, vec2( sg * r1, 0.0 ), 0.010 );
    lay( hem - abs( e - hem ), px, Gold, 1.0, vec2( sg * -1.2 * clamp( ( hem - e ) / hem, -1.0, 1.0 ), 0.0 ), 0.012 );
    float inside = smoothstep( -px, px, e ), arch = 0.18 + 0.22 * clamp( audioBassSlow, 0.0, 1.0 );
    gSlope += ( gAx * -arch * c / w + gAy * tilt ) * inside;
}

/**  Lays a ring of petals in a well.
 *
 * @param v     The place from the well's middle, in the conformal disc. (in)
 * @param many  How many petals. (in)
 * @param R0    Where they begin. (in)
 * @param R1    Where they end. (in)
 * @param spin  How far the ring is turned. (in)
 * @param foot  Their colour at the foot. (in)
 * @param tip   Their colour at the tip. (in)
 * @param px    A pixel in that disc. (in)
 **/
void petals( vec2 v, float many, float R0, float R1, float spin, vec3 foot, vec3 tip, float px )
{
    float s = 2.0 * Pi / many, a = atan( v.y, v.x ) - spin, d = a - floor( a / s + 0.5 ) * s,
          r = max( length( v ), 1e-4 ), L = R1 - R0;
    float t = clamp( ( r - R0 ) / L, 0.0, 1.0 ),
          wide = 0.49 * s * r * sqrt( max( 1.0 - t * t * t * t, 0.0 ) ) * ( 0.80 + 0.20 * t ), x = d * r,
          in1 = min( min( ( wide - abs( x ) ) * 0.9, r - R0 ), R1 - r );
    float y = x / max( wide, 1e-4 ), groove = exp( -abs( x ) / R1 * 42.0 );
    vec2  o = v / r, side = vec2( -o.y, o.x );
    lay( in1, px, mix( foot, tip, smoothstep( 0.05, 0.65, t ) ), 0.0,
         side * ( -0.95 * y * ( 0.4 + 0.6 * y * y ) + 0.9 * x / ( abs( x ) + 1.5 * px ) * groove )
             - o * ( 0.85 * t * t - 0.35 ),
         0.10 * R1 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float t = 0.05 * sceneTime + 0.11 * audioAdvance, swell = clamp( audioSwell, 0.0, 1.0 );
    // the wheel: the logarithm of the place seen from the eye, one turn as long as the plane's own shift
    const float Size = 2.9, One = Lap / ( 2.0 * Pi );
    float       hand = startSeed.z < 0.5 ? 1.0 : -1.0;
    vec2        p = ( screenP() - vec2( 0.19, -0.05 ) * ( startSeed.x < 0.5 ? 1.0 : -1.0 )
                      - 0.06
                            * vec2( sin( 0.041 * sceneTime + 6.0 * startSeed.y ),
                                    cos( 0.053 * sceneTime + 6.0 * startSeed.x ) ) )
                    * Size;
    p.x *= hand;
    float rr = max( length( p ), 1e-4 ), y = clamp( One * log( rr ), -1.50, 1.50 ), sec = 1.0 / cos( y ), tn = tan( y ),
          px = One * Size * sec / ( rr * resolution.y ); // a pixel, in the plane's own measure
    vec2  o0 = p / rr;
    // the way along the shift, and there the point and the two directions of the screen on the hyperboloid
    float lap = fract( 0.014 * sceneTime + 0.030 * audioAdvance + startSeed.y + atan( o0.y, o0.x ) / ( 2.0 * Pi ) )
                - 0.5,
          s = lap * Lap, nn = 1.0 / sqrt( -2.0 * lor( Ahead, Behind ) );
    vec3  at = ( Ahead * exp( s ) + Behind * exp( -s ) ) * nn, on = ( Ahead * exp( s ) - Behind * exp( -s ) ) * nn,
          c = cross( at, on ), up = vec3( c.x, c.y, -c.z );
    vec3  x = at * sec + up * tn, ty = at * tn + up * sec, ex = ( ty * o0.x - on * o0.y ) * hand,
          ey = ty * o0.y + on * o0.x;
    // folded back into one pentagon; the axis's normal goes with it
    float odd = 1.0;
    for ( int i = 0; i < 14; ++i )
    {
        float low = -1e-5;
        vec3  n = vec3( 0.0 );
        for ( int k = 0; k < 5; ++k )
        {
            float d = lor( x, Side[k] );
            if ( d < low )
            {
                low = d;
                n = Side[k];
            }
        }
        if ( low > -2e-5 )
            break;
        x -= 2.0 * low * n;
        ex -= 2.0 * lor( ex, n ) * n;
        ey -= 2.0 * lor( ey, n ) * n;
        up -= 2.0 * lor( up, n ) * n;
        at -= 2.0 * lor( at, n ) * n;
        on -= 2.0 * lor( on, n ) * n;
        odd = -odd;
    }
    // the nearest side, and the nearer of its two neighbours
    float q0 = 1e3;
    int   k0 = 0;
    for ( int k = 0; k < 5; ++k )
    {
        float q = lor( x, Side[k] );
        if ( q < q0 )
        {
            q0 = q;
            k0 = k;
        }
    }
    int        kn = k0 == 4 ? 0 : k0 + 1, kp = k0 == 0 ? 4 : k0 - 1;
    bool       next = lor( x, Side[kn] ) < lor( x, Side[kp] );
    int        top = next ? k0 : kp, low = next ? kn : k0; // at every corner side k passes over side k + 1
    float      base = mix( 0.250, 0.300, wideP ), ph = 0.21 * sceneTime + 0.3 * audioAdvance;
    float      w_t = base * ( top == 0 ? 1.06 : top == 1 ? 0.98
                                            : top == 2   ? 1.12
                                            : top == 3   ? 0.74
                                                         : 0.90 )
                     + 0.018 * sin( ph + 2.51 * float( top ) );
    float      w_l = base * ( low == 0 ? 1.06 : low == 1 ? 0.98
                                            : low == 2   ? 1.12
                                            : low == 3   ? 0.74
                                                         : 0.90 )
                     + 0.018 * sin( ph + 2.51 * float( low ) );
    const vec2 Lamp = vec2( -0.6, 0.8 );
    // the well: a coloured cushion that sinks to a blossom
    vec2  v = x.xy / ( 1.0 + x.z ), vx = ( ex.xy * ( 1.0 + x.z ) - x.xy * ex.z ),
          vy = ( ey.xy * ( 1.0 + x.z ) - x.xy * ey.z );
    float rad = length( v ), pv = px * 0.5 * ( 1.0 - rad * rad ), vn = 1.0 / max( length( vec2( vx.x, vy.x ) ), 1e-5 );
    gAx = vec2( vx.x, vy.x ) * vn;
    gAy = vec2( vx.y, vy.y ) * vn; // how the disc's two directions lie in the picture
    vec2  o = v / max( rad, 1e-4 );
    float room = 0.226 - 0.50 * ( base - 0.250 );
    gMetal = 0.0;
    gShade = 1.0;
    gTone = mix( palOf( 1.0 ), palOf( 2.0 ), 0.10 ) * 0.8;
    float fl = 2.0 * ( fract( atan( v.y, v.x ) * 10.0 / Pi ) - 0.5 );
    gSlope = gAx * o.x * 0.5 + gAy * o.y * 0.5 + ( gAx * -o.y + gAy * o.x ) * -0.6 * fl;
    gShade = 0.55 + 0.45 * smoothstep( 1.0, 0.7, abs( fl ) );
    float ring = 0.0075, size = room * mix( 0.86, 1.0, bowlP ),
          spin = odd * hand * ( 0.16 * sceneTime + 0.35 * audioAdvance );
    // the well's own place on the wheel, the same for all of it: its blossom opens when the wave comes by
    float round0 = lap + 0.5 * log( max( at.z - on.z, 1e-4 ) / max( at.z + on.z, 1e-4 ) ) / Lap,
          off = log( -up.z + sqrt( up.z * up.z + 1.0 ) );
    float open_b = 0.74
                   + ( 0.21 + 0.05 * swell )
                         * sin( 4.0 * Pi * round0 + 1.7 * off - 0.42 * sceneTime - 0.5 * audioAdvance );
    // the well: a pleated cup; when the blossom closes, the cup is seen
    float cf = 2.0 * fract( atan( v.y, v.x ) * 12.0 / Pi + 0.5 * spin ) - 1.0, cs = rad / size,
          plait0 = smoothstep( 3.0, 8.0, 0.26 * rad / pv ) * smoothstep( 0.10, 0.30, cs );
    vec3  cup = mix( palOf( 1.0 ), palOf( 0.0 ), 0.38 ) * ( 0.50 + 0.50 * cs )
                * ( 1.0 - 0.50 * plait0 * smoothstep( 0.45, 1.0, abs( cf ) ) );
    lay( size - rad, pv, cup, 0.0, o * 0.30 + vec2( -o.y, o.x ) * -0.42 * cf * plait0, 0.02 );
    lay( ring - abs( rad - size ), pv, Gold, 1.0, o * -1.2 * clamp( ( rad - size ) / ring, -1.0, 1.0 ), 0.015 );
    petals( v, 10.0, 0.20 * size, 0.94 * size * open_b, 0.3 * spin, palOf( 2.0 ) * 0.55,
            mix( palOf( 2.0 ), palOf( 4.0 ), 0.35 ), pv );
    petals( v, 10.0, 0.14 * size, 0.66 * size * open_b, -0.3 * spin + 0.31, palOf( 1.0 ) * 0.7, palOf( 4.0 ) * 0.93,
            pv );
    petals( v, 5.0, 0.05 * size, 0.42 * size * open_b, 0.6 * spin, palOf( 3.0 ) * 0.5, palOf( 3.0 ), pv );
    lay( 0.13 * size - rad, pv, Gold, 1.0, dome( v, 0.13 * size ), 0.03 * size );
    // the bands' shadow on the well, then the lower and the upper band
    float q_l = lor( x, Side[low] ), q_t = lor( x, Side[top] ), c_l = sqrt( 1.0 + q_l * q_l ),
          c_t = sqrt( 1.0 + q_t * q_t ), d_l = log( q_l + c_l ), d_t = log( q_t + c_t );
    vec2  a_l = vec2( lor( ex, Side[low] ), lor( ey, Side[low] ) ) / c_l,
          a_t = vec2( lor( ex, Side[top] ), lor( ey, Side[top] ) ) / c_t;
    gShade *= mix( 0.22, 1.0, smoothstep( 0.0, 0.05 + 0.08 * max( -dot( a_l, Lamp ), 0.0 ), d_l - w_l ) );
    for ( int i = 0; i < 2; ++i )
    {
        int   k = i == 0 ? low : top;
        float q = i == 0 ? q_l : q_t, ch = i == 0 ? c_l : c_t, d = i == 0 ? d_l : d_t, w = i == 0 ? w_l : w_t,
              a = 0.4 * Pi * float( k );
        vec2  away = i == 0 ? a_l : a_t;
        if ( i == 1 )
            gShade *= mix( 0.20, 1.0, smoothstep( 0.0, 0.06 + 0.09 * max( -dot( a_t, Lamp ), 0.0 ), d_t - w_t ) );
        if ( d > w + 2.0 * px )
            continue;
        // along the side, and which way this band runs
        vec3  b = vec3( -sin( a ), cos( a ), 0.0 );
        float sh = lor( x, b ) / ch, along = log( sh + sqrt( sh * sh + 1.0 ) ),
              side = lor( Side[k], up ) < 0.0 ? -1.0 : 1.0;
        vec2  way = vec2( lor( ex, b ), lor( ey, b ) );
        way /= max( length( way ), 1e-5 );
        gAx = away * side;
        gAy = way * side * odd;
        float tilt = 0.30 * cos( 0.5 * Pi * along / Halfside ) * side * odd; // up over one neighbour, down under the
                                                                             // other
        float pace = k == 0 ? 0.55 : k == 1 ? -0.42
                                 : k == 2   ? 0.50
                                 : k == 3   ? -0.70
                                            : 0.60;
        band( k, d * side, along * side * odd, w, pace * ( 2.4 * t ), px, tilt );
    }
    vec3 n = matNormal( gSlope ), tone = matGrain( gTone, 0.5 + 0.5 * v, 3.5, 0.18 );
    vec3 col = mix( matGloss( tone, n, 0.12 ) * 1.12, Gold * 1.30 * luma( matMetal( vec3( 1.0 ), n, 0.30 ) ), gMetal )
               * gShade;
    // toward the horizon the finest drawing melts into its mean
    vec3 mean = 0.36 * palOf( 1.0 ) + 0.20 * palOf( 2.0 ) + 0.10 * palOf( 4.0 );
    col = mix( col, mean, smoothstep( 0.030, 0.080, px ) );
    // the eye: a deep bowl of dark lacquer with a golden rim, and the plait sinks toward it
    float q0r = rr / 0.225, ae = Size / ( 0.225 * resolution.y ), rim = clamp( ( q0r - 0.93 ) / 0.07, -1.0, 1.0 );
    vec2  oo = o0 * vec2( hand, 1.0 );
    col *= 0.35 + 0.65 * smoothstep( 1.0, 2.6, q0r );
    vec3 bowl = matGloss( mix( palOf( 0.0 ), palOf( 1.0 ), 0.35 ), matNormal( oo * 1.3 * q0r * q0r ), 0.35 )
                * ( 0.25 + 0.75 * smoothstep( 0.35, -0.9, dot( oo, Lamp ) * q0r ) );
    bowl = mix( bowl, matMetal( Gold, matNormal( oo * -1.3 * rim ), 0.35 ), smoothstep( 0.86 - ae, 0.86 + ae, q0r ) );
    col = mix( col, bowl, smoothstep( 1.0 + ae, 1.0 - ae, q0r ) );
    matFinish( col );
}
