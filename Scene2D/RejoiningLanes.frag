#version 330 core
/*****************************************************************************\
 *                              RejoiningLanes.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Large and small turntables touch each other in one great whirl, from grains round its eye to wheels as large as
 *  half the picture, and carry thick twisted cords, bedded in golden troughs, from one to the next; a wave turns
 *  them by quarters, one after another, and each time all the cords meet again under golden clasps, joined into new
 *  roads.
 *
 *  Why it works: the discs sit in a square lattice, large and small by turns, and touch in exactly four places
 *  each.  A
 *  bent cord's middle line is a piece of a circle about the corner between two such places, so it comes out square
 *  to the rim
 *  at both, and a quarter turn brings four ends back to four places.  There are three kinds of table: two bends
 *  side by side,
 *  two S-bends of which one bridges the other, four arms of a whirl that run into a dome.  Every cord ends in a
 *  golden cap, so
 *  that it is whole while its table turns.  The logarithm rolls the lattice up, for a turn round the middle is a
 *  step
 *  from a table to one of its own kind; so everything may grow for ever, and every table is of another size.
 *  Cords, petals, pearls and stones have the slope of round bodies and throw their shadow
 *  into the dished tables.
 *
 *  The music: the beats' energy turns the tables and lets the whirl grow (integrated); the swell lets the cords
 *  arch higher over the dishes; the
 *  slow bass swells the stones.
 *
 *  Knobs: sizeP how many to a round; mixP how much larger the large tables are; waveP which way the wave runs;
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

uniform float sizeP;   ///< Size knob, 0..1.
uniform float mixP;    ///< Mix knob, 0..1.
uniform float waveP;   ///< Wave knob.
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

uniform vec3 startSeed;                   ///< Three random numbers of this appearance.
const vec2   Lamp2 = vec2( -0.60, 0.80 ); ///< Toward the lamp, in the picture.
const float  Pi = 3.14159265;             ///< Pi.
const float  Tube = 0.122;                ///< Half the breadth of a cord.
const float  Wire = 0.024;                ///< Half the breadth of the fillets beside it.
const float  Off = 0.158;                 ///< From the cord's middle to a fillet's.
const float  Lay = 0.150;                 ///< From strand to strand along a cord.
vec2         gRadii;                      ///< The large tables' radius and the small ones'.
float        gOver;                       ///< The distance to the bridging road's middle line.
vec2         gStep; ///< From a table to the one that is itself after a round, in tables; an odd and an odd number.

/**  Gold that stays gold whatever the room's colour is: only the room's brightness, and the lamp's own light on it.
 *
 * @param n      The normal. (in)
 * @param rough  0 polished, 1 brushed. (in)
 *
 * @return
 *   The lit colour, amber in the shade.
 **/
vec3 ore( vec3 n, float rough )
{
    float dif = max( dot( n, normalize( vec3( -0.45, 0.6, 0.75 ) ) ), 0.0 );
    float m = 0.66 * luma( matMetal( vec3( 1.0 ), n, rough ) ) + 0.05 + 0.44 * dif * dif;
    return mix( vec3( 0.90, 0.53, 0.18 ), vec3( 1.0, 0.79, 0.40 ), smoothstep( 0.05, 0.42, m ) ) * m * 1.08;
}

/**  The accent for cords and stones: a pale one gets its own hue back, or the cords would be white on white.
 *
 * @return
 *   The colour.
 **/
vec3 accent()
{
    vec3  c = palOf( 3.0 );
    float l = luma( c ), top = max( c.r, max( c.g, c.b ) ),
          k = smoothstep( 0.45, 0.25, ( top - min( c.r, min( c.g, c.b ) ) ) / max( top, 1e-3 ) )
              * smoothstep( 0.50, 0.78, l );
    return max( mix( vec3( l ), c, 1.0 + 2.2 * k ), 0.0 ) * mix( 1.0, 0.72, k );
}

/**  The map that rolls the lattice up to one whirl: a turn round the middle is a step from a table to one of its own
 * kind.
 *
 * @param z     The place from the whirl's middle. (in)
 * @param flow  How far everything has grown. (in)
 * @param der   The derivative, a complex number. (out)
 *
 * @return
 *   The place among the tables.
 **/
