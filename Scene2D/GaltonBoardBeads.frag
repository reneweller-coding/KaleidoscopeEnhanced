#version 330 core
/*****************************************************************************\
 *                              GaltonBoardBeads.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  GALTON BOARD BEADS: the bean machine.
 *
 *  Round beads drop through a triangular lattice of pegs, bouncing left or right at each row, and pile up in the
 *  bins below; over the scene arc the heap in the bins grows into the bell curve, which is the whole point of the
 *  machine. Every bead falls on its own continuous phase, so beads are always in flight and none ever appears from
 *  nothing.  The bins take their colour from the spectrum bands; the kick lights the bin a bead lands in. Camera
 *  fixed on the board.
 *
 *  Audio Reactivity:
 *    sceneProgress     -> the bins fill toward the curve (the arc)
 *    sceneAdvance      -> the beads fall (continuous)
 *    audioSpectrum[32] -> the bin colours (light)
 *    audioKick         -> the bin that just received one lights (light)
 *    audioHigh         -> the bead sparkle (light)
 *
 *  Per-activation variety: rowsP, beadsP, hueP.
 *
 *  @author René Weller
 */
out vec4          fragColor;     ///< The pixel's colour (output).
uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneAdvance;      ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float sceneTime;         ///< Seconds since this scene was activated.
uniform float sceneProgress;     ///< Progress through this scene's solo time, 0..1.
uniform float audioAdvance;      ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                 ///< backwards).
uniform float audioSpectrum[32]; ///< Spectrum bands, 0..1.
uniform float audioSwell;        ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioHigh;         ///< High band level, 0..1.
uniform float audioKick;         ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioLevel;        ///< Overall loudness, 0..1.
uniform float audioChromaHue;    ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;      ///< Mood valence: 0 dark .. 1 bright.

