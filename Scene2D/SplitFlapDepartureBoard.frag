#version 330 core
/*****************************************************************************\
 *                              SplitFlapDepartureBoard.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SPLIT FLAP DEPARTURE BOARD: the old mechanical board of an airport hall.
 *
 *  Each character is a stack of hinged flaps; when a cell changes it riffles through the alphabet, the top half
 *  falling over the bottom in a smooth rotation, then settles.  Rows change one after another on the scene clock,
 *  and a whole column riffles on the kick. The photo shows through the glass as the hall behind.  Camera fixed.
 *
 *  Audio Reactivity:
 *    sceneAdvance -> rows update, flaps turn (continuous)
 *    audioKick    -> one column riffles (light -- the flap motion is smooth)
 *    audioChroma[12] -> the colour of the lit rows (light)
 *    audioSwell   -> hall light (slow)
 *    audioLevel   -> brightness
 *
 *  Per-activation variety: colsP, rowsP, hueP.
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
uniform float audioAdvance;    ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                               ///< backwards).
uniform float audioChroma[12]; ///< Pitch-class energies (12 values).
uniform float audioKick;       ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell;      ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioLevel;      ///< Overall loudness, 0..1.
uniform float audioChromaHue;  ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;    ///< Mood valence: 0 dark .. 1 bright.
uniform float audioBassSlow;   ///< The low band over about a second, 0..1: geometry may follow it (rule V7d).

uniform float colsP; ///< Cols knob, 0..1.
uniform float rowsP; ///< Rows knob, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  A glyph: a blocky mark inside the flap, different for every character index.
 *
 * @param q   The point in the flap (0..1). (in)
 * @param ch  Character index. (in)
 *
 * @return
 *   The glyph's coverage.
 *
 * Not a font -- a departure board seen from the hall is mostly pattern anyway, and this keeps it continuous under the
 * flap fold.
 **/