vec2 whirlMap( vec2 z, float flow, out vec2 der )
{
    float rr = max( dot( z, z ), 1e-8 ), u = 0.5 * log( rr ) - flow, v = atan( z.y, z.x );
    vec2  c = vec2( gStep.y, -gStep.x ) * 0.31830989;
    der = vec2( c.x * z.x + c.y * z.y, c.y * z.x - c.x * z.y ) / rr;
    return vec2( c.x * u - c.y * v, c.x * v + c.y * u );
}

/**  A road that runs from the left to the right through a table in a bow and a counter-bow.
 *
 * @param q     The place from the table's middle. (in)
 * @param R     The table's radius. (in)
 * @param side  The way across the road. (out)
 *
 * @return
 *   The signed distance from its middle line.
 **/
float bowAt( vec2 q, float R, out vec2 side )
{
    float t = clamp( q.x / R, -1.0, 1.0 ), s = sin( Pi * t ), u = 1.0 - t * t,
          dy = 0.25 * ( Pi * cos( Pi * t ) * u - 2.0 * t * s );
    side = vec2( -dy, 1.0 ) / sqrt( 1.0 + dy * dy );
    return ( q.y - 0.25 * R * s * u ) * side.y;
}

/**  The road at a place on a table.
 *
 * @param q     The place from the table's middle, turned with it. (in)
 * @param R     The table's radius. (in)
 * @param kind  0 two bends pass the middle, 1 one S-bend bridges another, 2 four arms of a whirl run into the
 *              middle. (in)
 * @param side  The way across the road. (out)
 * @param on    The way along it, in which run grows. (out)
 * @param run   How far along the road the place is. (out)
 * @param mid   0 at the table's rim, 1 half way along the road. (out)
 * @param low   1 on the bridged road, 0 elsewhere. (out)
 *
 * @return
 *   The signed distance from the road's middle line.
 **/
float roadAt( vec2 q, float R, int kind, out vec2 side, out vec2 on, out float run, out float mid, out float low )
{
    low = 0.0;
    gOver = 1e3;
    if ( kind == 1 )
    {
        vec2  s2;
        float e1 = bowAt( q, R, side ), e2 = bowAt( vec2( q.y, -q.x ), R, s2 );
        bool  top = abs( e1 ) < Off + Wire + 0.010;
        gOver = abs( e1 );
        if ( !top )
        {
            side = vec2( -s2.y, s2.x );
            low = 1.0;
        }
        on = vec2( side.y, -side.x );
        run = top ? q.x : q.y;
        mid = 1.0 - abs( run ) / R;
        return top ? e1 : e2;
    }
    float r = max( length( q ), 1e-3 );
    if ( kind == 2 )
    {
        float u = max( 1.0 - r / R, 0.0 ), an = 1.05 * u * u, ca = cos( an ), sa = sin( an );
        vec2  p = vec2( ca * q.x - sa * q.y, sa * q.x + ca * q.y ),
              n0 = abs( p.x ) > abs( p.y ) ? vec2( 0.0, 1.0 ) : vec2( 1.0, 0.0 );
        vec2  g = vec2( ca * n0.x + sa * n0.y, ca * n0.y - sa * n0.x )
                  - 2.10 * u / R * dot( vec2( -p.y, p.x ), n0 ) * q / r;
        float l = length( g );
        side = g / l;
        on = vec2( side.y, -side.x );
        if ( dot( on, q ) < 0.0 )
            on = -on;
        run = r;
        mid = 1.0 - r / R;
        return dot( p, n0 ) / l;
    }
    vec2  c = vec2( q.x + q.y > 0.0 ? R : -R ), w = q - c;
    float l = max( length( w ), 1e-3 ), sn = dot( w, vec2( -c.y, c.x ) ) / ( l * R * 1.41421356 );
    side = w / l;
    on = vec2( w.y, -w.x ) / l;
    run = R * asin( clamp( sn, -1.0, 1.0 ) );
    mid = clamp( 1.0 - abs( sn ) * 1.41421356, 0.0, 1.0 );
    return l - R;
}

/**  A quarter turn after another, with a rest between.
 *
 * @param num   The table's number round the whirl. (in)
 * @param time  The turning's clock. (in)
 *
 * @return
 *   An angle.
 **/