uniform float rowsP;  ///< Rows knob, 0..1.
uniform float beadsP; ///< Beads knob, 0..1.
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
    return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 );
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  uv = gl_FragCoord.xy / resolution;
    vec2  p = ( uv - 0.5 ) * vec2( aspect, 1.0 );

    float hue = ( hueP > 0.001 ) ? hueP : 0.0;
    float rows = 7.0 + floor( clamp( rowsP, 0.0, 1.0 ) * 5.0 ); // peg rows
    float beads = 8.0 + floor( clamp( beadsP, 0.0, 1.0 ) * 10.0 );
    float lamp = 0.7 + 0.5 * clamp( audioSwell, 0.0, 1.0 );
    float hi = clamp( audioHigh * 2.0, 0.0, 1.0 );
    float prog = clamp( sceneProgress, 0.0, 1.0 );
    float clock = sceneAdvance * 0.8 + sceneTime * 0.16;

    float top_y = 0.42, peg_bot = -0.05, bin_bot = -0.44;
    float pitch = aspect * 0.9 / ( rows + 1.0 );

    // The case: the photo behind glass, a dark board with a lit face.
    vec3 board = img( uv * 0.8 + 0.1 ) * mix( vec3( 0.2, 0.19, 0.2 ), imgPalette( hue * 0.159 + 0.6 ) * 0.3, 0.5 );
    board *= 0.7 + 0.4 * valueNoise2( p * 18.0 );
    vec3 col = board * lamp * 0.8;

    // The pegs: a triangular lattice, one more peg on each row down.
    for ( int r = 0; r < 12; ++r )
    {
        float fr = float( r );
        if ( fr >= rows )
            break;
        float y = top_y - 0.06 - ( fr + 0.5 ) * ( top_y - 0.06 - peg_bot ) / rows;
        float n = fr + 1.0;
        for ( int k = 0; k < 13; ++k )
        {
            float fk = float( k );
            if ( fk >= n )
                break;
            float x = ( fk - ( n - 1.0 ) * 0.5 ) * pitch;
            float d = length( p - vec2( x, y ) );
            float peg = smoothstep( 0.011, 0.007, d );
            col = mix( col, vec3( 0.65, 0.66, 0.7 ) * lamp, peg );
            col += vec3( 1.0 ) * smoothstep( 0.005, 0.001, length( p - vec2( x - 0.003, y + 0.003 ) ) )
                   * ( 0.3 + 0.5 * hi );
            // Each peg sits in a small shadow.
            col *= 1.0 - 0.3 * smoothstep( 0.017, 0.011, length( p - vec2( x + 0.004, y - 0.004 ) ) ) * ( 1.0 - peg );
        }
    }

    // The bins and their heaps: the binomial curve builds over the arc.
    float bins = rows + 1.0;
    float bin_i = floor( ( p.x + bins * pitch * 0.5 ) / pitch );
    float bin_f = fract( ( p.x + bins * pitch * 0.5 ) / pitch );
    if ( bin_i >= 0.0 && bin_i < bins && p.y < peg_bot )
    {
        // The binomial weight for this bin, normalised to its peak.
        float k = bin_i;
        float mean = ( bins - 1.0 ) * 0.5;
        float sigma = sqrt( rows ) * 0.5;
        float w = exp( -pow( ( k - mean ) / max( sigma, 0.3 ), 2.0 ) * 0.5 );
        float heap = w * ( peg_bot - bin_bot ) * 0.92 * smoothstep( 0.0, 1.0, prog );
        float in_heap = step( bin_bot, p.y ) * step( p.y, bin_bot + heap );
        int   band = int( mod( k * 2.0, 32.0 ) );
        float e = clamp( audioSpectrum[band] * 1.6, 0.0, 1.0 );
        vec3  bead_col = imgPalette( hue * 0.159 + float( band ) / 32.0 ) * 1.35 + 0.15;
        // The heap is made of beads, so it must read as round grains.
        vec2  hg = p * 90.0;
        vec2  hc = floor( hg ), hf = fract( hg ) - 0.5;
        vec2  hj = vec2( hash21( hc + 1.7 ), hash21( hc + 6.3 ) ) - 0.5;
        float pack = smoothstep( 0.42, 0.18, length( hf - hj * 0.6 ) );
        vec3  heap_col = bead_col * ( 0.45 + 0.6 * pack ) * ( 0.7 + 0.6 * e );
        heap_col += vec3( 1.0 ) * smoothstep( 0.2, 0.05, length( hf - hj * 0.6 + vec2( 0.12, -0.12 ) ) )
                    * ( 0.15 + 0.5 * hi ) * 0.5;
        col = mix( col, heap_col * lamp, in_heap );
        // The bin walls.
        float wall = smoothstep( 0.012, 0.006, min( bin_f, 1.0 - bin_f ) * pitch ) * step( p.y, peg_bot );
        col = mix( col, vec3( 0.5, 0.5, 0.54 ) * lamp * 0.8, wall );
        // The bin that just received a bead lights on the kick.
        float recent = step( 0.86, hash21( vec2( k, floor( clock * 1.4 ) ) ) );
        col += bead_col * in_heap * recent * audioKick * 0.5;
    }

    // The beads in flight.  Each falls on its own phase; its path is a
    // random walk through the peg rows, evaluated as a smooth interpolation
    // between the two peg positions it is between.
    for ( int i = 0; i < 18; ++i )
    {
        float fi = float( i );
        if ( fi >= beads )
            break;
        float ph = fract( clock * ( 0.22 + 0.1 * hash11( fi * 3.7 ) ) + hash11( fi * 5.9 ) );
        // Down the board over the phase.
        float y = mix( top_y, peg_bot - 0.02, ph );
        // The walk: at each row the bead goes left or right; the position
        // is the running sum, interpolated smoothly between rows.
        float t = ph * rows;
        float ri = floor( t ), rf = fract( t );
        float x0 = 0.0, x1 = 0.0;
        for ( int r = 0; r < 12; ++r )
        {
            float fr = float( r );
            if ( fr > ri )
                break;
            float step_ = ( hash21( vec2( fi, fr ) ) > 0.5 ) ? 0.5 : -0.5;
            if ( fr < ri )
                x0 += step_;
            x1 += step_;
        }
        // A smooth arc between the two peg positions, so the bounce reads.
        float xx = mix( x0, x1, smoothstep( 0.0, 1.0, rf ) ) * pitch;
        float bounce = 0.012 * sin( rf * 3.14159 );
        vec2  bp = vec2( xx, y + bounce );
        float d = length( p - bp );
        int   band = int( mod( fi * 3.0, 32.0 ) );
        float e = clamp( audioSpectrum[band] * 1.6, 0.0, 1.0 );
        vec3  bc = imgPalette( hue * 0.159 + float( band ) / 32.0 ) * 1.4 + 0.2;
        float bead = smoothstep( 0.013, 0.009, d );
        col = mix( col, bc * ( 0.7 + 0.6 * e ) * lamp, bead );
        col += vec3( 1.0 ) * smoothstep( 0.006, 0.002, length( p - bp - vec2( -0.004, 0.004 ) ) ) * ( 0.3 + 0.7 * hi );
        col += bc * exp( -d * 45.0 ) * ( 0.1 + 0.3 * e );
    }
    // The hopper at the top and the case frame.
    float hopper = step( abs( p.x ), 0.055 + ( top_y - p.y ) * 0.35 ) * step( top_y - 0.06, p.y ) * step( p.y, 0.47 );
    col = mix( col, vec3( 0.45, 0.45, 0.48 ) * lamp, hopper * 0.85 );
    float frame = smoothstep( 0.012, 0.0, abs( max( abs( p.x ) - aspect * 0.46, abs( p.y ) - 0.47 ) ) );
    col = mix( col, mix( vec3( 0.35, 0.26, 0.16 ), imgPalette( hue * 0.159 + 0.08 ), 0.25 ) * lamp, frame );
    col *= 0.9 + 0.2 * audioLevel;

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