float glyph( vec2 q, float ch )
{
    q = clamp( q, 0.0, 1.0 );
    float m = 0.0;
    for ( int k = 0; k < 5; ++k )
    {
        float fk = float( k );
        float h = hash11( ch * 7.3 + fk * 3.1 );
        float h2 = hash11( ch * 11.7 + fk * 5.9 );
        vec2  c = vec2( 0.28 + 0.44 * h, 0.2 + 0.6 * h2 );
        vec2  sz = vec2( 0.07 + 0.1 * hash11( ch * 3.7 + fk ), 0.05 + 0.13 * hash11( ch * 5.1 + fk ) );
        vec2  d = abs( q - c ) - sz;
        m = max( m, smoothstep( 0.02, 0.0, max( d.x, d.y ) ) );
    }
    // A baseline stroke so every glyph shares a family look.
    m = max( m, smoothstep( 0.03, 0.0, abs( q.y - 0.5 ) - 0.06 ) * step( 0.22, q.x ) * step( q.x, 0.78 )
                    * step( 0.4, hash11( ch * 2.3 ) ) );
    return m;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  uv = gl_FragCoord.xy / resolution;
    vec2  p = ( uv - 0.5 ) * vec2( aspect, 1.0 );

    float hue = ( hueP > 0.001 ) ? hueP : 0.0;
    float cols = 10.0 + floor( clamp( colsP, 0.0, 1.0 ) * 8.0 ); // once per activation
    float rows = 6.0 + floor( clamp( rowsP, 0.0, 1.0 ) * 5.0 );
    float light = 0.6 + 0.6 * clamp( audioSwell, 0.0, 1.0 );
    float clock = sceneAdvance * 0.5 + sceneTime * 0.1;

    // The hall behind the board: the photo, dim, seen past the frame.
    vec3 col = img( uv ) * mix( vec3( 0.2 ), imgPalette( hue * 0.159 + 0.6 ) * 0.4, 0.5 ) * light * 0.5;
    // The board panel.
    vec2  board = vec2( aspect * 0.46, 0.42 );
    float on_board = step( abs( p.x ), board.x ) * step( abs( p.y ), board.y );
    vec3  case_col = mix( vec3( 0.1, 0.1, 0.11 ), imgPalette( hue * 0.159 + 0.05 ) * 0.2, 0.4 );
    col = mix( col, case_col * light, on_board );
    // Cell lattice.
    vec2 cell = vec2( 2.0 * board.x / cols, 2.0 * board.y / rows );
    vec2 g = ( p + board ) / cell;
    vec2 ci = floor( g );
    vec2 cf = fract( g );
    if ( on_board > 0.5 && ci.x >= 0.0 && ci.y >= 0.0 && ci.x < cols && ci.y < rows )
    {
        float row = ci.y;
        float col_idx = ci.x;
        // Each row updates in its turn, one row at a time, on the clock.
        float row_turn = clock * 0.25 + row * 0.37;
        float phase = fract( row_turn );
        // A riffle: it runs for the first part of the row's slot, then holds.
        // The number of characters it steps through is fixed per update.
        float upd = floor( row_turn );
        float steps = 3.0 + floor( hash21( vec2( row, upd ) ) * 9.0 );
        float kick_col = floor( fract( clock * 0.11 + 0.3 ) * cols ); // the column the kick riffles
        float kick_here = ( abs( col_idx - kick_col ) < 0.5 ) ? audioKick : 0.0;
        // (a slow twin for what places things: rule V7d, 03.12.2026)
        float kick_here_s = ( abs( col_idx - kick_col ) < 0.5 ) ? audioBassSlow : 0.0;
        float riffle = smoothstep( 0.45, 0.0, phase ) + 0.6 * kick_here;
        // The flap angle: a continuous saw over the steps, so the top half
        // is always mid-fall somewhere and never snaps.
        float t = phase * steps * 3.0 + col_idx * 0.13 + kick_here_s * 6.0;
        float sub = fract( t );
        float ch_now = floor( t ) + row * 5.0 + col_idx * 3.0;
        float fold = riffle * ( 1.0 - smoothstep( 0.0, 1.0, sub ) ); // 1 = flat, 0 = fallen
        // Cell background and its lit colour: the row's chroma class.
        int   cls = int( mod( row * 2.0 + 1.0, 12.0 ) );
        float e = clamp( audioChroma[cls] * 1.5, 0.0, 1.0 );
        vec3  flap_col = mix( vec3( 0.07, 0.07, 0.08 ), imgPalette( hue * 0.159 + float( cls ) / 12.0 ) * 0.5,
                              0.35 + 0.5 * e );
        vec3  ink_col = mix( vec3( 0.88, 0.87, 0.8 ), imgPalette( hue * 0.159 + float( cls ) / 12.0 ) * 1.4 + 0.3,
                             0.35 + 0.4 * e );
        // Two halves.  The top half of the NEXT character is falling over
        // the top half of the current one; the bottom half is already the
        // next character once the fold passes the middle.
        vec2  q = vec2( cf.x, cf.y );
        float top_half = step( 0.5, q.y );
        vec2  gq = vec2( ( q.x - 0.12 ) / 0.76, ( q.y - 0.1 ) / 0.8 );
        float ch_top = mix( ch_now + 1.0, ch_now, fold );
        float ch_bot = ch_now;
        // The falling leaf: compress the top half vertically as it turns.
        vec2 gq_top = gq;
        gq_top.y = 0.5 + ( gq.y - 0.5 ) / max( fold * 0.95 + 0.05, 0.06 );
        float ink = top_half > 0.5 ? glyph( gq_top, ch_top ) : glyph( gq, ch_bot );
        vec3  cell_col = mix( flap_col * light, ink_col * light, ink * 0.95 );
        // The split line and the flap shadow just under it.
        cell_col *= 1.0 - 0.55 * smoothstep( 0.02, 0.0, abs( q.y - 0.5 ) );
        cell_col *= 1.0 - 0.35 * smoothstep( 0.14, 0.0, 0.5 - q.y ) * ( 1.0 - fold ) * step( q.y, 0.5 );
        // Cell gap.
        float gap = smoothstep( 0.03, 0.06, min( min( q.x, 1.0 - q.x ), min( q.y, 1.0 - q.y ) ) );
        cell_col = mix( case_col * light * 0.7, cell_col, gap );
        col = mix( col, cell_col, on_board );
        // The glass in front: a soft diagonal reflection of the hall.
        col += img( clamp( vec2( uv.x * 0.4 + 0.3, uv.y * 0.4 + 0.4 ), 0.0, 1.0 ) )
               * smoothstep( 0.35, 0.0, abs( p.x * 0.6 + p.y - 0.15 ) ) * 0.06 * light;
    }
    // The board's frame and the mounting rail above it.
    float frame = smoothstep( 0.012, 0.0, abs( max( abs( p.x ) - board.x, abs( p.y ) - board.y ) ) );
    col = mix( col, vec3( 0.32, 0.33, 0.35 ) * light, frame );
    float rail = smoothstep( 0.014, 0.008, abs( p.y - board.y - 0.06 ) );
    col = mix( col, vec3( 0.22, 0.23, 0.25 ) * light, rail );
    col *= 0.85 + 0.3 * audioLevel;

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
