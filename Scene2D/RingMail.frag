#version 330 core
/*****************************************************************************\
 *                              RingMail.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  A mail of soft rubber rings, each threaded through its four neighbours, is drawn from one whirl into the next:
 *  where it runs into a whirl, its rings are as small as beads, and above and below the row of whirls they are as
 *  large as the picture.
 *
 *  Every ring turns in its own bed.  Round each whirl's heart lies one closing ring that gathers the smallest under
 *  it.
 *
 *  Why it works: the rings of one row lean one way, those of the next row the other way, so two neighbours cross
 *  twice and lie
 *  once over and once under each other: they are truly linked, and which one lies on top follows from their heights
 *  alone.
 *  The logarithm of a tangent has a zero and a pole in turn, all along a line, and grows calm on both sides of it;
 *  so there are
 *  whirls without end, and beside them room for giants.
 *
 *  The music: the beats' energy draws the mail along and turns the rings (integrated); the slow bass makes the
 *  rings thicker; the
 *  swell lets them lean more.
 *
 *  Knobs: sizeP how many rings to a whirl, bandP how the rings are banded, seatP how the row lies, schemeP the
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
uniform float bandP;   ///< Band knob, 0..1.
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

uniform vec3 startSeed;       ///< Three random numbers of this appearance.
const float  Tau = 6.2831853; ///< A turn.
const float  Ring = 0.427;    ///< A ring's radius, in the rings' distance: with rubber up to
                              ///< 0.073 thick no ring cuts into another one.
float gFat;                   ///< The rubber's radius.
float gLean;                  ///< How far a ring leans.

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
    return vec2( dot( a, b ), a.y * b.x - a.x * b.y ) / max( dot( b, b ), 1e-12 );
}

/**  The sine of a complex number.
 *
 * @param a  The number. (in)
 *
 * @return
 *   Its sine.
 **/
vec2 csin( vec2 a )
{
    return vec2( sin( a.x ) * cosh( a.y ), cos( a.x ) * sinh( a.y ) );
}

/**  The ring of one row that is nearest to a place.
 *
 * @param q    The place. (in)
 * @param j    The row. (in)
 * @param rel  The place from the ring's middle. (out)
 * @param who  The ring's number in its row. (out)
 *
 * @return
 *   How far inside the rubber the place lies, negative outside.
 **/
