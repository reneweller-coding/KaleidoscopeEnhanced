#version 330 core
/*****************************************************************************\
 *                              TurkeyTailTiers.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Down a hollow trunk without an end: tier under tier of waved shelves, zoned like the turkey tail on a log, stand
 *  from the wall toward the middle; one sinks past shelves as large as the picture to others as small as a
 *  fingernail, and on every one the zones of velvet and satin wander from the foot to the bright lip.
 *
 *  Why it works: a tier is a ring of six or seven shelves round a free middle, and every tier is the one above it,
 *  made
 *  smaller by the same factor; so the way down never ends and a new tier is born where it is too small to be seen.
 *  A shelf is what its growth has reached, fast to the front and slow to the back, and every line of equal time is
 *  a zone.
 *  The upper tier always lies on the lower one and throws its shadow down on it.
 *
 *  The music: the beat's energy lets us sink and pushes the zones outward (integrated); the slow bass ruffles the
 *  shelves
 *  deeper; the swell broadens the bright lip.
 *
 *  Knobs: sizeP how many shelves to a tier, ruffleP how ruffled, fineP how fine the zones, schemeP the palette.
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
uniform float ruffleP; ///< Ruffle knob, 0..1.
uniform float fineP;   ///< Fine knob, 0..1.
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

uniform vec3 startSeed; ///< Three random numbers of this appearance.

const float Tau = 6.2831853; ///< A turn.
const float Step = 1.62;     ///< By which factor a tier is larger than the one below it.
const float Widest = 2.05;   ///< The free middle of the uppermost tier, in picture heights, when it is taken away.

/**  One shelf of one tier.
 *
 * @param tier   The tier's number; it keeps it as long as it lives. (in)
 * @param j      The shelf's place in the ring. (in)
 * @param many   How many the ring has. (in)
 * @param who    Its number. (out)
 * @param reach  How far it has grown, the tier's free middle having the radius 1. (out)
 * @param dir    Which way it grows. (out)
 *
 * @return
 *   Its foot.
 **/
vec2 shelfAt( float tier, float j, float many, out float who, out float reach, out vec2 dir )
{
    who = hash21( vec2( mod( j + 4.0 * many, many ) + 3.0, tier + 11.0 ) );
    float a = ( j + 0.5 + 0.34 * ( fract( who * 31.0 ) - 0.5 ) ) * Tau / many,
          b = a + 0.75 * ( fract( who * 17.0 ) - 0.5 ) + 0.07 * sin( 0.31 * sceneTime + 20.0 * who );
    reach = mix( 1.35, 1.85, fract( who * 57.0 ) )
            * ( 1.0 + 0.045 * sin( 0.37 * sceneTime + 0.12 * audioAdvance + 40.0 * who ) );
    dir = -vec2( cos( b ), sin( b ) );
    return 2.55 * vec2( cos( a ), sin( a ) );
}

/**  When the growth reached a place, as a length, and how that changes.
 *
 * @param q    The place from the foot. (in)
 * @param dir  The shelf's direction. (in)
 * @param who  Its number. (in)
 *
 * @return
 *   The length, its change to the right and upward, and the ruffle there -1..1.
 **/
