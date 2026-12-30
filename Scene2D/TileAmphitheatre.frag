#version 330 core
/*****************************************************************************\
 *                              TileAmphitheatre.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Three stairs of glazed tiles, tread and riser, wind side by side down into each of three wells, one of them
 *  twice as steep as the others; where the wells meet, the steps of the one become those of the other.
 *
 *  The steps themselves are on their way: they come up as broad as the picture, part at the saddles and go down on
 *  all sides.
 *
 *  Why it works: the logarithms of the distances to all wells, added, are the depth, and their angles, added, are
 *  the way round;
 *  both are the halves of one analytic function, so every tile keeps its right angles, whether it lies far out, at
 *  the
 *  saddle or deep down.  The two are leant against each other by so much that a step has come down by just three
 *  when it has
 *  gone round a well once, and so it meets its own colour again.  Each tile is laid by hand: its tilt and its tone
 *  are its own
 *  and travel with it.
 *
 *  The music: the beats' energy sends the steps down (integrated); the swell makes the risers taller; the slow bass
 *  rounds the
 *  edges.
 *
 *  Knobs: tilesP how many tiles to a round, apartP how far apart the wells lie, stepP how deep the treads are,
 *  schemeP the palette.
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

uniform float tilesP;  ///< Tiles knob, 0..1.
uniform float apartP;  ///< Apart knob, 0..1.
uniform float stepP;   ///< Step knob, 0..1.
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
const float  Tau = 6.2831853; ///< A turn.

/**  One over a complex number.
 *
 * @param a  The number. (in)
 *
 * @return
 *   Its inverse.
 **/
vec2 cinv( vec2 a )
{
    return vec2( a.x, -a.y ) / max( dot( a, a ), 1e-9 );
}

/**  A clean glaze: the colour in the lamp's light, its shade in the colour of the neighbours, a broad sheen and one
 * crisp glint.
 *
 * @param base   The colour. (in)
 * @param n      The normal. (in)
 * @param amb    What the neighbours throw back into the shade. (in)
 * @param shine  How much of the glint. (in)
 *
 * @return
 *   The lit colour.
 **/
