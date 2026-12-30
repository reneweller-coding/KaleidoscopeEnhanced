#version 330 core
/*****************************************************************************\
 *                              PassementerieKnots.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Wreaths of heavy plaited cord and rolls of silk bound with a slender cord grow out of several hearts, one ring
 *  out of the other without end; as they widen they slide over the rings of the next heart or under them, each
 *  turning against the one before it.
 *
 *  Why it works: a strand of a plait swings to and fro once while it rises and falls twice; three of them a third
 *  of a swing
 *  apart always pass over and under by turns, and because the ring holds a whole number of swings they close.  The
 *  swing runs on, so
 *  the cords travel through their own knot.  Every ring is a disc that grows at the same rate as all the others,
 *  and the smaller one always lies on
 *  top: so no two ever change their places in the pile, and a ring is born as a point.  Small ones are plain; as
 *  they grow, the cord round the
 *  silk, the pleats in it and the yarns of the plait come to light.
 *
 *  The music: the beat's energy lets the rings grow and runs the cords (integrated); the swell widens the plaits;
 *  the slow bass
 *  rounds the cords.
 *
 *  Knobs: sizeP how far apart the hearts are, bightP how many bends a plait has, schemeP the palette.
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
uniform float bightP;  ///< Bight knob, 0..1.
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

uniform vec3 startSeed;       ///< Three random numbers of this appearance.
const float  Tau = 6.2831853; ///< A full turn.
const float  Step = 2.50;     ///< So many times larger is a ring than the next one inside it.

/**  A heart.
 *
 * @param g  Its place in the hexagonal order. (in)
 *
 * @return
 *   Its middle, its rings' phase and how far its rings give way to those of the others.
 **/
vec4 heartAt( vec2 g )
{
    vec2 h = hash22( g + 7.0 ), k = hash22( g * 1.3 + 40.0 );
    return vec4( ( g.x + 0.5 * mod( g.y + 400.0, 2.0 ) ) + 0.34 * ( h.x - 0.5 ), g.y * 0.8660254 + 0.34 * ( h.y - 0.5 ),
                 k.x, 1.3 * k.y );
}

/**  A ring of plaited cord.
 *
 * @param col  The picture. (inout) (in,out)
 * @param r    From the wreath's middle, its outer radius being 1. (in)
 * @param th   The angle round it. (in)
 * @param o    The way outward on the screen. (in)
 * @param mid  The ring's radius. (in)
 * @param amp  How far the strands swing. (in)
 * @param w    Half a cord's breadth. (in)
 * @param q    How many swings go round, times three; a multiple of three. (in)
 * @param run  How far the cords have run. (in)
 * @param px   A pixel. (in)
 * @param cA   Two strands' colour. (in)
 * @param cB   The third one's. (in)
 **/