vec4 grownAt( vec2 q, vec2 dir, float who )
{
    float l = max( length( q ), 1e-4 ), cr = dir.x * q.y - dir.y * q.x, th = atan( cr, dot( q, dir ) ), co = cos( th );
    float x = max( 0.5 + 0.5 * co, 0.0 ), front = 0.40 + 0.60 * pow( x, 0.75 );
    float dfront = -0.60 * 0.75 * pow( max( x, 1e-3 ), -0.25 ) * 0.5 * sin( th );
    float grow = smoothstep( 0.1, 1.1, l ), k = mix( 0.45, 1.0, ruffleP ), s1 = 6.28 * who, s2 = 40.0 * who;
    float ru = sin( 6.0 * th + s1 + 1.2 * l ) + 0.50 * sin( 11.0 * th + s2 - 1.6 * l ),
          dru = 6.0 * cos( 6.0 * th + s1 + 1.2 * l ) + 5.5 * cos( 11.0 * th + s2 - 1.6 * l );
    float amp = 0.052 * k * grow, f = 1.0 / ( front * ( 1.0 + amp * ru ) ), F = l * f;
    float dth = -F * ( dfront / front + amp * dru / ( 1.0 + amp * ru ) );
    vec2  e = q / l;
    return vec4( F, e * f + vec2( -e.y, e.x ) * dth / l, ru / 1.5 );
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
    float px = 1.0 / resolution.y,
          sink = ( 0.055 * sceneTime + 0.060 * audioAdvance ) / log( Step ) + 50.0 * startSeed.z, whole = floor( sink ),
          part = sink - whole;
    vec2  eye = vec2( 0.30 * cos( 0.045 * sceneTime + Tau * startSeed.x ),
                      0.15 * sin( 0.058 * sceneTime + Tau * startSeed.y ) ),
          p = screenP() - eye;
    float b_below = -1.0, b_who = -1.0, b_reach = 1.0, b_tier = 0.0, b_size = 1.0, b_turn = 0.0, who, reach;
    vec4  b_f = vec4( 0.0, 1.0, 0.0, 0.0 ), f;
    vec2  b_q = vec2( 0.0 ), b_dir = vec2( 1.0, 0.0 ), dir;
    // from the uppermost tier down to the first shelf that lies here; the tiers passed on the way throw their shadow
    float soft = 1.0, line = 1.0;
    for ( int n = 0; n < 11; ++n )
    {
        float tier = float( int( whole ) + n ), size = Widest * exp( ( part - 1.0 - float( n ) ) * log( Step ) ),
              h = hash11( tier + 0.7 ), many = 6.0 + floor( 1.99 * fract( h * 7.0 ) ) + floor( 1.99 * sizeP );
        float turn = Tau * h + ( mod( tier, 2.0 ) < 0.5 ? 0.030 : -0.022 ) * sceneTime, ct = cos( turn ),
              st = sin( turn );
        mat2  M = mat2( ct, st, -st, ct ); // from the tier's axes to the screen
        vec2  P = p * M / size, L = P + vec2( -0.6, 0.8 ) * M * 0.26;
        float at = floor( atan( P.y, P.x ) * many / Tau );
        if ( length( P ) > 3.75 || length( P ) < 0.25 )
            continue;
        float fade = n == 0 ? smoothstep( 0.55, 0.98, part ) : 0.0; // the uppermost takes its shadow away before it
                                                                    // goes
        for ( int i = -1; i <= 1; ++i )
        {
            vec2 foot = shelfAt( tier, at + float( i ), many, who, reach, dir ), q = P - foot;
            if ( length( q ) > 1.10 * reach )
                continue;
            f = grownAt( q, dir, who );
            if ( f.x < reach && who > b_who )
            {
                b_who = who;
                b_f = f;
                b_reach = reach;
                b_q = q;
                b_dir = dir;
                b_tier = tier;
                b_size = size;
                b_turn = turn;
                b_below = float( n );
            }
        }
        // once more for the shadows: of this tier's shelves above the one that was found, or of all of them
        for ( int i = -1; i <= 1; ++i )
        {
            vec2 foot = shelfAt( tier, at + float( i ), many, who, reach, dir );
            if ( b_below >= 0.0 && who <= b_who )
                continue;
            f = grownAt( P - foot, dir, who );
            float near0 = ( f.x - reach ) / max( length( f.yz ), 0.5 );
            f = grownAt( L - foot, dir, who );
            float over = ( f.x - reach ) / max( length( f.yz ), 0.5 );
            soft = min( soft, max( fade, mix( 0.42, 1.0, smoothstep( -0.16, 0.16, over ) ) ) );
            soft = min( soft, max( fade, 0.45 + 0.55 * smoothstep( 0.0, 0.10, near0 ) ) );
            line = min( line, smoothstep( -0.5, 2.0, near0 * size / px ) );
        }
        if ( b_below >= 0.0 )
            break;
    }
    vec3  T0 = palOf( 0.0 ), T1 = fullOf( palOf( 1.0 ) ), T2 = fullOf( palOf( 2.0 ) ), T3 = fullOf( palOf( 3.0 ) ),
          T4 = palOf( 4.0 ), deep_c = mix( T4, T2, 0.35 );
    float r0 = length( p ), far = 0.85 * exp( -r0 / 0.05 );
    if ( b_below < 0.0 )
    {
        matFinish( mix( mix( T0, T1, 0.7 ) * soft, deep_c, smoothstep( 0.05, 0.0, r0 ) ) );
        return;
    }
    // from here on in units of the shelf's reach
    float q1 = px / ( b_size * b_reach ), F = b_f.x / b_reach, grad = max( length( b_f.yz ), 0.5 ),
          rim = ( 1.0 - F ) / grad, l = length( b_q ) / b_reach;
    float ct = cos( b_turn ), st = sin( b_turn );
    mat2  M = mat2( ct, st, -st, ct );
    vec2  way = b_f.yz / grad, side = vec2( -way.y, way.x );
    float th = atan( b_dir.x * b_q.y - b_dir.y * b_q.x, dot( b_q, b_dir ) );
    // the zones: a group of five of unequal breadth comes again and again, and wanders outward
    float groups = mix( 1.35, 2.15, fineP ),
          G = groups * F - 0.045 * sceneTime - 0.035 * audioAdvance + 7.0 * b_who + 60.0, id = floor( G ), u = G - id;
    vec2  z = u < 0.34 ? vec2( 0.0, 0.34 ) : u < 0.46 ? vec2( 0.34, 0.12 )
                                         : u < 0.74   ? vec2( 0.46, 0.28 )
                                         : u < 0.82   ? vec2( 0.74, 0.08 )
                                                      : vec2( 0.82, 0.18 );
    float y = ( u - z.x ) / z.y, wide = z.y / groups / grad, edge = min( y, 1.0 - y ) * wide; // the way to the zone's
                                                                                              // border
    bool  first = fract( b_who * 7.0 ) < 0.55;
    vec3  A = first ? T1 : T2, B = first ? T2 : T1, C;
    float plush = 0.0, odd = hash11( id + 91.0 * b_who );
    if ( u < 0.34 )
    {
        C = A;
        plush = 1.0;
    }
    else if ( u < 0.46 )
        C = mix( A, T0, 0.60 );
    else if ( u < 0.74 )
        C = mix( B, T4, 0.06 );
    else if ( u < 0.82 )
        C = odd < 0.55 ? T3 : T4;
    else
        C = mix( A, B, 0.22 );
    float glow = ( 0.036 + 0.018 * clamp( audioSwell, 0.0, 1.0 ) ) * ( 1.0 + 0.55 * b_f.w ),
          lip = smoothstep( glow + q1, glow - q1, rim ), show = smoothstep( 3.0, 8.0, wide / q1 );
    C = mix( C, fract( b_who * 23.0 ) < 0.24 ? mix( T3, T4, 0.12 ) : mix( T4, B, 0.46 ), lip );
    C = matGrain( C, 0.5 + 0.4 * b_q + b_who, 3.5, 0.13 );
    // each zone is a soft roll of its own; between two of them a groove; fine pleats run from the foot to the lip
    float many = 72.0, hair = 2.0 * fract( ( many * th + 2.0 * sin( 3.0 * F + 9.0 * b_who ) ) / Tau ) - 1.0,
          fine = smoothstep( 5.0, 11.0, Tau * l / many / q1 ) * smoothstep( 0.0, 0.18, min( y, 1.0 - y ) )
                 * ( u >= 0.46 && u < 0.74 ? 1.0 : 0.0 ) * ( 1.0 - lip );
    float ruf = ( 0.75 + 0.35 * clamp( audioBassSlow, 0.0, 1.0 ) ) * mix( 0.55, 1.0, ruffleP )
                * smoothstep( 0.10, 0.8, l ),
          roll = cos( 6.0 * th + 6.28 * b_who + 1.2 * l * b_reach )
                 + 0.55 * cos( 11.0 * th + 40.0 * b_who - 1.6 * l * b_reach );
    vec2  slope = way * ( 0.30 - ( y - 0.5 ) * 1.15 * show * ( 1.0 - lip ) )
                  - side * ( 0.44 * ruf * roll + 0.62 * fine * hair );
    float lx = clamp( rim / glow, 0.0, 1.0 ) * 2.0 - 1.0;
    slope = mix(
        slope, way * ( 0.10 + 1.25 * lx / sqrt( max( 1.0 - 0.86 * lx * lx, 0.1 ) ) ) - side * 0.35 * ruf * roll, lip );
    vec3 nn = matNormal( M * slope );
    vec3 satin = 0.62 * matGloss( C, nn, 0.22 ) + 0.62 * matSatin( C, M * way, nn, 2.2 ),
         velvet = C * ( 0.42 + 0.90 * max( dot( nn, vec3( -0.4243, 0.5657, 0.7071 ) ), 0.0 ) )
                  + mix( C, T4, 0.25 ) * 0.8 * pow( 1.0 - nn.z, 1.5 );
    vec3 lit = mix( mix( satin, velvet, plush ), matGloss( C, nn, 0.12 ), lip );
    lit *= mix( 1.0, 0.42 + 0.58 * smoothstep( 0.0, min( 0.020, 0.4 * wide ), edge ), show * ( 1.0 - lip ) )
           * ( 1.0 - 0.42 * fine * smoothstep( 0.55, 1.0, abs( hair ) ) );
    lit *= mix( 1.0, 0.55 + 0.45 * smoothstep( glow, glow + 0.05, rim ), 1.0 - lip );
    lit *= 0.50 + 0.50 * smoothstep( 0.0, 0.40, l ); // the foot lies in the hollow
    lit *= soft * line * smoothstep( 0.0, 2.0 * q1, rim );
    // far down everything dissolves into the light that comes from there
    lit = mix( mix( A, B, 0.4 ) * 0.55, lit, smoothstep( 14.0, 34.0, 1.0 / q1 ) );
    lit = mix( lit, deep_c, smoothstep( 0.05, 0.0, r0 ) ) + deep_c * far * 0.45;
    matFinish( 1.38 * lit );
}
