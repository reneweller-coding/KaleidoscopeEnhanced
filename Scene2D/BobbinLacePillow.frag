#version 330 core
/*****************************************************************************\
 *                              BobbinLacePillow.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  BOBBIN LACE PILLOW: the lace maker's pillow under a warm lamp.
 *
 *  On a dome of blue-green cotton lies the buff pricking card; above the working line the finished lace -- a
 *  torchon ground of twisted pairs with round spiders and scalloped fans down both edges -- and below it the
 *  pricking holes still waiting, brass pins in the last worked rows.  From the line the threads run down to a fan
 *  of turned wooden bobbins, each with its ring of coloured spangle beads, swaying gently.  The lace grows down the
 *  card over the scene arc.  Camera fixed over the pillow.
 *
 *  Audio Reactivity:
 *    sceneProgress -> the lace grows (the arc)
 *    sceneAdvance  -> threads cross and twist, bobbins sway (continuous)
 *    audioChroma[12] -> the coloured threads (light)
 *    audioSwell    -> the lamp (slow)
 *    audioHigh     -> the linen sheen (light)
 *
 *  Per-activation variety: pairsP, pinsP, hueP.
 *
 *  @author René Weller
 */
out vec4          fragColor;     ///< The pixel's colour (output).
uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneAdvance;    ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float sceneTime;       ///< Seconds since this scene was activated.
uniform float sceneProgress;   ///< Progress through this scene's solo time, 0..1.
uniform float audioAdvance;    ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                               ///< backwards).
uniform float audioChroma[12]; ///< Pitch-class energies (12 values).
uniform float audioSwell;      ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioHigh;       ///< High band level, 0..1.
uniform float audioKick;       ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioLevel;      ///< Overall loudness, 0..1.
uniform float audioChromaHue;  ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;    ///< Mood valence: 0 dark .. 1 bright.

uniform float pairsP; ///< Pairs knob, 0..1.
uniform float pinsP;  ///< Pins knob, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

/**  The photo at a coordinate: the cross-fade of tex0 and tex1.
 *
 * @param uv  Coordinate in the photo, 0..1. (in)
 *
 * @return
 *   The cross-faded photo colour (RGB).
 **/
vec3 img( vec2 uv )
{
    return ( interpolation * texture( tex0, uv ) + ( 1.0 - interpolation ) * texture( tex1, uv ) ).rgb;
}

/**  The house palette: a colour of the photo on an arc that turns with the music's hue.
 *
 * @param t  Position on the palette arc, 0..1 for one turn. (in)
 *
 * @return
 *   The palette colour (RGB).
 **/
vec3 imgPalette( float t )
{
    float ang = audioChromaHue + audioAdvance * 0.04 + t * 6.2831853;
    float rad = 0.16 + 0.08 * sin( audioAdvance * 0.013 );
    // the photo at a coarse mip (~64 texels): the point drifts with the key, and at full detail every fine line it
    // crossed flashed the palette for a few frames (the jump screening of 02.12.2026)
    vec2  puv = clamp( vec2( 0.5 ) + rad * vec2( cos( ang ), sin( ang ) ), 0.0, 1.0 );
    vec3 col = ( interpolation * textureLod( tex0, puv, 4.0 ) + ( 1.0 - interpolation ) * textureLod( tex1, puv, 4.0 ) )
                   .rgb;
    float g = dot( col, vec3( 0.333 ) );
    return mix( vec3( g ), col, 0.55 + 0.45 * audioValence );
}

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
/**  Smooth 2D value noise, 0..1.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The noise value, 0..1.
 **/