void plait( inout vec3 col, float r, float th, vec2 o, float mid, float amp, float w, float q, float run, float px,
            vec3 cA, vec3 cB )
{
    float y = r - mid;
    if ( abs( y ) > amp + 2.4 * w )
        return;
    vec2  si = vec2( -o.y, o.x );
    float fat = 0.95 + 0.25 * clamp( audioBassSlow, 0.0, 1.0 ), ph = q * th / 3.0 + run, one = 3.0 * mid / q,
          top_z = -9.0, top_e = 0.0, top_d = 0.0, top_k = 0.0, top_g = 0.0, dark1 = 1.0;
    vec3  es = vec3( 0.0 ), zs = vec3( 0.0 );
    // the highest strand here; the distance is taken from the foot on the strand's middle line, or it would be kinked
    // in its bends
    for ( int k = 0; k < 3; ++k )
    {
        float f = ph + Tau / 3.0 * float( k ), g = f, c, d;
        for ( int i = 0; i < 3; ++i )
        {
            c = amp * sin( g );
            d = amp * cos( g );
            g += clamp( ( one * one * ( f - g ) + ( y - c ) * d )
                            / max( one * one + d * d + ( y - c ) * c, 0.3 * one * one ),
                        -0.6, 0.6 );
        }
        c = amp * sin( g );
        float dc = amp * cos( g ) / one, e = ( ( g - f ) * one * dc + y - c ) / sqrt( 1.0 + dc * dc ),
              z = sin( 2.0 * g );
        vec3  me = vec3( equal( ivec3( k ), ivec3( 0, 1, 2 ) ) );
        es += me * abs( e );
        zs += me * z;
        if ( abs( e ) < w && z > top_z )
        {
            top_z = z;
            top_e = e;
            top_d = dc;
            top_k = float( k );
            top_g = g;
        }
    }
    // what lies higher throws its shadow here
    vec3 sh = top_z < -8.0 ? mix( vec3( 0.36 ), vec3( 1.0 ), smoothstep( w, 2.2 * w, es ) )
                           : mix( vec3( 1.0 ), mix( vec3( 0.36 ), vec3( 1.0 ), smoothstep( w, 1.9 * w, es ) ),
                                  smoothstep( 0.05, 0.6, zs - top_z )
                                      * vec3( notEqual( ivec3( int( top_k ) ), ivec3( 0, 1, 2 ) ) ) );
    dark1 = min( sh.x, min( sh.y, sh.z ) );
    if ( top_z < -8.0 )
    {
        col *= dark1;
        return;
    }
    float x = top_e / w, l = sqrt( 1.0 + top_d * top_d );
    vec2  across = ( o - si * top_d ) / l, along = ( si + o * top_d ) / l; // on the screen
    vec3  c = top_k < 1.5 ? cA : cB;
    vec2  sl = -across * fat * x / sqrt( max( 1.0 - 0.87 * x * x, 0.10 ) ) + along * 0.22 * cos( 2.0 * top_g );
    if ( top_k > 1.5 )
    {
        // the third strand is twisted
        float tw = 2.0 * floor( 8.264 * q + 0.5 ) / Tau * th + 1.1 * x + 3.0 * run,
              tf = 2.0 * ( tw / 2.0 - floor( tw / 2.0 ) ) - 1.0, see = smoothstep( 5.0, 14.0, w / px );
        sl -= ( along + 0.5 * across ) * 0.60 * tf * see;
        dark1 *= mix( 1.0, 0.55 + 0.45 * smoothstep( 1.0, 0.65, abs( tf ) ), see );
    }
    else
    {
        // the two others are plain while they are small; a large one is seen to be laid of long slanting yarns, which
        // travel with it
        float see = smoothstep( 0.040, 0.090, w / ( px * resolution.y ) ),
              lw = 3.0 * q / Tau * ( th + 3.0 * run / q ) - 0.85 * asin( clamp( x, -0.99, 0.99 ) ),
              lf = 2.0 * ( lw - floor( lw ) ) - 1.0;
        sl -= normalize( along * 3.0 * q / ( Tau * mid ) - across * 0.85 / w ) * lf * ( 0.5 + 0.5 * lf * lf ) * 0.70
              * see;
        dark1 *= mix( 1.0, 0.52 + 0.48 * smoothstep( 1.0, 0.70, abs( lf ) ), see );
    }
    vec3 nn = matNormal( sl ), lit = mix( matGloss( c, nn, 0.14 ), matSatin( c, along, nn, 2.2 ) * 1.5, 0.35 ) * 1.05;
    lit *= ( 0.42 + 0.58 * smoothstep( 1.0, 0.76, abs( x ) ) ) * ( 1.02 + 0.12 * top_z );
    col = mix( col * min( dark1, 0.36 ), lit * dark1, smoothstep( 0.0, 1.2 * px, w - abs( top_e ) ) );
}

/**  A light colour made deeper and fuller, so that the white beside it stays the lightest; a dark one stays as it is.
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The colour.
 **/
