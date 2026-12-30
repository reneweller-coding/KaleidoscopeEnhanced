#version 330 core
/*****************************************************************************\
 *                              RunningMouldings.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  The carved mouldings of old cornices as rivers: a rope of laurel, eggs in their shells with darts between, a
 *  plait round a row of stones, beads, reels and twisted cords lie side by side, wind through the picture in broad
 *  waves and run against each other, and each swells where its neighbours give way.
 *
 *  Why it works: all of them share one winding middle line and are measured across and along it, so they bend
 *  together and
 *  never part; the borders between them sway a little on top.  Every motif is laid out in its own steps along the
 *  run, and
 *  the clocks of neighbours run opposite ways.
 *
 *  The music: the beat's energy drives the runs (integrated); the swell opens the leaves and the shells; the slow
 *  bass
 *  rounds the beads.
 *
 *  Knobs: sizeP how large, windP how strongly they wind, schemeP the palette.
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
uniform float windP;   ///< Wind knob, 0..1.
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

vec3  gTone;  ///< The motif's colour here.
float gMetal; ///< 1 where it is gold, 0 enamel, -1 pearl.
float gShade; ///< Its own shadows.
vec2  gSlope; ///< How it rises, across and along the run.

/**  Lays a rounded piece over what is there: colour, relief and the shadow round it.
 *
 * @param d      The distance to its outline, positive inside. (in)
 * @param px     A pixel's size. (in)
 * @param tone   Its colour. (in)
 * @param metal  1 gold, 0 enamel, -1 pearl. (in)
 * @param sl     Its slope. (in)
 * @param reach  How far its shadow reaches. (in)
 **/
void lay( float d, float px, vec3 tone, float metal, vec2 sl, float reach )
{
    gShade *= mix( 0.30, 1.0, smoothstep( 0.0, reach, -d + 0.15 * reach ) );
    float on = step( 0.0, d );
    gTone = mix( gTone, tone, on );
    gMetal = mix( gMetal, metal, on );
    gSlope = mix( gSlope, sl, on );
    gShade = mix( gShade, mix( 0.45, 1.0, smoothstep( 0.0, 0.006 + px, d ) ), on );
}

/**  A row of beads, now and then two thin reels between them.
 *
 * @param q   Across and along, from the run's middle. (in)
 * @param w   Half the run's breadth. (in)
 * @param px  A pixel's size. (in)
 * @param r   Its number: decides what it is. (in)
 **/
void beads( vec2 q, float w, float px, float r )
{
    float bass = clamp( audioBassSlow, 0.0, 1.0 );
    gTone = palOf( 0.4 ) * 0.6;
    gSlope = vec2( 1.2 * q.x / w, 0.0 );
    if ( r < 0.5 )
    {
        // a twisted cord
        float x = q.x / w, s = q.y / ( 1.7 * w ) + 0.55 * x, f = abs( fract( s ) - 0.5 );
        vec2  sl = vec2( -1.1 * x / sqrt( max( 1.0 - x * x, 0.15 ) ), 0.0 )
                   + vec2( 0.4, 0.9 ) * -2.0 * ( fract( s ) - 0.5 );
        lay( w * 0.94 - abs( q.x ), px, mod( floor( s ) + 900.0, 3.0 ) < 0.5 ? palOf( 4.0 ) : vec3( 1.0, 0.76, 0.36 ),
             mod( floor( s ) + 900.0, 3.0 ) < 0.5 ? 0.0 : 1.0, sl, 0.02 );
        gShade *= mix( 0.35, 1.0, smoothstep( 0.5, 0.40, f ) );
        return;
    }
    float P = 3.5 * w, n = floor( q.y / P + 0.5 ), y = q.y - n * P, R = w * ( 0.86 + 0.08 * bass );
    vec2  a = vec2( q.x, y );
    float l = length( a );
    // two reels in the gap
    vec2  b = vec2( q.x, abs( abs( y ) - 0.5 * P ) - 0.17 * w );
    float dr = min( 0.72 * w - abs( b.x ), 0.12 * w - abs( b.y ) );
    lay( dr, px, vec3( 1.0, 0.76, 0.36 ), 1.0, vec2( -0.9 * b.x / w, 0.0 ), 0.3 * w );
    lay( R - l, px, r < 1.5 ? palOf( 4.0 ) : palOf( 3.0 ), r < 1.5 ? -1.0 : 0.0,
         -a / sqrt( max( R * R - l * l, 0.1 * R * R ) ), 0.5 * w );
}