float valueNoise2( vec2 p )
{
    vec2 i = floor( p ), f = fract( p );
    f = f * f * ( 3.0 - 2.0 * f );
    return mix( mix( hash21( i ), hash21( i + vec2( 1.0, 0.0 ) ), f.x ),
                mix( hash21( i + vec2( 0.0, 1.0 ) ), hash21( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}

/**  Distance from a point to a segment.
 *
 * @param p  The point. (in)
 * @param a  One end. (in)
 * @param b  The other end. (in)
 *
 * @return
 *   The distance.
 **/
float segD( vec2 p, vec2 a, vec2 b )
{
    vec2  d = b - a;
    float t = clamp( dot( p - a, d ) / max( dot( d, d ), 1e-6 ), 0.0, 1.0 );
    return length( p - ( a + d * t ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  p = ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( aspect, 1.0 );
    float hue = ( hueP > 0.001 ) ? hueP : 0.0;
    float prog = clamp( sceneProgress, 0.0, 1.0 );
    float T = sceneTime + sceneAdvance * 0.5;
    float lamp_s = 0.8 + 0.4 * clamp( audioSwell, 0.0, 1.0 );
    float hi = clamp( audioHigh * 2.0, 0.0, 1.0 );
    int   n_b = 10 + int( clamp( pairsP, 0.0, 1.0 ) * 8.0 ); // bobbins
    float mesh = 16.0 + 8.0 * clamp( pinsP, 0.0, 1.0 );      // ground cells per unit

    // The pillow: a dome of deep blue-green cotton with a fine weave.
    float r = length( p * vec2( 0.8, 1.0 ) );
    vec3  cloth = vec3( 0.07, 0.2, 0.22 ) * ( 1.15 - 0.6 * r * r );
    cloth *= 0.9 + 0.1 * sin( p.x * 900.0 ) * sin( p.y * 900.0 );
    vec3 col = cloth;

    // The pricking card down the middle: buff parchment.
    float card_w = 0.36;
    float on_card = step( abs( p.x ), card_w );
    vec3  card = vec3( 0.86, 0.76, 0.58 ) * ( 0.9 + 0.1 * valueNoise2( p * 40.0 ) );
    col = mix( col, card * ( 1.1 - 0.4 * r ), on_card );

    // The working line moves down the card over the arc; above it the lace.
    float line_y = 0.46 - prog * 0.72;
    vec2  m = vec2( p.x + p.y, p.x - p.y ) * mesh * 0.7071; // diagonal lattice
    vec2  mf = fract( m ) - 0.5;
    float lace = 0.0;
    if ( p.y > line_y && on_card > 0.0 )
    {
        // Torchon ground: threads along both diagonals, twisted pairs.
        float d1 = abs( mf.x ), d2 = abs( mf.y );
        float thr = smoothstep( 0.09, 0.04, min( d1, d2 ) ) * step( 0.12, length( mf ) );
        // Spiders every few cells: round with radiating legs.
        vec2  sc = floor( m / 4.0 );
        vec2  sq = ( m - sc * 4.0 - 2.0 );
        float sr = length( sq );
        float spider = smoothstep( 0.75, 0.6, sr ) * ( 0.6 + 0.4 * step( 0.5, fract( atan( sq.y, sq.x ) * 1.27 ) ) )
                       + smoothstep( 0.12, 0.0, abs( sr - 1.1 ) ) * 0.8;
        float is_spider = step( 0.5, hash21( sc ) );
        lace = clamp( mix( thr, max( thr * step( 1.4, sr ), spider ), is_spider ), 0.0, 1.0 );
        // Scalloped fan edges down both sides.
        float ex = card_w - abs( p.x );
        float fan = smoothstep( 0.015, 0.0, abs( ex - 0.05 - 0.03 * abs( sin( p.y * mesh * 0.6 ) ) ) );
        lace = max( lace, fan );
        vec3 thread = vec3( 0.98, 0.97, 0.93 ) * ( 0.9 + 0.2 * hi * valueNoise2( p * 300.0 ) );
        col = mix( col, thread, lace );
        col *= 1.0 - 0.25 * smoothstep( 0.3, 0.0, lace ) * 0.5; // tiny shadow of the thread
    }
    // Pricking holes waiting below the line, pins in the last worked rows.
    {
        vec2  node = m - floor( m + 0.5 );
        float hole = smoothstep( 0.08, 0.04, length( node ) );
        float below = step( p.y, line_y ) * on_card;
        col = mix( col, vec3( 0.3, 0.24, 0.18 ), hole * below * 0.8 );
        float pin_zone = smoothstep( line_y + 0.12, line_y + 0.01, p.y ) * step( line_y, p.y ) * on_card;
        float head = smoothstep( 0.3, 0.18, length( node ) );
        vec3  brass = vec3( 0.95, 0.75, 0.35 ) * ( 0.7 + 0.5 * smoothstep( 0.1, -0.1, node.x + node.y ) );
        col = mix( col, brass, head * pin_zone * step( 0.35, hash21( floor( m + 0.5 ) ) ) );
    }

    // Threads from the working line down to the bobbins, and the bobbins.
    float fan_y = -0.3;
    for ( int i = 0; i < 18; ++i )
    {
        if ( i >= n_b )
            break;
        float fi = float( i );
        float u = ( fi + 0.5 ) / float( n_b ) - 0.5;
        vec2  a = vec2( u * card_w * 1.6, line_y );
        vec2  b = vec2( u * aspect * 0.85 + 0.012 * sin( T * 0.6 + fi * 1.3 ), fan_y );
        // Thread.
        vec2  pa = p - a, ba = b - a;
        float h = clamp( dot( pa, ba ) / dot( ba, ba ), 0.0, 1.0 );
        float td = length( pa - ba * h );
        float e = clamp( audioChroma[int( mod( fi * 5.0, 12.0 ) )] * 1.5, 0.0, 1.0 );
        vec3  tc = mix( vec3( 0.95, 0.94, 0.9 ), imgPalette( fi / 18.0 + hue * 0.159 ) * 1.3, 0.25 + 0.4 * e );
        col = mix( col, tc, smoothstep( 0.0025, 0.0008, td ) );
        // Bobbin: a turned wooden spindle hanging from the thread.
        vec2  bq = p - b;
        vec2  bd = normalize( b - a );
        vec2  bs = vec2( -bd.y, bd.x );
        float along = dot( bq, bd ), across = abs( dot( bq, bs ) );
        float prof = 0.009 + 0.006 * sin( clamp( along / 0.13, 0.0, 1.0 ) * 3.14159 )
                     - 0.004 * smoothstep( 0.02, 0.0, abs( along - 0.02 ) );
        float bob = step( 0.0, along ) * step( along, 0.13 ) * smoothstep( prof, prof - 0.002, across );
        vec3  wood = mix( vec3( 0.45, 0.25, 0.12 ), vec3( 0.75, 0.5, 0.28 ), smoothstep( prof, 0.0, across ) )
                     * ( 0.8 + 0.3 * hash11( fi ) );
        col = mix( col, wood, bob );
        // The spangle: a ring of round beads at the tail.
        vec2 tail = b + bd * 0.14;
        for ( int k = 0; k < 5; ++k )
        {
            float ang = float( k ) / 5.0 * 6.2831853;
            vec2  bc = tail + bd * 0.012 + ( bd * sin( ang ) * 0.6 + bs * cos( ang ) ) * 0.012;
            float bead = smoothstep( 0.0055, 0.004, length( p - bc ) );
            vec3  bead_c = 0.5 + 0.5 * cos( 6.2831853 * ( hash11( fi * 3.0 + float( k ) ) + vec3( 0.0, 0.33, 0.67 ) ) );
            col = mix( col, bead_c * ( 0.8 + 0.4 * e ), bead );
        }
    }

    // Lamp light: warm, from above.
    col *= lamp_s * ( 1.1 - 0.35 * length( p - vec2( 0.0, 0.2 ) ) );
    col *= mix( vec3( 1.0 ), vec3( 1.05, 0.98, 0.9 ), 0.6 );
    col *= 0.85 + 0.3 * audioLevel;

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
