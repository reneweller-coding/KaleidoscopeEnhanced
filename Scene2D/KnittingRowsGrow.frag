#version 330 core
/*****************************************************************************\
 *                              KnittingRowsGrow.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  KNITTING ROWS GROW: stocking stitch growing row by row over the scene arc.
 *
 *  Each stitch is a V of yarn sitting in the row below, and the fabric is built as a lattice of those Vs;
 *  colourwork bands take their yarn from the chroma classes, the photo is the yarn's own dyed shade.  The live row
 *  sits on the needle at the top of the growing fabric and is a little looser than the rest.  Camera fixed on the
 *  work.
 *
 *  Audio Reactivity:
 *    sceneProgress   -> the fabric grows row by row (the arc)
 *    audioChroma[12] -> the colourwork bands (light)
 *    audioSwell      -> lamp light on the wool (slow)
 *    audioKick       -> the needles click: a glint on the live row (light)
 *    audioHigh       -> the fibre halo (light)
 *
 *  Per-activation variety: gaugeP, bandP, hueP.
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
uniform float audioKick;       ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioHigh;       ///< High band level, 0..1.
uniform float audioLevel;      ///< Overall loudness, 0..1.
uniform float audioChromaHue;  ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;    ///< Mood valence: 0 dark .. 1 bright.

uniform float gaugeP; ///< Gauge knob, 0..1.
uniform float bandP;  ///< Band knob, 0..1.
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

/**  One arm of a stitch V: distance to a leg running from the bottom centre out and up to the shoulder.
 *
 * @param q     The point in the stitch's frame. (in)
 * @param side  Which leg (-1 or 1). (in)
 * @param w     Half width of the yarn. (in)
 *
 * @return
 *   The distance.
 **/