float ringOf( vec2 q, float j, out vec2 rel, out float who )
{
    who = floor( q.x - 0.5 * j + 0.5 );
    rel = q - vec2( who + 0.5 * j, 0.5 * j );
    return gFat - abs( length( rel ) - Ring );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float px = 1.0 / resolution.y, t = 0.11 * sceneTime + 0.20 * audioAdvance;
    gFat = 0.067 + 0.006 * clamp( audioBassSlow, 0.0, 1.0 );
    gLean = 1.30 + 0.35 * clamp( audioSwell, 0.0, 1.0 );
    // the row of whirls lies at a slant and wanders through itself
    float slant = mix( -0.55, 0.55, seatP ) + 0.10 * sin( 0.043 * sceneTime ), cs = cos( slant ), sn = sin( slant );
    const float Key = 1.72; // whirls 0.91 apart
    vec2        P = screenP() - vec2( 0.0, 0.10 * sin( 0.037 * sceneTime + Tau * startSeed.y ) );
    vec2        z = vec2( cs * P.x + sn * P.y, cs * P.y - sn * P.x ) * Key
                    + vec2( 0.022 * sceneTime + 3.0 * startSeed.x, 0.0 );
    vec2        one = csin( z ), two = csin( z + vec2( 0.25 * Tau, 0.0 ) ), tz = cdiv( one, two ),
                g = cdiv( vec2( 2.0 * Key, 0.0 ), csin( 2.0 * z ) );
    // the rings' own plane: once round a whirl is a whole step in it
    float round1 = 2.0 * floor( mix( 1.6, 3.99, sizeP ) ) + 1.0; // odd, or the colours would not meet again
    vec2  step1 = vec2( round1 + 1.0, 1.0 ), c = vec2( step1.y, -step1.x ) / Tau,
          w = vec2( 0.5 * log( max( dot( tz, tz ), 1e-14 ) ), atan( tz.y, tz.x ) );
    w.x -= 0.75 * t;
    vec2  q = vec2( w.x * c.x - w.y * c.y, w.x * c.y + w.y * c.x );
    vec2  gz = vec2( g.x * c.x - g.y * c.y, g.x * c.y + g.y * c.x );
    float rate = max( length( gz ), 1e-4 ), turn = slant - atan( gz.y, gz.x ), ct = cos( turn ), st = sin( turn );
    mat2  back = mat2( ct, st, -st, ct ); // from the rings' plane to the screen
    float pw = px * rate;
    vec3  T0 = palOf( 0.0 ), T1 = palOf( 1.0 ), T2 = palOf( 2.0 ), T3 = palOf( 3.0 ), T4 = palOf( 4.0 ) * 0.92;
    // the highest ring here
    vec2  lamp = vec2( -0.6, 0.8 ) * back, best = vec2( 0.0 ), best2 = vec2( 0.0 );
    float high = -9.0, high2 = -9.0, row0 = floor( q.y * 2.0 + 0.5 );
    vec3  tag = vec3( 0.0, 0.0, -1.0 ), tag2 = tag; // a ring's number, its row, how deep the place lies in it
    for ( int k = -1; k <= 1; ++k )
    {
        float j = row0 + float( k ), id, d;
        vec2  rel;
        d = ringOf( q, j, rel, id );
        if ( d < -pw )
            continue;
        float lean = mod( j, 2.0 ) < 0.5 ? gLean : -gLean,
              h = lean * rel.y + sqrt( max( gFat * gFat - ( gFat - d ) * ( gFat - d ), 0.0 ) );
        if ( h > high )
        {
            high2 = high;
            best2 = best;
            tag2 = tag;
            high = h;
            best = rel;
            tag = vec3( id, j, d );
        }
        else if ( h > high2 )
        {
            high2 = h;
            best2 = rel;
            tag2 = vec3( id, j, d );
        }
    }
    // the mat below: under every ring a stepped square hollow round a stud; round ones looked like eyes
    float low = -0.9 * gLean * Ring;
    vec2  seat2 = vec2( floor( q.x - floor( q.y * 2.0 + 0.5 ) * 0.5 + 0.5 ) + floor( q.y * 2.0 + 0.5 ) * 0.5,
                        floor( q.y * 2.0 + 0.5 ) * 0.5 ),
          cell = q - seat2;
    for ( int k = -1; k <= 1; k += 2 )
    {
        float j = floor( q.y * 2.0 + 0.5 ) + float( k );
        vec2  m = vec2( floor( q.x - 0.5 * j + 0.5 ) + 0.5 * j, 0.5 * j );
        if ( dot( q - m, q - m ) < dot( cell, cell ) )
        {
            cell = q - m;
            seat2 = m;
        }
    }
    float lc = abs( cell.x ) + abs( cell.y ), rip = lc / 0.0625, fr = fract( rip ) - 0.5,
          fine_m = smoothstep( 4.0 * px, 11.0 * px, 0.0625 / rate ), kind2 = mod( floor( 2.0 * seat2.y + 0.5 ), 2.0 );
    vec2        oc = vec2( cell.x < 0.0 ? -0.7071 : 0.7071, cell.y < 0.0 ? -0.7071 : 0.7071 ),
                sm = oc * ( 0.55 * lc / 0.5 - 1.5 * fr * fine_m );
    const float Stud = 0.155;
    vec3        col = matGloss( mix( T0, T1, kind2 < 0.5 ? 0.66 : 0.34 ), matNormal( back * sm ), 0.60 );
    col *= mix( 1.0, 0.6 + 0.4 * smoothstep( 0.5, 0.34, abs( fr ) ), fine_m )
           * mix( 0.45, 1.0, smoothstep( Stud, Stud + 0.06, lc ) );
    // a stud with four faces and a flat top
    float top = smoothstep( 0.050 - pw, 0.050 + pw, lc );
    vec3  stud = matGloss( kind2 < 0.5 ? T3 : mix( T3, T2, 0.75 ), matNormal( back * oc * -0.95 * top ), 0.55 )
                 * ( 0.60 + 0.40 * smoothstep( 0.0, 0.02, Stud - lc ) );
    col = mix( stud, col, smoothstep( Stud - pw, Stud + pw, lc ) );
    float here = low;
    // the second highest first: it shows through the rim of the highest
    for ( int k = 0; k < 2; ++k )
    {
        vec2 rel = k == 0 ? best2 : best;
        vec3 tg = k == 0 ? tag2 : tag;
        if ( tg.z <= -pw || ( k == 0 && tag.z > pw ) )
            continue;
        float who = tg.x, bj = tg.y, bd = tg.z, l = length( rel ), x = clamp( ( l - Ring ) / gFat, -1.0, 1.0 ),
              lean = mod( bj, 2.0 ) < 0.5 ? gLean : -gLean;
        vec2  o = rel / max( l, 1e-4 ), side = vec2( -o.y, o.x );
        float class1 = mod( 2.0 * who + bj, 4.0 ), spin = ( class1 < 1.5 ? 1.0 : -1.0 ) * 0.9 * t;
        vec3  base = class1 < 0.5 || ( class1 > 1.5 && class1 < 2.5 ) ? T1 : T2, second = class1 > 2.5 ? T3 : T4;
        // bands of the second colour, slanting round the rubber; every other ring is plain
        float n = bandP < 0.5 ? 6.0 : 9.0, b = atan( rel.y, rel.x ) / Tau * n + spin + 0.45 * x,
              f = abs( fract( b ) - 0.5 ), pb = pw * n / ( Tau * Ring ) + 0.01;
        bool  plain = class1 > 0.5 && class1 < 1.5;
        if ( !plain )
            base = mix( base, second, smoothstep( -pb, pb, f - 0.34 ) * smoothstep( 3.0 * px, 8.0 * px, gFat / rate ) );
        vec2 sl = -o * x / sqrt( max( 1.0 - x * x, 0.14 ) ) + vec2( 0.0, 0.30 * lean );
        vec3 n3 = matNormal( back * sl );
        vec3 rub = matGloss( base, n3, 0.42 ) + 0.10 * base * pow( 1.0 - n3.z, 2.0 );
        rub *= 0.45 + 0.55 * smoothstep( 1.0, 0.70, abs( x ) );
        float on = smoothstep( -pw, pw, bd );
        col = mix( col, rub, on );
        here = mix( here, k == 0 ? high2 : high, on );
    }
    // what stands between the place and the lamp
    float shade = 1.0;
    vec2  q2 = q + lamp * 0.13;
    float row2 = floor( q2.y * 2.0 + 0.5 );
    for ( int k = -1; k <= 1; ++k )
    {
        float j = row2 + float( k ), id, d;
        vec2  rel;
        d = ringOf( q2, j, rel, id );
        float lean = mod( j, 2.0 ) < 0.5 ? gLean : -gLean, h = lean * rel.y;
        shade *= 1.0 - 0.62 * smoothstep( -0.05, 0.06, d ) * smoothstep( 0.03, 0.22, h - here );
    }
    col *= shade;
    col = mix( col, 0.36 * T1 + 0.20 * T2 + 0.10 * T0, smoothstep( 2.6 * px, 1.0 * px, gFat / rate ) );
    // round the heart of a whirl one closing ring, banded and turning like the others, and in it a stud of its own
    vec2  heart = vec2( z.x - floor( z.x / ( 0.25 * Tau ) + 0.5 ) * 0.25 * Tau, z.y ) / Key;
    float hub = clamp( 3.3 * px * length( c ) / gFat, 0.030, 0.060 ), lh = length( heart ),
          x4 = ( lh / hub - 0.74 ) / 0.26;
    heart = vec2( cs * heart.x - sn * heart.y, sn * heart.x + cs * heart.y );
    col *= mix( 1.0, smoothstep( 0.80, 1.75, length( heart - vec2( 0.12, -0.16 ) * hub ) / hub ), 0.80 );
    if ( lh < 1.05 * hub )
    {
        vec2  o = heart / max( lh, 1e-5 ), ax = vec2( cos( 0.35 * t ), sin( 0.35 * t ) ),
              lo = vec2( dot( heart, ax ), ax.x * heart.y - ax.y * heart.x ) / hub;
        float b = atan( heart.y, heart.x ) / Tau * 7.0 - 0.8 * t + 0.35 * clamp( x4, -1.0, 1.0 ),
              pb = 0.012 + 7.0 * px / ( Tau * hub ), x5 = clamp( x4, -1.0, 1.0 );
        vec3  ring = mix( T1, T4, smoothstep( -pb, pb, abs( fract( b ) - 0.5 ) - 0.32 ) ),
              bed = mix( T0, T1, 0.45 ) * 0.55;
        ring = matGloss( ring, matNormal( -o * x5 / sqrt( max( 1.0 - x5 * x5, 0.14 ) ) ), 0.42 )
               * ( 0.45 + 0.55 * smoothstep( 1.0, 0.70, abs( x5 ) ) );
        // the stud: four faces and a flat top, like those of the mat
        float ls = max( abs( lo.x ), abs( lo.y ) ), e = px / hub;
        vec2  face = abs( lo.x ) > abs( lo.y ) ? sign( lo.x ) * ax : sign( lo.y ) * vec2( -ax.y, ax.x );
        bed *= mix( 0.55, 1.0, smoothstep( 0.30, 0.44, ls ) );
        bed = mix(
            bed,
            matGloss( mix( T3, T2, 0.25 ), matNormal( -0.95 * face * smoothstep( 0.13 - e, 0.13 + e, ls ) ), 0.55 ),
            smoothstep( e, -e, ls - 0.31 ) );
        col = mix( col, mix( bed, ring, smoothstep( -e, e, lh / hub - 0.48 ) ), smoothstep( e, -e, lh / hub - 1.0 ) );
    }
    matFinish( 1.12 * col );
}