vec3 deeper( vec3 c )
{
    float k = smoothstep( 0.32, 0.74, luma( c ) );
    return c * mix( vec3( 1.0 ), 0.80 * c / max( max( c.r, max( c.g, c.b ) ), 1e-3 ), k );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float t = 0.52 * sceneTime + 0.90 * audioAdvance, S = mix( 0.98, 1.28, sizeP ), px = S / resolution.y,
          grow = 0.105 * t, LS = log( Step );
    float ang = Tau * startSeed.x + 0.012 * sceneTime, swell = clamp( audioSwell, 0.0, 1.0 );
    mat2  to_h = rot2( ang ), to_s = rot2( -ang );
    vec2  w = to_h * screenP() * S + 20.0 * startSeed.yz + vec2( 0.034, 0.022 ) * t, lamp = to_h * vec2( -0.55, 0.75 ),
          g, id = vec2( 0.0 );
    float row0 = floor( w.y / 0.8660254 + 0.5 ), top = 1e6, shade = 1.0, R = 1.0, num = 0.0;
    vec2  mid = vec2( 0.0 );
    // the smallest ring over this place: of every heart that ring which just reaches it
    for ( int i = 0; i < 9; ++i )
    {
        g.y = row0 + float( i / 3 - 1 );
        g.x = floor( w.x - 0.5 * mod( g.y + 400.0, 2.0 ) + 0.5 ) + float( i % 3 - 1 );
        vec4  c = heartAt( g );
        float k = ceil( log( max( length( w - c.xy ), 1e-5 ) ) / LS - c.z - grow ), size = k + c.z + grow;
        if ( size + c.w < top )
        {
            top = size + c.w;
            mid = c.xy;
            R = exp( size * LS );
            num = k;
            id = g;
        }
    }
    // what lies higher throws its shadow here
    for ( int i = 0; i < 9; ++i )
    {
        g.y = row0 + float( i / 3 - 1 );
        g.x = floor( w.x - 0.5 * mod( g.y + 400.0, 2.0 ) + 0.5 ) + float( i % 3 - 1 );
        vec4  c = heartAt( g );
        float k = ceil( log( max( length( w - c.xy ), 1e-5 ) ) / LS - c.z - grow ), size = k + c.z + grow;
        for ( int j = 0; j < 2; ++j )
        {
            size -= 1.0;
            if ( size + c.w > top - 0.001 )
                continue;
            float r = exp( size * LS ), reach = min( 0.16 * r, 0.09 );
            shade = min( shade, mix( 0.40, 1.0,
                                     smoothstep( -0.2 * reach, reach, length( w + lamp * reach * 0.5 - c.xy ) - r ) ) );
        }
    }
    vec3 c0 = palOf( 0.0 ), c1 = palOf( 1.0 ), c2 = deeper( palOf( 2.0 ) ), c3 = palOf( 3.0 ), c4 = palOf( 4.0 ) * 0.92,
         col;
    vec2  v = ( w - mid ) / R, o = to_s * v / max( length( v ), 1e-5 ), si = vec2( -o.y, o.x ),
          h = hash22( id * 1.7 + vec2( num, 3.0 * num ) + 23.0 );
    float r = length( v ), pr = px / R, way = mod( num + hash21( id ) * 7.0 + 4000.0, 2.0 ) < 1.0 ? 1.0 : -1.0,
          th = atan( v.y, v.x ) + Tau * h.y + way * 0.17 * t;
    th -= Tau * floor( th / Tau );
    // three colours go round from ring to ring, one of them dark, so that neither neighbour has a ring's own
    float turn = mod( num + 3000.0, 3.0 );
    vec3  bed = turn < 0.5 ? c1 : turn < 1.5 ? c2
                                             : mix( c0, c1, 0.28 ),
          cA = turn < 0.5 ? c3 : turn < 1.5 ? c1
                                            : c2,
          cB = turn < 1.5 ? c4 : c3;
    // the bed under the plait: plain satin that falls off to the rim
    vec3 bn = matNormal( o * mix( 0.3, -0.8, smoothstep( 0.70, 1.0, r ) ) );
    col = mix( bed, c0, 0.62 );
    col = matSatin( col, o, bn, 2.2 ) * 0.80 + 0.60 * matGloss( col, bn, 0.35 );
    plait( col, r, th, o, 0.822, 0.112 + 0.010 * swell, 0.064, bightP < 0.34 ? 12.0 : bightP < 0.67 ? 15.0
                                                                                                    : 18.0,
           way * 0.40 * t, pr, cA, cB );
    // the roll inside it: round and heavy silk; as it grows a cord is seen to be wound round it, and between its turns
    // the silk swells
    float x = ( r - 0.526 ) / 0.128;
    col *= mix( 0.40, 1.0, smoothstep( 1.0, 1.5, abs( x ) ) );
    if ( abs( x ) < 1.0 )
    {
        const float NW = 14.0, Cord = 0.17; // (a whole number of turns)
        float       see = smoothstep( 0.13, 0.34, R / S ),
                    wx = NW / Tau * th + 0.75 * asin( clamp( x, -0.999, 0.999 ) ) - way * 0.22 * t,
                    q = 2.0 * ( wx - floor( wx ) ) - 1.0, c = 1.0 - abs( q ), k = c / Cord;
        vec2        gw = normalize( si * NW / Tau / 0.526 + o * 0.75 / 0.128 ),
                    sl = -o * 1.10 * x / sqrt( max( 1.0 - 0.86 * x * x, 0.12 ) );
        float       thread = smoothstep( 0.7, 1.8, Cord * 0.128 / pr ) * see,
                    on = smoothstep( 1.0 + 0.10 / Cord, 1.0, k ) * thread, f = clamp( q / ( 1.0 - Cord ), -1.0, 1.0 );
        // and in a very large one each swelling is pleated once more
        float more = smoothstep( 0.55, 1.20, R / S ) * ( 1.0 - on ), q3 = 2.0 * ( 4.0 * wx - floor( 4.0 * wx ) ) - 1.0;
        sl += ( mix( -gw * f * ( 0.45 + 0.55 * f * f ) * 0.85, gw * sign( q ) * k * 1.3, on ) - gw * q3 * 0.40 * more )
              * see;
        vec3 n = matNormal( sl ), tone = mix( bed, cB, on );
        col = ( mix( matGloss( tone, n, 0.14 ), matSatin( tone, normalize( si + 0.6 * o ), n, 2.2 ) * 1.5, 0.35 ) * 1.05
                + 0.08 * tone )
              * ( 0.42 + 0.58 * smoothstep( 1.0, 0.74, abs( x ) ) );
        col *= 1.0 - 0.32 * more * smoothstep( 0.62, 1.0, abs( q3 ) );
        col *= mix( 1.0, mix( 0.45 + 0.55 * smoothstep( 1.0, 2.6, k ), 0.60 + 0.40 * smoothstep( 1.0, 0.6, k ), on ),
                    see );
    }
    col *= mix( 0.45, 1.0, smoothstep( 0.0, max( 0.012, 1.5 * pr ), 1.0 - r ) );
    // too small to be seen a ring is only its colour
    col = mix( mix( bed, cA, 0.5 ) * 0.75, col * shade, smoothstep( 6.0, 26.0, 1.0 / pr ) );
    matFinish( col );
}