float turnOf( float num, float time )
{
    // neighbours differ by the two steps in num: with this share the wave runs along the arms
    float late = num * mix( 0.186, 0.214, waveP ),
          u = time - ( late - floor( late ) ) - 0.16 * hash11( num - 512.0 * floor( num / 512.0 ) + 11.0 );
    float k = floor( u ), f = clamp( ( u - k ) / 0.72, 0.0, 1.0 );
    k -= 4.0 * floor( 0.25 * k );
    return 1.57079633 * ( k + f * f * f * ( f * ( 6.0 * f - 15.0 ) + 10.0 ) );
}

/**  A round body's lit colour by its place across.
 *
 * @param base  Its colour. (in)
 * @param at    The place across it, -1..1 in both ways. (in)
 *
 * @return
 *   The colour.
 **/
vec3 stoneOf( vec3 base, vec2 at )
{
    return matGloss( base, normalize( vec3( 1.02 * at, sqrt( max( 1.05 - dot( at, at ), 0.05 ) ) ) ), 0.05 );
}

/**  The same body too small for the room's light: only its colour, its shade and one small light, so that a crowd of
 * them stays clean.
 *
 * @param base  Its colour. (in)
 * @param at    The place across it, -1..1 in both ways. (in)
 *
 * @return
 *   The colour.
 **/