vec3 glazeOf( vec3 base, vec3 n, vec3 amb, float shine )
{
    const vec3 L = vec3( -0.4240, 0.5653, 0.7067 ), Half = vec3( -0.2295, 0.3060, 0.9240 );
    float      dif = max( dot( n, L ), 0.0 ), h = max( dot( n, Half ), 0.0 ), rim = 1.0 - clamp( n.z, 0.0, 1.0 );
    return base * mix( 0.46 * amb, vec3( 1.30 ), dif )
           + shine * vec3( 1.0, 0.98, 0.94 ) * ( 0.62 * smoothstep( 0.9930, 0.9975, h ) + 0.13 * pow( h, 14.0 ) )
           + 0.16 * amb * rim * rim;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float px = 1.0 / resolution.y, t = 0.17 * sceneTime + 0.32 * audioAdvance;
    float seat = Tau * startSeed.x + 0.033 * sceneTime,
          apart = mix( 0.32, 0.46, apartP ) * ( 1.0 + 0.12 * sin( 0.047 * sceneTime + Tau * startSeed.y ) );
    vec2  P = screenP() - 0.07 * vec2( sin( 0.039 * sceneTime ), cos( 0.031 * sceneTime ) ),
          arm = vec2( 1.35, 0.78 ) * apart;
    vec2  a = P - 0.86 * arm * vec2( cos( seat ), sin( seat ) ),
          b = P - 1.10 * arm * vec2( cos( seat + 2.35 ), sin( seat + 2.35 ) ),
          c = P - 1.42 * arm * vec2( cos( seat + 4.15 ), sin( seat + 4.15 ) );
    vec2  g = 2.0 * cinv( a ) + cinv( b ) + cinv( c );
    float la = max( length( a ), 1e-4 ), lb = max( length( b ), 1e-4 ), lc = max( length( c ), 1e-4 ),
          rate = max( length( g ), 1e-3 );
    vec2  gu = vec2( g.x, -g.y ) / rate, gv = vec2( g.y, g.x ) / rate; // outward and round, length 1
    float many = floor( mix( 5.0, 8.99, tilesP ) ) * 2.0, per = many / Tau, deep = per * mix( 0.55, 0.85, stepP );
    // half a round's tiles go round a simple well, all of them round the steep one; once round a simple well a step has
    // come down by three, so three stairs wind into it (closed rings look like eyes)
    float lean = ( startSeed.z < 0.5 ? 3.0 : -3.0 ) / ( Tau * deep ), long1 = sqrt( 1.0 + lean * lean );
    float L = 2.0 * log( la ) + log( lb ) + log( lc ), O = 2.0 * atan( a.y, a.x ) + atan( b.y, b.x ) + atan( c.y, c.x );
    float U = ( L + lean * O ) * deep + t + 200.0, V = ( O - lean * L ) * per * 0.5 + 400.0 * many;
    vec2  gw = ( gu + lean * gv ) / long1;
    gv = ( gv - lean * gu ) / long1;
    gu = gw;
    float lu = deep * rate * long1, lv = per * 0.5 * rate * long1, n = floor( U ), f = U - n;
    float rise = mix( 0.34, 0.46, clamp( audioSwell, 0.0, 1.0 ) ),
          nose = mix( 0.10, 0.16, clamp( audioBassSlow, 0.0, 1.0 ) );
    bool  wall = f < rise;
    float shift = wall ? 0.0 : 0.5, w = V + shift, iv = floor( w ), x = w - iv - 0.5,
          own1 = n - ( lean > 0.0 ? 3.0 : -3.0 ) * floor( iv / ( many * 0.5 ) ),
          who = hash21( vec2( mod( iv, many * 0.5 ), mod( own1, 210.0 ) + ( wall ? 300.0 : 0.0 ) ) );
    float y = wall ? f / rise - 0.5 : ( f - rise ) / ( 1.0 - rise ) - 0.5, ly = lu / ( wall ? rise : 1.0 - rise );
    float dx = ( 0.5 - abs( x ) ) / lv, dy = ( 0.5 - abs( y ) ) / ly, side = min( 1.0 / lv, 1.0 / ly ),
          seen = smoothstep( 6.0 * px, 18.0 * px, side );
    float row = mod( n, 3.0 );
    vec3  T1 = palOf( 1.0 ), T2 = palOf( 2.0 ), T3 = palOf( 3.0 ), T4 = mix( palOf( 4.0 ), palOf( 3.0 ), 0.16 ) * 0.90,
          T0 = palOf( 0.0 );
    vec3  amb = T1 + T2 + 0.4 * T3 + 0.08; // the dusk is never grey: the glazes light one another
    amb /= max( amb.r, max( amb.g, amb.b ) );
    vec3 tread = row < 0.5 ? T1 : row < 1.5 ? T2
                                            : mix( T1, T0, 0.45 ),
         riser = row < 0.5 ? T4 : row < 1.5 ? mix( T1, T0, 0.25 )
                                            : mix( T2, T0, 0.20 );
    vec3 base = wall ? riser : tread;
    // laid by hand: every tile leans a little and has its own tone; its face is not quite even
    vec2  own = ( vec2( who, fract( who * 57.31 ) ) - 0.5 ) * 0.16 * seen,
          wave = 0.018 * seen * vec2( sin( 5.0 * x + 6.0 * who + 3.0 * y ), cos( 4.3 * y + 9.0 * who - 2.0 * x ) );
    float tone = mix( 1.0, 0.80 + 0.42 * fract( who * 91.7 ), seen );
    float edge = min( 0.10 * side, 0.030 );
    vec2  s = own.x * gv + own.y * gu + wave.x * gv + wave.y * gu;
    s -= sign( x ) * gv * matRound( dx, edge ) * 0.7
         + sign( y ) * gu * matRound( dy, edge ) * 0.7 * ( wall && y > 0.0 ? 0.0 : 1.0 );
    if ( wall )
    {
        // a raised lozenge with a hollow round it
        float q = 0.36 - abs( x ) * 0.80 - abs( y ) * 0.62, u1 = min( 1.0 / lv, 1.0 / ly );
        vec2  o = normalize( vec2( sign( x ) * 0.80 * lv, sign( y ) * 0.62 * ly ) + 1e-5 );
        float in1 = smoothstep( -px / u1, px / u1, q ) * seen;
        vec2  lift = -( gv * o.x + gu * o.y ) * ( 0.9 - 0.8 * smoothstep( 0.10, 0.13, q ) ) * in1;
        s = mix( s, own.x * gv + own.y * gu, in1 ) + lift;
        base = mix( base, row < 0.5 ? T2 : row < 1.5 ? T3
                                                     : T4,
                    in1 );
        base *= mix( 1.0, 0.45 + 0.55 * smoothstep( 0.0, 0.05, abs( q ) ), seen );
        s += gu * 1.25; // the wall falls toward the well
    }
    else
    {
        // the nose bends down into the riser
        float q = clamp( 1.0 - ( y + 0.5 ) / nose, 0.0, 1.0 );
        s += gu * ( 1.5 * q * q - 0.85 * y ); // the tread is arched
        float line = abs( abs( y - 0.06 ) - 0.26 ) - 0.022, pl = px * ly;
        base = mix( base, T4,
                    smoothstep( pl, -pl, line ) * seen
                        * ( row < 1.5 ? 1.0 : smoothstep( 0.16, 0.34, side ) ) ); // the plain stair only where a tile
                                                                                  // is large
    }
    // where four stairs meet the ground is level
    float level = 1.0 - smoothstep( 0.0, 4.5, 1.0 / side ); // grows evenly with the nearness of the still point, so
                                                            // that no dimple stands there
    s *= 1.0 - level;
    // pale tiles take their shade from the main colour alone: two hues at once would make it grey
    float light1 = smoothstep( 0.45, 0.80,
                               min( base.r, min( base.g, base.b ) ) / max( base.r, max( base.g, base.b ) ) );
    amb = mix( amb, 1.15 * mix( T1 / max( T1.r, max( T1.g, T1.b ) ), vec3( 1.0 ), 0.32 ), light1 );
    vec3 col = glazeOf( base * tone, matNormal( s ), amb, pow( 1.0 - level, 3.0 ) );
    // joints, the shade under the next step and the lamp's side
    col *= mix( 1.0, 0.25 + 0.75 * smoothstep( 0.0, 1.0, min( dx, dy ) / max( 0.020 * side, 1.3 * px ) ), seen );
    float away = clamp( dot( gu, vec2( -0.6, 0.8 ) ), 0.0, 1.0 ); // here the wall outside keeps the light off
    float lit = wall ? mix( 0.50, 1.0, smoothstep( -0.5, 0.0, y ) ) * ( 1.0 - 0.30 * away )
                     : mix( 1.0 - 0.72 * away, 1.0, smoothstep( 0.0, 0.25 + 0.55 * away, 0.5 - y ) )
                           * mix( 0.55, 1.0, smoothstep( 0.0, 0.16, 0.5 - y ) );
    lit = mix( lit, 1.0, 0.45 * level );
    col *= mix( amb * lit * 1.15, vec3( lit ), lit );
    // the wells lose themselves in their own colour, not in black
    float m = min( la, min( lb, lc ) );
    vec3  mean = 0.24 * ( T1 + T2 ) + 0.06 * T3;
    col = mix( col, mean, smoothstep( 6.0 * px, 2.2 * px, side ) );
    col *= mix( 0.55 * amb * 0.6, vec3( 1.0 ), smoothstep( -0.01, 0.13, m ) );
    matFinish( 1.10 * col );
}