/**  A rope of laurel leaves: shingled, the tips along the run, berries between.
 *
 * @param q    Across and along. (in)
 * @param w    Half the breadth. (in)
 * @param px   A pixel's size. (in)
 * @param one  The leaves' colour. (in)
 * @param two  Every third row's. (in)
 **/
void laurel( vec2 q, float w, float px, vec3 one, vec3 two )
{
    float P = 0.78 * w, x = q.x / w, open = 0.85 + 0.25 * clamp( audioSwell, 0.0, 1.0 );
    gTone = one * 0.25;
    gSlope = vec2( -x, 0.0 );
    float k0 = floor( q.y / P );
    // from the rows further along to the ones behind them: each lies over the next one's foot
    for ( int k = 1; k >= -2; --k )
    {
        float n = k0 + float( k ), odd = mod( n + 900.0, 2.0 );
        for ( int c = -1; c <= 1; ++c )
        {
            float cx = float( c ) * 0.72;
            if ( odd > 0.5 )
                cx = ( float( c ) + 0.5 ) * 0.72;
            if ( cx > 1.0 )
                continue;
            vec2  a = vec2( q.x - cx * w * 0.86, q.y - n * P );
            float lean = cx * 0.42 * open, L = 2.1 * P;
            a = vec2( a.x * cos( lean ) - a.y * sin( lean ), a.x * sin( lean ) + a.y * cos( lean ) );
            float v = a.y / L; // 0 at the foot, 1 at the tip
            if ( v < 0.0 || v > 1.0 )
                continue;
            float wide = w * 0.40 * open * pow( max( 4.0 * v * ( 1.0 - v ), 0.0 ), 0.62 ) * ( 1.2 - 0.45 * v ),
                  d = ( wide - abs( a.x ) ) * 0.8;
            float y = a.x / max( wide, 1e-4 ), rib = exp( -abs( a.x ) / w * 22.0 );
            vec2  sl = vec2( -0.55 * y + 0.75 * sign( a.x ) * rib - 0.8 * x, -0.55 * ( v - 0.25 ) );
            float vein = abs( fract( ( a.y - 0.7 * abs( a.x ) ) / ( 0.13 * L ) ) - 0.5 ) * 2.0,
                  seen = smoothstep( 2.0, 6.0, 0.13 * L / px );
            vec3  tone = ( mod( n + 900.0, 3.0 ) < 0.5 ? two : one ) * ( 0.72 + 0.4 * v )
                         * ( 1.0 - 0.16 * seen * smoothstep( 0.5, 1.0, vein ) );
            lay( d, px, tone, 0.0, sl, 0.22 * w );
        }
    }
}

/**  Eggs in their shells, darts between them.
 *
 * @param q    Across and along. (in)
 * @param w    Half the breadth. (in)
 * @param px   A pixel's size. (in)
 * @param one  The eggs' colour. (in)
 * @param two  The ground's. (in)
 **/
void eggs( vec2 q, float w, float px, vec3 one, vec3 two )
{
    float P = 1.75 * w, n = floor( q.y / P + 0.5 ), y = q.y - n * P, x = q.x + 0.10 * w,
          open = 1.0 + 0.10 * clamp( audioSwell, 0.0, 1.0 );
    gTone = two * 0.7;
    gSlope = vec2( 0.35, 0.0 );
    // the dart: a slender blade in the gap
    float g = 0.5 * P - abs( y ), blade = 0.13 * w * ( 1.0 - 0.75 * abs( x / w + 0.1 ) );
    lay( min( blade - g, 0.86 * w - abs( x ) ), px, vec3( 1.0, 0.76, 0.36 ), 1.0,
         vec2( 0.0, sign( y ) * -1.1 * step( 0.0, blade - g ) ), 0.10 * w );
    // the shell: a hoop open at one side
    float egg = 1.0 + 0.16 * x / w;
    vec2  a = vec2( x * 0.86, y * egg / open );
    float l = length( a ), R1 = 0.70 * w, R0 = 0.52 * w, m = 0.5 * ( R1 + R0 ), h = 0.5 * ( R1 - R0 );
    vec2  o = a / max( l, 1e-4 );
    lay( h - abs( l - m ), px, mix( palOf( 4.0 ), one, 0.12 ), 0.0, -o * 1.3 * ( l - m ) / h, 0.10 * w );
    lay( R0 - 0.03 * w - l, px, one, 0.0, -a / sqrt( max( R0 * R0 - l * l, 0.10 * R0 * R0 ) ) * 0.95, 0.12 * w );
}