vec3 pelletOf( vec3 base, vec2 at )
{
    vec3  n = normalize( vec3( 1.02 * at, sqrt( max( 1.05 - dot( at, at ), 0.05 ) ) ) );
    float dif = max( dot( n, normalize( vec3( -0.45, 0.6, 0.75 ) ) ), 0.0 );
    return base * ( 0.34 + 0.86 * dif ) + 0.35 * pow( dif, 24.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec3  acc = accent();
    float tilt = -0.022 * sceneTime + 6.28 * startSeed.x, time = 0.150 * sceneTime + 0.165 * audioAdvance,
          at = 0.027 * sceneTime + 6.28 * startSeed.y;
    gStep = sizeP < 0.5 ? vec2( 7.0, 5.0 ) : vec2( 9.0, 5.0 );
    // everything wells up out of one middle, which wanders slowly, and grows
    float flow = 0.040 * sceneTime + 0.046 * audioAdvance + 9.0 * startSeed.z;
    vec2  der, z = screenP() - vec2( 0.36 * cos( at ), 0.15 * sin( 1.3 * at ) ),
               p = whirlMap( rot2( tilt ) * z, flow, der );
    float mag = length( der ), px = 0.75 * mag / resolution.y, far1 = length( z );
    vec2  dn = der / mag;
    mat2  turn = mat2( dn.x, dn.y, -dn.y, dn.x ) * rot2( tilt ), back = transpose( turn );
    vec2  lamp = turn * Lamp2;
    gRadii = vec2( 1.0, 1.0 ) + mix( 0.16, 0.34, mixP ) * vec2( 1.0, -1.0 );
    // the table here
    vec2  id = floor( 0.5 * p + 0.5 ), best = id;
    float d0 = 1e3, odd = 0.0, shade0 = 1e3;
    for ( int k = 0; k < 5; ++k )
    {
        vec2  c = id + ( k == 0 ? vec2( 0.0 ) : k == 1 ? vec2( 1.0, 0.0 )
                                            : k == 2   ? vec2( -1.0, 0.0 )
                                            : k == 3   ? vec2( 0.0, 1.0 )
                                                       : vec2( 0.0, -1.0 ) );
        float o = c.x + c.y - 2.0 * floor( 0.5 * ( c.x + c.y ) ), R1 = o < 0.5 ? gRadii.x : gRadii.y,
              d = length( p - 2.0 * c ) - R1;
        if ( d < d0 )
        {
            d0 = d;
            best = c;
            odd = o;
        }
        shade0 = min( shade0, length( p + 0.13 * lamp - 2.0 * c ) - R1 );
    }
    float R = odd < 0.5 ? gRadii.x : gRadii.y, num = gStep.y * best.x - gStep.x * best.y,
          who = hash11( num - 512.0 * floor( num / 512.0 ) + 7.0 ), a = turnOf( num, time );
    vec2  q0 = p - 2.0 * best;
    mat2  spin = rot2( a ), unspin = rot2( -a );
    vec2  q = spin * q0, er = q0 / max( length( q0 ), 1e-3 ), side, side2;
    float r = length( q ), x = r / R;
    int   kind = odd < 0.5    ? ( who < 0.34 ? 2 : who < 0.58 ? 1
                                                              : 0 )
                 : who < 0.40 ? 1
                              : 0;
    bool  hub = kind == 2;
    vec3  main1 = odd < 0.5 ? palOf( 1.0 ) : palOf( 2.0 ), other = odd < 0.5 ? palOf( 2.0 ) : palOf( 1.0 );
    // the dished floor: a wreath of vaulted petals, each hemmed with gold, and a ring of pearls round them
    float sec = odd < 0.5 ? 0.19634954 : 0.26179939,
          whirl = who < 0.30                 ? 0.0
                  : fract( 5.1 * who ) < 0.5 ? 0.9
                                             : -0.9,
          turned = mod( atan( q.y, q.x ) + whirl * ( 1.0 - x ) * ( 1.0 - x ) + sec, 2.0 * sec ) - sec,
          f = abs( turned );
    vec2  uv = 0.5 + vec2( who, fract( 7.3 * who ) ) + 0.21 * r * vec2( cos( f ), sin( f ) ),
          round1 = vec2( -er.y, er.x );
    float t = clamp( ( x - 0.20 ) / 0.60, 0.0, 1.0 ),
          broad = 0.90 * sec * r * sqrt( max( 1.0 - pow( abs( 2.0 * t - 1.0 ), 2.6 ), 0.0 ) ), petal = f * r - broad;
    float in_petal = smoothstep( px, -px, petal ) * smoothstep( 0.0, 4.0 * px, broad ), w0 = turned / sec,
          far = 2.0 * t - 1.0;
    vec3  low = mix( matGrain( mix( main1, palOf( 0.0 ), 0.30 ), uv, 3.0, 0.25 ),
                     matGrain( mix( other, main1, 0.10 ) * ( 0.72 + 0.45 * t ), uv, 3.0, 0.25 ), in_petal );
    low *= 1.0 - 0.45 * smoothstep( 0.05, 0.0, petal ) * ( 1.0 - in_petal ) * smoothstep( 0.0, 0.06, broad );
    vec2  dish = er * 0.75 * smoothstep( 0.35, 1.0, x ),
          vault = -round1 * ( 0.95 * w0 - 0.7 * clamp( turned * r / ( 1.5 * px ), -1.0, 1.0 ) * exp( -f * r * 34.0 ) )
                  - er * 0.75 * far * abs( far );
    vec2  rise = dish + vault * in_petal;
    float thin1 = smoothstep( 0.0, 0.075, broad ), hem_p = abs( petal + 0.004 ) - 0.013 * thin1,
          on_hem = smoothstep( px, -px, hem_p ) * step( 0.02, t ) * step( t, 0.985 ) * thin1;
    vec3  nrm = matNormal( back * rise ), col = matGloss( low, nrm, 0.16 ) * 1.22;
    col = mix(
        col,
        ore( matNormal( back
                        * ( dish - round1 * sign( turned ) * clamp( ( petal + 0.004 ) / 0.013, -1.0, 1.0 ) * 1.2 ) ),
             0.45 ),
        on_hem );
    float many = floor( 6.2831853 * 0.885 * R / 0.118 ),
          ap = ( floor( atan( q.y, q.x ) / 6.2831853 * many ) + 0.5 ) * 6.2831853 / many;
    vec2  bp = q - 0.885 * R * vec2( cos( ap ), sin( ap ) );
    float bl = length( bp ), BR = 0.050;
    col *= mix( 0.40, 1.0, smoothstep( 0.0, 0.05, abs( r - 0.885 * R ) - BR ) );
    vec3 berry = matGloss(
        mod( floor( atan( q.y, q.x ) / 6.2831853 * many ) + 200.0, 4.0 ) < 0.5 ? acc : 0.90 * palOf( 4.0 ),
        matNormal( back * ( unspin * bp ) * -1.15 / sqrt( max( BR * BR - bl * bl, 0.12 * BR * BR ) ) ), 0.12 );
    col = mix( col, berry * ( 0.45 + 0.55 * smoothstep( BR, 0.65 * BR, bl ) ), smoothstep( px, -px, bl - BR ) );
    // the shadows in the dish: of the rim, of the road, of the stone
    float arch = 0.06 + 0.06 * clamp( audioSwell, 0.0, 1.0 ), mid, mid2, below, below2, run, run2;
    vec2  on1, on2;
    float e = roadAt( q, R * 0.999, kind, side, on1, run, mid, below ), over1 = gOver;
    float high = 0.045 + arch * mid * ( 2.0 - mid ) + 0.04 * ( 1.0 - x * x );
    vec2  q1 = spin * ( q0 + lamp * high * 1.25 );
    float e2 = abs( roadAt( q1, R * 0.999, kind, side2, on2, run2, mid2, below2 ) ), soft = 0.03 + 0.35 * high;
    float lit = 1.0
                - 0.72 * ( 1.0 - smoothstep( -soft, soft, e2 - Tube ) )
                      * smoothstep( R + soft, R - soft, length( q1 ) );
    lit *= 1.0 - 0.45 * ( 1.0 - smoothstep( -0.05, 0.05, e2 - Off - Wire ) );
    lit *= 0.40 + 0.60 * smoothstep( -0.05, 0.10, R * 0.97 - length( q0 + lamp * 0.10 ) );
    float gem = hub ? 0.44 : kind == 1 ? 0.001
                         : odd < 0.5   ? 0.245 * R / 1.25
                                       : 0.10;
    gem *= 0.94 + 0.10 * clamp( audioBassSlow, 0.0, 1.0 );
    lit *= 0.35 + 0.65 * smoothstep( -0.05, 0.09, length( q0 + lamp * gem * 0.55 ) - gem - 0.03 );
    col *= lit;
    // the road: a trough between two golden fillets, and in it, sunk to a third, a cord of thick strands
    float on = smoothstep( -px, px, R * 0.985 - r ), ae = abs( e ),
          free = mix( 1.0, smoothstep( 0.0, 0.16, over1 - Off - Wire ), below );
    vec2  across = back * ( unspin * side ), along = back * ( unspin * on1 );
    float w1 = ( ae - Off ) / Wire, w2 = clamp( e / Tube, -1.0, 1.0 ), up = sqrt( max( 1.0 - w2 * w2, 0.0 ) );
    vec3  trough = mix( palOf( 0.0 ), odd < 0.5 ? palOf( 1.0 ) : palOf( 2.0 ), 0.35 ) * 0.55;
    col = mix( col, trough * lit, smoothstep( px, -px, ae - Off ) * on );
    vec3 nw = normalize( vec3( across * sign( e ) * clamp( w1, -1.0, 1.0 ), sqrt( max( 1.05 - w1 * w1, 0.05 ) ) ) );
    col = mix( col, ore( nw, 0.32 ) * mix( 0.35, 1.0, free ), smoothstep( px, -px, abs( ae - Off ) - Wire ) * on );
    // every strand is a round body of its own that climbs over the cord
    float lay = run / Lay + 1.05 * Tube / Lay * asin( w2 ), k2 = 2.0 * fract( 0.5 * lay ),
          seen_l = smoothstep( 0.30, 0.12, px / Lay );
    bool  thick = k2 < 1.32; // a thick strand of the accent, a thin light one
    float fl = thick ? k2 / 0.66 - 1.0 : ( k2 - 1.32 ) / 0.34 - 1.0;
    vec3  s_a = odd < 0.5
                    ? acc
                    : palOf( 1.0 ) * max( 1.0, 0.62 / max( palOf( 1.0 ).r, max( palOf( 1.0 ).g, palOf( 1.0 ).b ) ) ),
          s_b = 0.94 * palOf( 4.0 ), strand = mix( mix( s_a, s_b, 0.34 ), thick ? s_a : s_b, seen_l );
    vec3  nt = normalize( vec3( across * w2, up + 0.10 )
                          + 0.85 * seen_l * fl * ( 0.45 + 0.55 * fl * fl )
                                * ( 0.69 * vec3( along, 0.0 ) + 0.72 * vec3( across * up, -w2 ) ) );
    vec3  tube = ( matGloss( strand, nt, 0.09 ) + 0.05 * strand )
                 * mix( 0.85, 0.42 + 0.58 * smoothstep( 1.0, thick ? 0.78 : 0.58, abs( fl ) ), seen_l );
    // a golden cap closes every end, so that the cord is whole while its table turns
    float end = R * 0.985 - r, cap = smoothstep( px, -px, end - 0.150 );
    tube = mix( tube,
                ore( normalize( vec3( across * w2 - back * er * 0.9 * clamp( ( end - 0.075 ) / 0.075, -1.0, 1.0 ),
                                      up + 0.25 ) ),
                     0.30 ),
                cap );
    tube *= 0.50 + 0.50 * smoothstep( 1.0, 0.70, abs( w2 ) );
    col = mix( col, tube * mix( 0.25, 1.0, free ), smoothstep( px, -px, ae - Tube ) * on );
    // the stone in the middle
    vec2 g = back * q0 / gem;
    vec3 collar = ore( matNormal( -( back * er ) * 2.0 * clamp( ( r - gem ) / 0.036, -1.0, 1.0 ) ), 0.18 );
    if ( kind == 1 )
    {
    }
    else if ( hub || odd < 0.5 )
    {
        // a dome of twisted gores
        float rs = r / gem, gore = atan( q.y, q.x ) * 12.0 / 6.2831853 + ( hub ? 1.5 * rs * rs : 0.0 ),
              gk = floor( gore ), gx = 2.0 * ( gore - gk ) - 1.0;
        vec3  gem_c = hub ? ( mod( gk + 24.0, 2.0 ) < 0.5 ? acc : 0.92 * palOf( 4.0 ) ) : acc;
        if ( hub )
        {
            g += back * ( unspin * vec2( -q.y, q.x ) ) / max( r, 1e-3 ) * 0.45 * gx * smoothstep( 0.1, 0.4, rs );
            gem_c *= 0.50 + 0.50 * smoothstep( 1.0, 0.78, abs( gx ) );
        }
        g *= min( 1.0, 1.0 / max( length( g ), 1e-3 ) );
        col = mix( col, stoneOf( gem_c, g ), smoothstep( px, -px, r - gem ) );
        col = mix( col, collar, smoothstep( px, -px, abs( r - gem ) - 0.036 ) );
    }
    else
        col = mix( col, ore( normalize( vec3( 1.02 * g, sqrt( max( 1.05 - dot( g, g ), 0.05 ) ) ) ), 0.15 ),
                   smoothstep( px, -px, r - gem ) );
    // the rim: a rounded ring
    float rim = ( r - R * 0.965 ) / ( 0.030 * R );
    vec3  ring_c = ore( matNormal( -( back * er ) * 1.6 * clamp( rim, -1.0, 1.0 ) ), 0.25 );
    float ring_on = smoothstep( px, -px, abs( r - R * 0.965 ) - 0.030 * R )
                    * ( 1.0 - smoothstep( px, -px, ae - Off - Wire ) );
    col = mix( col, ring_c, ring_on );
    // between four tables: the bed, and a stud in it
    vec2  c4 = 2.0 * ( floor( 0.5 * p ) + 0.5 ), g4 = p - c4;
    float s4 = 0.115;
    vec2  sn = back * g4 / s4;
    float fill = 0.30 + 0.70 * smoothstep( -0.05, 0.13, shade0 );
    // a cushion with four tips, ribbed toward them
    float as = atan( g4.y, g4.x ), tip = abs( mod( as, 1.57079633 ) - 0.78539816 );
    float ribs = 2.0 * ( fract( tip * 7.6394373 ) - 0.5 ), l4 = max( length( g4 ), 1e-3 );
    vec2  a4 = vec2( -g4.y, g4.x ) / l4 * ( mod( as, 1.57079633 ) < 0.78539816 ? -1.0 : 1.0 );
    vec3  bed = matGloss( matGrain( mix( palOf( 1.0 ), palOf( 2.0 ), 0.12 ) * 0.85, 0.5 + 0.2 * g4, 3.0, 0.15 ),
                          matNormal( back * ( g4 / l4 * -0.5 - a4 * 0.8 * ribs ) ), 0.2 )
                * fill;
    bed *= 0.55 + 0.45 * smoothstep( 1.0, 0.7, abs( ribs ) );
    bed *= 0.40 + 0.60 * smoothstep( 0.0, 0.10, length( g4 + 0.06 * lamp ) - s4 );
    bed = mix( bed,
               ore( matNormal( sn / max( length( sn ), 1e-3 ) * clamp( ( 1.0 - length( sn ) ) / 0.22 + 1.0, -1.0, 1.0 )
                               * 1.2 ),
                    0.2 )
                   * ( 0.45 + 0.55 * fill ),
               smoothstep( px, -px, length( g4 ) - 1.42 * s4 ) );
    bed = mix( bed, stoneOf( acc, sn ) * ( 0.45 + 0.55 * fill ), smoothstep( px, -px, length( g4 ) - s4 ) );
    col = mix( col, bed, smoothstep( -px, px, d0 ) );
    // the clasps where tables touch: they stay while everything turns
    for ( int k = 0; k < 4; ++k )
    {
        vec2  way = k == 0 ? vec2( 1.0, 0.0 ) : k == 1 ? vec2( 0.0, 1.0 )
                                            : k == 2   ? vec2( -1.0, 0.0 )
                                                       : vec2( 0.0, -1.0 );
        vec2  c = 2.0 * best + way * R, u = p - c, us = u + lamp * 0.10;
        vec2  h = vec2( 0.078, 0.215 ), b = vec2( dot( u, way ), dot( u, vec2( -way.y, way.x ) ) ),
              bs = vec2( dot( us, way ), dot( us, vec2( -way.y, way.x ) ) );
        vec2  m = abs( b ) - h + 0.05, ms = abs( bs ) - h + 0.05;
        float d = length( max( m, 0.0 ) ) + min( max( m.x, m.y ), 0.0 ) - 0.05,
              ds = length( max( ms, 0.0 ) ) + min( max( ms.x, ms.y ), 0.0 ) - 0.05;
        col *= 1.0 - 0.60 * smoothstep( 0.05, -0.05, ds ) * smoothstep( -px, px, d );
        if ( d > 2.0 * px )
            continue;
        vec2 s = vec2( b.x / h.x, 0.0 ) * 1.1
                 + vec2( 0.0, 1.0 ) * sign( b.y ) * 1.2 * smoothstep( 0.05, 0.0, h.y - abs( b.y ) );
        vec2 dir = way * s.x + vec2( -way.y, way.x ) * s.y;
        vec3 nc = matNormal( -( back * dir ) );
        vec3 cl = ore( nc, 0.20 );
        vec2 dot1 = back * u / 0.052;
        cl = mix( cl, stoneOf( palOf( 1.0 ), dot1 ), smoothstep( px, -px, length( u ) - 0.052 ) );
        cl *= 0.5 + 0.5 * smoothstep( 0.0, 0.03, -d );
        col = mix( col, cl, smoothstep( px, -px, d ) );
    }
    // too small to be read, a table is one calm button; and where all of them come from sits a stone
    // (its rim stays; the whole table goes over at once, by the size it has at its middle)
    vec2  axis = vec2( gStep.y, -gStep.x ) * 0.31830989;
    float grown = dot( 2.0 * best, axis ) / dot( axis, axis ),
          pt = 0.75 * length( axis ) * exp( -grown - flow ) / resolution.y, melt = smoothstep( 0.036, 0.050, pt );
    if ( melt > 0.0 )
    {
        vec2  knob = back * q0 / R;
        float edge0 = r - 0.90 * R, core = r - 0.36 * R;
        vec3  calm = pelletOf( main1, knob * 0.9 );
        calm = mix( calm, pelletOf( other, knob * 0.9 ), smoothstep( px, -px, abs( r - 0.60 * R ) - 0.17 * R ) );
        calm = mix( calm, pelletOf( odd < 0.5 ? acc : palOf( 4.0 ), knob / 0.36 ), smoothstep( px, -px, core ) );
        col = mix( col, calm * ( 0.55 + 0.45 * smoothstep( 0.0, 0.08, abs( core ) ) ),
                   melt * smoothstep( px, -px, edge0 ) );
    }
    float eye = far1 / 0.026, pe = 1.0 / ( 0.026 * resolution.y );
    col *= mix( 0.30, 1.0, smoothstep( 1.0, 2.4, eye ) );
    col = mix( col, ore( normalize( vec3( z / far1 * clamp( ( eye - 1.0 ) / 0.22, -1.0, 1.0 ), 0.6 ) ), 0.25 ),
               smoothstep( pe, -pe, abs( eye - 1.0 ) - 0.22 ) );
    col = mix( col, stoneOf( acc, z / ( 0.026 * 0.80 ) ), smoothstep( pe, -pe, eye - 0.80 ) );
    matFinish( col );
}
