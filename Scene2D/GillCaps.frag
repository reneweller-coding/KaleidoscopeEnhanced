#version 330 core
/*****************************************************************************\
 *                              GillCaps.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Wide caps seen from below nod in a slow wave like umbrellas in a current: a pleated skin of silk draws back from
 *  the rim into the hollow and lays hundreds of standing gills open, and between the great ones crowds of small
 *  caps nod, some of them fluted parasols seen from above.
 *
 *  Why it works: gills keep their distance, so where the cap grows wider new short ones begin between the long
 *  ones, and
 *  again between those: three generations, each with its own beginning.  A cap is a true hollow: when it nods, its
 *  rim
 *  becomes an ellipse and its deep middle moves the other way, and every place asks which spot of the hollow it
 *  sees.
 *  The knobs and the parasols' crowns stay plain, there the eye can rest.
 *
 *  The music: the beat's energy opens and closes the skins and sends the wave of nodding (integrated); the swell
 *  opens them
 *  wider, the slow bass cuts the gills deeper.
 *
 *  Knobs: sizeP how large, manyP how many gills, waveP how the wave runs, schemeP the palette.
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
uniform float manyP;   ///< Many knob, 0..1.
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

const float Tau = 6.2831853; ///< A turn.
const float Bowl = 0.46;     ///< How deep a cap's hollow is, its radius being 1.

/**  One cap of one depth.
 *
 * @param l     The depth, 0 the front. (in)
 * @param id    Its cell. (in)
 * @param R     Its radius in cells; 0: this cell is empty. (out)
 * @param who   Its number. (out)
 * @param open  How far its skin is drawn back, 0..1; -1 for a dome seen from above. (out)
 * @param nod   Where its axis leans on the screen, its length the sine of the angle. (out)
 *
 * @return
 *   Its middle in cells.
 **/
vec2 capAt( int l, vec2 id, out float R, out float who, out float open, out vec2 nod )
{
    vec2 h = hash22( id + 47.0 * float( l ) + 9.0 );
    who = hash21( id + 21.0 * float( l ) + 27.0 );
    float s = fract( who * 57.0 ), w = 0.39269908 * floor( 16.0 * waveP ),
          place = dot( id, vec2( cos( w ), sin( w ) ) )
                  * ( l == 0   ? 1.7
                      : l == 1 ? 0.85
                               : 0.44 );
    float t = 0.30 * sceneTime + 0.26 * audioAdvance,
          a = 0.38 * sceneTime + 0.22 * audioAdvance - 1.1 * place + 1.2 * who;
    open = smoothstep( -1.12, 0.30, sin( t - 0.6 * place + 6.0 * who ) ); // never all shut at once
    bool top = l == 2 && fract( who * 11.0 ) < 0.26;
    R = l == 0 ? ( h.x + h.y < 1.04 ? mix( 0.42, 0.62, s ) : 0.0 ) : l == 1 ? mix( 0.44, 0.60, s )
                                                                            : mix( 0.60, 0.74, s );
    nod = ( 0.34 + 0.20 * fract( who * 31.0 ) ) * vec2( cos( a ), sin( a ) );
    if ( top )
        open = -1.0;
    return id + 0.5 + 0.24 * ( h - 0.5 );
}

/**  One of the three depths: its cells and how far it has gone.
 *
 * @param l     The depth. (in)
 * @param cell  The cell's side. (out)
 *
 * @return
 *   Its way.
 **/
vec2 driftOf( int l, out float cell )
{
    cell = l == 0 ? 2.10 : l == 1 ? 1.10
                                  : 0.50;
    return ( 0.5 * sceneTime + 0.35 * audioAdvance )
           * ( l == 0   ? vec2( -0.056, 0.032 )
               : l == 1 ? vec2( -0.028, 0.026 )
                        : vec2( -0.012, 0.014 ) );
}