/**  Two strands plaited round a row of stones.
 *
 * @param q    Across and along. (in)
 * @param w    Half the breadth. (in)
 * @param px   A pixel's size. (in)
 * @param one  One strand's colour. (in)
 * @param two  The other's. (in)
 **/
void plait( vec2 q, float w, float px, vec3 one, vec3 two )
{
    float P = 1.9 * w, u = q.y / P, n = floor( u ), f = u - n, A = 0.62 * w, T = 0.27 * w;
    gTone = palOf( 0.5 ) * 0.5;
    gSlope = vec2( 0.5 * q.x / w, 0.0 );
    // the stone in the eye
    vec2  a = vec2( q.x, ( f - 0.5 ) * P );
    float R = 0.34 * w, l = length( a );
    lay( R + 0.05 * w - l, px, vec3( 1.0, 0.76, 0.36 ), 1.0, -a / max( l, 1e-4 ) * 1.2 * step( R - 0.05 * w, l ),
         0.08 * w );
    lay( R - 0.05 * w - l, px, palOf( 3.0 ), 0.0, -a / sqrt( max( R * R - l * l, 0.10 * R * R ) ) * 0.9, 0.05 * w );
    // the strands meet at whole u; which one lies on top there changes from meeting to meeting
    float meet = floor( u + 0.5 ), first_up = mod( meet + 900.0, 2.0 ) < 0.5 ? 1.0 : 0.0;
    for ( int k = 0; k < 2; ++k )
    {
        float who = ( k == 0 ) == ( first_up > 0.5 ) ? 1.0 : 0.0; // the lower one first
        float s = who > 0.5 ? 1.0 : -1.0, c = s * A * sin( 3.14159265 * u ),
              dc = s * A * 3.14159265 / P * cos( 3.14159265 * u );
        float e = ( q.x - c ) / sqrt( 1.0 + dc * dc ), z = e / T;
        vec2  na = normalize( vec2( 1.0, -dc ) );
        float groove = abs( z ) < 0.36 ? 0.0 : 1.0;
        vec2  sl = na * -1.15 * z / sqrt( max( 1.0 - 0.85 * z * z, 0.12 ) );
        lay( T - abs( e ), px,
             groove > 0.5 ? ( who > 0.5 ? one : two ) : mix( who > 0.5 ? one : two, palOf( 4.0 ), 0.75 ), 0.0, sl,
             k == 1 ? 0.16 * w : 0.10 * w );
        if ( abs( e ) < T )
            gShade *= mix( 0.55, 1.0, smoothstep( 0.0, 0.05 * w + px, abs( abs( e ) - 0.36 * T ) ) );
    }
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float scale = mix( 0.82, 1.25, sizeP ), t = 0.55 * clockNow() + 1.0 * audioAdvance,
          turn = 0.50 + 0.012 * clockNow();
    vec2  p = rot2( turn ) * screenP() * scale;
    float px = scale / resolution.y;
    // the common middle line, and across and along it
    float A = mix( 0.16, 0.30, windP ), k1 = 2.7, k2 = 1.45, f1 = 0.15 * t, f2 = 0.10 * t + 1.3;
    float m = A * sin( k1 * p.y + f1 ) + 0.6 * A * sin( k2 * p.y - f2 ),
          sl = A * k1 * cos( k1 * p.y + f1 ) + 0.6 * A * k2 * cos( k2 * p.y - f2 );
    float L = sqrt( 1.0 + sl * sl ), X = p.x - m + 0.022 * clockNow();
    // the runs: six to a set, their borders sway
    float set1 = floor( X ), x = X - set1, y0 = p.y;
    float edge[7] = float[7]( 0.0, 0.31, 0.39, 0.61, 0.675, 0.915, 1.0 );
    float lo = 0.0, hi = 1.0;
    int   lane = 0;
    for ( int i = 0; i < 6; ++i )
    {
        float fi = float( i ), a = edge[i], b = edge[i + 1];
        a += 0.028 * sin( 1.9 * y0 + 0.31 * t + 2.4 * mod( fi, 6.0 ) + 2.0 * set1 * step( 0.5, fi ) ) * step( 0.5, fi );
        b += 0.028 * sin( 1.9 * y0 + 0.31 * t + 2.4 * mod( fi + 1.0, 6.0 ) + 2.0 * set1 ) * step( fi, 4.5 );
        if ( x >= a && x < b )
        {
            lane = i;
            lo = a;
            hi = b;
        }
    }
    float w = 0.5 * ( hi - lo ) / L, dx = x - 0.5 * ( lo + hi ), h = hash11( set1 * 1.7 + 0.3 );
    float way = lane % 2 == 0 ? 1.0 : -1.0, speed = ( 0.048 + 0.028 * hash11( float( lane ) + 9.0 * h ) ) * way;
    float w0 = 0.5 * ( edge[lane + 1] - edge[lane] ) * 0.92; // the steps along the run keep their length
    vec2  q = vec2( dx / L, p.y + dx * sl / ( L * L ) - speed * t + 7.0 * h );
    q.x *= w0 / w; // the motif fills the run
    gTone = vec3( 0.0 );
    gMetal = 0.0;
    gShade = 1.0;
    gSlope = vec2( 0.0 );
    bool swap1 = mod( set1 + 300.0, 2.0 ) < 0.5;
    vec3 c1 = palOf( 1.0 ), c2 = palOf( 2.0 ), c3 = palOf( 3.0 );
    if ( lane == 0 )
        laurel( q, w0, px, swap1 ? c1 : c2, swap1 ? mix( c2, palOf( 4.0 ), 0.2 ) : c1 );
    else if ( lane == 1 )
        beads( q, w0, px, 1.0 );
    else if ( lane == 2 )
        eggs( q, w0, px, swap1 ? c2 : c1, swap1 ? c1 : c2 );
    else if ( lane == 3 )
        beads( q, w0, px, 0.0 );
    else if ( lane == 4 )
        plait( q, w0, px, swap1 ? c1 : c3, swap1 ? c2 : c1 );
    else
        beads( q, w0, px, 2.0 );
    // back to the picture: across and along the run
    vec2  T = vec2( sl, 1.0 ) / L, N = vec2( T.y, -T.x );
    float rim = ( 0.5 * ( hi - lo ) - abs( dx ) ) / L;
    vec2  slope = N * gSlope.x + T * gSlope.y;
    vec3  tone = matGrain( gTone, 0.5 + 0.4 * q + h, 3.5, 0.22 ), nn = matNormal( rot2( -turn ) * slope );
    vec3  col = gMetal > 0.5 ? matMetal( gTone, nn, 0.3 )
                : gMetal < -0.5
                    ? matGloss( gTone * mix( vec3( 1.0 ), 0.6 + 0.8 * matFilm( 1.1 + 0.9 * ( 1.0 - nn.z ) ), 0.35 ), nn,
                                0.15 )
                    : matGloss( tone, nn, 0.14 ) * 1.12;
    col *= gShade;
    // a fine golden fillet parts the runs, dark in the joint
    float fil = 0.0085;
    vec3  gold = matMetal( vec3( 1.0, 0.76, 0.36 ),
                           matNormal( rot2( -turn ) * N * sign( dx ) * ( rim - 0.5 * fil ) / fil * 2.4
                                      * smoothstep( 0.6, 2.6, fil / px ) ),
                           0.3 );
    col *= mix( 0.35, 1.0, smoothstep( 0.0, 0.022, rim - fil ) );
    col = mix( col, gold * mix( 0.4, 1.0, smoothstep( 0.0, 0.5 * fil + px, rim ) ),
               smoothstep( fil + px, fil - px, rim ) );
    matFinish( col );
}