float legD( vec2 q, float side, float w )
{
    vec2  a = vec2( 0.0, -0.42 );
    vec2  b = vec2( side * 0.5, 0.42 );
    vec2  d = b - a;
    float t = clamp( dot( q - a, d ) / dot( d, d ), 0.0, 1.0 );
    // The leg bows outward, which is what makes a knit stitch read as a V
    // and not as a chevron.
    vec2 on = a + d * t + vec2( side * 0.14 * sin( t * 3.14159 ), 0.0 );
    return length( q - on ) - w;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  uv = gl_FragCoord.xy / resolution;
    vec2  p = ( uv - 0.5 ) * vec2( aspect, 1.0 );

    float hue = ( hueP > 0.001 ) ? hueP : 0.0;
    float gauge = 13.0 + 11.0 * clamp( gaugeP, 0.0, 1.0 );        // stitches across
    float band_w = 2.0 + floor( clamp( bandP, 0.0, 1.0 ) * 5.0 ); // rows per colour band
    float lamp = 0.65 + 0.55 * clamp( audioSwell, 0.0, 1.0 );
    float hi = clamp( audioHigh * 2.0, 0.0, 1.0 );
    float prog = clamp( sceneProgress, 0.0, 1.0 );
    float clock = sceneAdvance * 0.4 + sceneTime * 0.08;

    // The lap under the work: dark, the photo very faint.
    vec3 col = img( uv * 0.7 + 0.15 ) * mix( vec3( 0.14, 0.13, 0.14 ), imgPalette( hue * 0.159 + 0.6 ) * 0.2, 0.5 )
               * lamp;

    // The fabric grid.  Rows are laid from the bottom; the growing edge
    // moves up over the arc.
    float rows = gauge * 0.72;
    vec2  g = vec2( ( p.x + aspect * 0.5 ) * gauge / aspect, ( p.y + 0.5 ) * rows );
    // Stocking stitch offsets every other row by half a stitch.
    float row_i = floor( g.y );
    float half_ = mod( row_i, 2.0 ) * 0.5;
    vec2  cell_f = vec2( fract( g.x + half_ ) - 0.5, fract( g.y ) - 0.5 );
    // The growing edge: how many rows exist so far.
    float edge = prog * ( rows + 2.0 ) - 1.0;
    float exists = smoothstep( edge + 0.7, edge - 0.7, row_i );
    if ( exists > 0.002 && abs( p.x ) < aspect * 0.44 )
    {
        // Yarn colour: a colourwork band per group of rows, its class
        // deciding the shade; the photo carries the dye variation.
        float band_i = floor( row_i / band_w );
        int   cls = int( mod( band_i * 3.0 + 1.0, 12.0 ) );
        float e = clamp( audioChroma[cls] * 1.6, 0.0, 1.0 );
        vec3  yarn = mix( imgPalette( hue * 0.159 + float( cls ) / 12.0 ) * 1.25 + 0.12, vec3( 0.8, 0.75, 0.68 ), 0.3 );
        yarn *= 0.75 + 0.5 * e;
        yarn *= 0.85 + 0.3 * img( clamp( vec2( fract( g.x * 0.11 ), fract( g.y * 0.08 ) ), 0.0, 1.0 ) ).r;
        // The stitch: two bowed legs meeting at the bottom.
        float w = 0.13;
        // The live row is looser: a slightly fatter stitch.
        float live = smoothstep( edge - 1.2, edge, row_i );
        w *= 1.0 + 0.35 * live;
        float d = min( legD( cell_f, -1.0, w ), legD( cell_f, 1.0, w ) );
        float stitch = smoothstep( 0.02, -0.01, d );
        // Rounded shading across the yarn: bright along the top of the loop.
        float round_ = smoothstep( 0.0, -w, d );
        vec3  loop = yarn * ( 0.5 + 0.75 * round_ );
        loop += vec3( 1.0, 0.97, 0.9 ) * smoothstep( -w * 0.7, -w, d ) * 0.35 * lamp;
        // The shadow the stitch casts into the row below.
        float shade = smoothstep( 0.06, 0.0, d + 0.05 ) * ( 1.0 - stitch );
        // The fibre halo: fine fuzz on the treble.
        float fuzz = smoothstep( 0.09, 0.0, d ) * ( 0.25 + 0.5 * hi ) * 0.25;
        col = mix( col, col * 0.55, shade * exists );
        col = mix( col, loop * lamp, stitch * exists );
        col += yarn * fuzz * exists * ( 0.5 + 0.5 * valueNoise2( p * 220.0 ) );
        // The needle glint on the live row, on the kick.
        col += vec3( 1.0, 0.98, 0.92 ) * stitch * live * exists * audioKick * 0.5;
    }
    // The needles: two steel rods lying across the live row.
    float needle_y = -0.5 + ( edge + 0.9 ) / rows;
    for ( int k = 0; k < 2; ++k )
    {
        float ny = needle_y + float( k ) * 0.022;
        float nd = abs( p.y - ny );
        float on = smoothstep( 0.009, 0.005, nd ) * step( abs( p.x ), aspect * 0.47 );
        vec3  steel = vec3( 0.72, 0.74, 0.78 ) * ( 0.6 + 0.5 * lamp );
        steel += vec3( 1.0 ) * smoothstep( 0.004, 0.0, abs( p.y - ny + 0.002 ) ) * ( 0.3 + 0.6 * hi );
        col = mix( col, steel, on * smoothstep( 1.0, 0.85, prog ) );
        // The point at each end.
        col = mix( col, steel * 1.1,
                   smoothstep( 0.02, 0.0, length( p - vec2( aspect * 0.47, ny ) ) ) * smoothstep( 1.0, 0.85, prog ) );
    }
    // The ball of yarn at the bottom corner, with the working strand.
    vec2  ball_c = vec2( aspect * 0.36, -0.4 );
    float br = length( p - ball_c );
    float ball = smoothstep( 0.1, 0.095, br );
    int   cls2 = int( mod( floor( edge / band_w ) * 3.0 + 1.0, 12.0 ) );
    vec3 ball_col = mix( imgPalette( hue * 0.159 + float( cls2 ) / 12.0 ) * 1.25 + 0.12, vec3( 0.8, 0.75, 0.68 ), 0.3 );
    ball_col *= 0.55 + 0.6 * sqrt( max( 1.0 - br / 0.1, 0.0 ) );
    // Wound strands across the ball.
    ball_col *= 0.85 + 0.3 * sin( ( p.x - ball_c.x ) * 90.0 + ( p.y - ball_c.y ) * 40.0 );
    col = mix( col, ball_col * lamp, ball );
    // The working strand from the ball up to the needle.
    vec2  a = ball_c + vec2( -0.05, 0.08 ), b = vec2( aspect * 0.2, needle_y );
    vec2  dd = b - a;
    float t = clamp( dot( p - a, dd ) / dot( dd, dd ), 0.0, 1.0 );
    vec2  on2 = a + dd * t + vec2( 0.0, -0.06 * sin( t * 3.14159 ) );
    col = mix( col, ball_col * 1.1 * lamp, smoothstep( 0.006, 0.003, length( p - on2 ) ) );
    col *= 0.9 + 0.2 * audioLevel;

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