/**  A place on the screen, taken back into the plane of a cap's rim.
 *
 * @param q    The place from the rim's middle. (in)
 * @param nod  How the cap leans. (in)
 *
 * @return
 *   The place in the rim's plane.
 **/
vec2 flatOf( vec2 q, vec2 nod )
{
    float s = dot( nod, nod ), c = sqrt( 1.0 - s );
    return q + nod * dot( nod, q ) * ( 1.0 / c - 1.0 ) / max( s, 1e-5 );
}

/**  A cap's outline, a little out of round.
 *
 * @param q    The place from its middle. (in)
 * @param who  Its number. (in)
 *
 * @return
 *   The reach in this direction, the mean being 1.
 **/
float roundOf( vec2 q, float who )
{
    float a = atan( q.y, q.x ) + Tau * who;
    return 1.0 - 0.045 + 0.030 * sin( 3.0 * a ) + 0.018 * sin( 5.0 * a + 9.0 * who );
}

/**  A palette's colour made fit for a large area: a pale one grows deeper and fuller, the others stay as they are.
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The colour for an area.
 **/
vec3 fullOf( vec3 c )
{
    return c
           * mix( vec3( 1.0 ), 0.86 * c / max( max( c.r, max( c.g, c.b ) ), 0.01 ),
                  smoothstep( 0.50, 0.85, luma( c ) ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float scale = mix( 1.90, 2.45, sizeP ), px = scale / resolution.y;
    vec2  p = screenP() * scale + 8.0 + 40.0 * startSeed.xy, b_q = vec2( 9.0 ), go, nod, b_nod = vec2( 0.0 );
    float cell, b_r = 0.0, b_who = 0.0, b_open = 0.0, b_cell = 1.0, R, who, open;
    int   depth = 3;
    for ( int l = 0; l < 3; ++l )
    {
        go = driftOf( l, cell );
        vec2 P = ( p - go ) / cell, base = floor( P );
        for ( int j = -1; j <= 1; ++j )
            for ( int i = -1; i <= 1; ++i )
            {
                vec2 q = P - capAt( l, base + vec2( i, j ), R, who, open, nod );
                if ( dot( q, q ) > R * R || who < b_who )
                    continue;
                vec2 f = open < 0.0 ? q : flatOf( q, nod );
                if ( length( f ) < R * ( open < 0.0 ? 1.0 : roundOf( f, who ) ) )
                {
                    b_who = who;
                    b_r = R;
                    b_open = open;
                    b_q = q;
                    b_nod = nod;
                    depth = l;
                    b_cell = cell;
                }
            }
        if ( depth < 3 )
            break;
    }
    float soft = 1.0, foot = 1.0, line = 1.0;
    for ( int l = 0; l < 3; ++l )
    {
        if ( l > depth )
            break;
        go = driftOf( l, cell );
        vec2 P = ( p - go ) / cell, base = floor( P );
        for ( int j = -1; j <= 1; ++j )
            for ( int i = -1; i <= 1; ++i )
            {
                vec2 q = P - capAt( l, base + vec2( i, j ), R, who, open, nod );
                if ( R <= 0.0 || ( l == depth && who <= b_who ) || length( q ) > 1.5 * R )
                    continue;
                vec2 f = open < 0.0 ? q : flatOf( q, nod ), f2 = q + vec2( -0.15, 0.20 ) * R;
                f2 = open < 0.0 ? f2 : flatOf( f2, nod );
                float at = ( length( f ) - R * ( open < 0.0 ? 1.0 : roundOf( f, who ) ) ) * cell,
                      over = length( f2 ) / R - 0.96;
                soft = min( soft, mix( 0.44, 1.0, smoothstep( -0.10, 0.14, over ) ) );
                foot = min( foot, 0.48 + 0.52 * smoothstep( 0.0, 0.07 * R * cell + 0.015, at ) );
                line *= smoothstep( -0.5 * px, 1.5 * px, at );
            }
    }
    float dark = soft * foot * line;
    vec3  T0 = palOf( 0.0 ), T1 = fullOf( palOf( 1.0 ) ), T2 = fullOf( palOf( 2.0 ) ), T3 = fullOf( palOf( 3.0 ) ),
          T4 = palOf( 4.0 );
    if ( depth == 3 )
    {
        matFinish( mix( T0, T1, 0.75 ) * max( dark, 0.6 ) );
        return;
    }
    // from here on in units of the cap's radius
    float q1 = px / ( b_r * b_cell ), kind = fract( b_who * 7.0 ), shade = 1.0, gloss = 0.35, on;
    vec2  Q = b_q / b_r, slope;
    vec3  skin = kind < 0.44 ? T1 : kind < 0.80 ? mix( T2, T1, 0.10 )
                                                : T3,
          other = kind < 0.44 ? T2 : kind < 0.80 ? T1
                                                 : T4,
          col, lit;
    if ( b_open < 0.0 )
    {
        // from above: a parasol that nods too, its crown smooth and of the other hue, its slopes in round flutes to the
        // hem
        float r = length( Q ), z = sqrt( max( 1.0 - r * r, 0.0 ) ), lean = sqrt( 1.0 - 0.49 * dot( b_nod, b_nod ) ),
              aw = acos( clamp( dot( vec3( Q, z ), vec3( 0.7 * b_nod, lean ) ), -1.0, 1.0 ) ) / 1.5707963;
        vec2  axis = Q - 0.7 * b_nod * z, ea = normalize( axis + 1e-5 ), ta = vec2( -ea.y, ea.x );
        float many = depth == 2 ? 16.0 : 24.0, x = fract( atan( axis.y, axis.x ) * many / Tau + b_who ) * 2.0 - 1.0,
              aa = q1 / max( z, 0.2 );
        float crown = 0.40 + 0.035 * ( 1.0 - x * x ), out1 = smoothstep( crown - aa, crown + aa, aw ),
              wide = smoothstep( 4.0, 10.0, Tau / many * max( r, 0.3 ) / q1 );
        col = mix( mix( kind < 0.80 ? other : T1, T4, 0.12 ),
                   mix( skin, mix( skin, T0, 0.45 ), wide * smoothstep( 0.45, 1.0, abs( x ) ) ), out1 );
        slope = -Q / sqrt( max( 1.0 - 0.95 * r * r, 0.045 ) ) * 0.92
                - ta * x / sqrt( max( 1.0 - 0.88 * x * x, 0.12 ) ) * 0.75 * out1 * wide;
        lit = matGloss( matGrain( col, 0.5 + 0.35 * axis + b_who, 3.5, 0.18 ), matNormal( slope ), 0.34 );
        lit *= ( 1.0 - 0.60 * wide * out1 * smoothstep( 0.70, 0.97, abs( x ) ) )
               * mix( 1.0, 0.55, smoothstep( 0.05, 0.0, abs( aw - crown - 0.02 ) ) * out1 )
               * mix( 0.62, 1.0, smoothstep( 0.0, 0.40, z ) ) * smoothstep( 0.0, 2.0 * q1, 1.0 - r ) * dark;
        matFinish( 1.45 * lit );
        return;
    }
    // from below: which spot of the hollow is seen here
    vec2  flat0 = flatOf( Q, b_nod ), W = flat0;
    float rim0 = roundOf( flat0, b_who ), x0 = length( flat0 ) / rim0;
    for ( int i = 0; i < 4; ++i )
        W = flatOf( Q + b_nod * Bowl * max( 1.0 - dot( W, W ), 0.0 ), b_nod );
    float r = max( length( W ), 1e-4 ), th = atan( W.y, W.x ), twist = th + Tau * b_who;
    vec2  er = W / r, et = vec2( -er.y, er.x ), lamp_w = flatOf( vec2( -0.6, 0.8 ), b_nod );
    slope = er * 1.05 * r - b_nod; // the hollow rises to its rim, and the whole cap leans
    vec2 base = slope;
    // the gills in three generations
    float n0 = depth == 2 ? 8.0 : 11.0 + floor( 6.0 * manyP + 4.0 * fract( b_who * 17.0 ) ), many = 4.0 * n0,
          sway = 0.45 * sin( 3.0 * th - 0.7 * sceneTime - 0.3 * audioAdvance + 9.0 * b_who ) * r;
    float F = th * many / Tau + many * 0.020 * sin( 4.5 * r + 9.0 * b_who ) + sway, pitch = Tau * r / many;
    float p2 = smoothstep( 0.34, 0.48, r ), p3 = depth == 2 ? 0.0 : smoothstep( 0.56, 0.70, r );
    float d1 = 4.0 * ( fract( 0.25 * F + 0.5 ) - 0.5 ), d2 = 4.0 * ( fract( 0.25 * F ) - 0.5 ),
          d3 = 2.0 * ( fract( 0.5 * F ) - 0.5 );
    float cut = 0.80 + 0.35 * clamp( audioBassSlow, 0.0, 1.0 ), big = smoothstep( 2.0, 6.0, pitch / q1 ), a = 9.0,
          sg = 1.0, crest = 0.0, deep = 0.0, bank = 0.0;
    // each generation is the whole relief once more, with the new gills in it; the old relief passes over into the new
    // one, so a new gill rises out of the valley's floor and has no cut beginning
    for ( int k = 0; k < 3; ++k )
    {
        float dk = k == 0 ? d1 : k == 1 ? d2
                                        : d3,
              born = k == 0 ? 1.0 : k == 1 ? p2
                                           : p3,
              room = k == 0 ? 2.0 : k == 1 ? 1.0
                                           : 0.5,
              hi = 1.0;
        if ( abs( dk ) < a )
        {
            a = abs( dk );
            sg = dk < 0.0 ? -1.0 : 1.0;
            hi = born;
        }
        float thick = min( 0.0135, 0.24 * pitch ) * mix( 0.35, 1.0, hi ), way = a * pitch,
              t1 = smoothstep( thick + q1, thick - q1, way ),
              d0 = clamp( ( way - thick ) / max( room * pitch - thick, 1e-4 ), 0.0, 1.0 );
        crest = mix( crest, t1, born );
        deep = mix( deep, d0, born );
        bank = mix( bank, sg * ( 1.0 - t1 ) * ( 1.0 - 0.75 * d0 ), born );
    }
    vec3 flesh = kind < 0.44 ? mix( T2, T4, 0.40 ) : kind < 0.80 ? mix( T4, T2, 0.30 )
                                                                 : mix( T4, T3, 0.25 ),
         low = kind < 0.44 ? mix( T0, T1, 0.80 ) : kind < 0.80 ? mix( T0, T1, 0.75 )
                                                               : mix( T0, T1, 0.8 );
    col = mix( mix( flesh, low, 0.30 + 0.70 * smoothstep( 0.0, 0.50, deep ) ), mix( flesh, T4, 0.28 ), crest );
    slope += et * bank * cut * 1.25 * big;
    shade *= mix( 1.0, 0.46 + 0.54 * pow( 1.0 - deep, 1.2 ), ( 1.0 - crest ) * min( cut, 1.0 ) * mix( 0.5, 1.0, big ) );
    shade *= mix( 0.62, 1.0, smoothstep( 0.10, 0.45, r ) );
    // the wall that turns away from the lamp lies in the hollow's own shade
    shade *= mix( 0.70, 1.0, smoothstep( -0.9, 0.3, dot( W, -lamp_w ) ) );
    // the skin of silk: pleats that twist while it draws back into the hollow, a waved hem
    float folds = 15.0, tw = folds * ( twist + 0.9 * b_open * ( 1.0 - r ) ), sc = cos( tw ),
          rv = mix( 0.955, 0.36 - 0.07 * clamp( audioSwell, 0.0, 1.0 ), b_open )
                   * ( 1.0 + mix( 0.010, 0.080, b_open ) * sc )
               + 0.02 * sin( 5.0 * th + 20.0 * b_who ) * b_open;
    float under = smoothstep( 0.02, 0.10, b_open ), rs = length( W + lamp_w * mix( 0.05, 0.11, b_open ) );
    shade *= mix( 1.0, 0.42 + 0.58 * smoothstep( -0.03, 0.10, rs - rv ), 1.0 );
    on = smoothstep( q1, -q1, r - rv );
    float hem = smoothstep( 0.052 + q1, 0.052 - q1, rv - r ), f = r / max( rv, 1e-3 );
    vec3  veil = mix( mix( skin, T4, 0.12 * smoothstep( -0.2, 1.0, sc ) ), mix( T4, other, 0.12 ), hem * under );
    veil = mix( veil, mix( skin, T0, 0.40 ), smoothstep( 0.25, -0.95, sc ) * 0.75 * ( 1.0 - hem * under ) );
    vec2 pleat = -er * ( 0.25 + 0.8 * smoothstep( 0.86, 1.0, f ) ) + et * 0.95 * sin( tw ) * smoothstep( 0.08, 0.5, f );
    col = mix( col, veil, on );
    gloss = mix( gloss, 0.36, on );
    slope = mix( slope, 0.5 * base + pleat, on );
    shade = mix( shade * ( 0.6 + 0.4 * smoothstep( 0.0, 3.0 * q1, r - rv ) ),
                 mix( 0.70, 1.0, smoothstep( 0.05, 0.45, f ) )
                     * mix( 1.0, 0.7 + 0.3 * smoothstep( 0.0, 0.02, abs( rv - r - 0.052 ) ), under ),
                 on );
    // the knot into which the pleats run: smooth, round, a little out of the hollow
    float kn = 0.155;
    vec2  K = ( Q - b_nod * ( -0.40 * Bowl ) ) / kn, ks = K + vec2( -0.45, 0.60 );
    float kd = length( K );
    shade *= 0.45 + 0.55 * smoothstep( 0.55, 1.45, length( ks ) );
    on = smoothstep( 1.0 + q1 / kn, 1.0 - q1 / kn, kd );
    col = mix( col, mix( other, T4, 0.12 ), on );
    gloss = mix( gloss, 0.08, on );
    shade = mix( shade, 1.0, on );
    slope = mix( slope, -K * 0.95 / sqrt( max( 1.0 - 0.90 * min( kd * kd, 1.0 ), 0.09 ) ), on );
    // the rolled margin
    float in1 = smoothstep( 0.915 - q1, 0.915 + q1, x0 ), y = clamp( ( x0 - 0.915 ) / 0.085, 0.0, 1.0 ) * 2.0 - 1.0;
    vec2  e0 = normalize( flat0 + 1e-6 );
    shade = mix( shade * ( 0.50 + 0.50 * smoothstep( 0.0, 0.06, 0.915 - x0 ) ), 1.0, in1 );
    col = mix( col, mix( skin, T4, 0.06 ), in1 );
    slope = mix( slope, -e0 * 1.2 * y / sqrt( max( 1.0 - 0.85 * y * y, 0.1 ) ) - 0.6 * b_nod, in1 );
    gloss = mix( gloss, 0.12, in1 );
    col = matGrain( col, 0.5 + 0.3 * W + b_who, 3.5, 0.20 );
    lit = matGloss( col, matNormal( slope ), gloss ) * shade;
    lit *= dark * smoothstep( 0.0, 2.0 * q1, rim0 - length( flat0 ) )
           * ( 0.40 + 0.60 * smoothstep( 0.0, 3.0 * q1, abs( x0 - 0.915 ) ) );
    matFinish( 1.50 * lit );
}
