#version 330 core
/*****************************************************************************\
 *                              StepSequencerGrid.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  STEP SEQUENCER GRID: the front panel of a step sequencer.
 *
 *  Rows are voices, columns are steps, and every cell is a lit pad with the photo showing through its window.  The
 *  playhead sweeps the grid on the scene clock -- steadily, so it never snaps -- and a pad brightens when the
 *  playhead is over it and its own voice is sounding.  The chroma classes give each row its colour, the spectrum
 *  bands the pad glow, and the kick lights the current column.  Camera fixed on the panel.
 *
 *  Audio Reactivity:
 *    sceneAdvance      -> the playhead sweeps (continuous)
 *    audioChroma[12]   -> the row colours and which rows are active (light)
 *    audioSpectrumSlow[32] -> the pad glow (light)
 *    audioKick         -> the column under the playhead (light, 40 %)
 *    audioSwell        -> the panel light (slow)
 *
 *  Per-activation variety: stepsP, voicesP, hueP.
 *
 *  @author René Weller
 */
out vec4          fragColor;     ///< The pixel's colour (output).
uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneAdvance;          ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float sceneTime;             ///< Seconds since this scene was activated.
uniform float audioAdvance;          ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                     ///< backwards).
uniform float audioChroma[12];       ///< Pitch-class energies (12 values).
uniform float audioSpectrumSlow[32]; ///< The spectrum bands over about a second, 0..1.
uniform float audioSwell;            ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioKick;             ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioHigh;             ///< High band level, 0..1.
uniform float audioLevel;            ///< Overall loudness, 0..1.
uniform float audioChromaHue;        ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;          ///< Mood valence: 0 dark .. 1 bright.

uniform float stepsP;  ///< Steps knob, 0..1.
uniform float voicesP; ///< Voices knob, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  uv = gl_FragCoord.xy / resolution;
    vec2  p = ( uv - 0.5 ) * vec2( aspect, 1.0 );

    float hue = ( hueP > 0.001 ) ? hueP : 0.0;
    float steps = 8.0 + 8.0 * floor( 1.0 + clamp( stepsP, 0.0, 1.0 ) ); // 16 or 24 steps
    float voices = 5.0 + floor( clamp( voicesP, 0.0, 1.0 ) * 4.0 );
    float panel_light = 0.65 + 0.55 * clamp( audioSwell, 0.0, 1.0 );
    float hi = clamp( audioHigh * 2.0, 0.0, 1.0 );
    float clock = sceneAdvance * 0.6 + sceneTime * 0.12;

    // The panel: brushed anodised aluminium with the photo as its silkscreen.
    vec3 panel = vec3( 0.2, 0.21, 0.23 );
    panel = mix( panel, img( uv ) * 0.5, 0.25 );
    panel *= 0.9 + 0.12 * sin( p.y * 600.0 );
    vec3 col = panel * panel_light;

    // The grid.
    float gw = aspect * 0.9, gh = 0.62;
    vec2  g = vec2( ( p.x + gw * 0.5 ) / gw * steps, ( 0.34 - p.y ) / gh * voices );
    vec2  gi = floor( g );
    vec2  gf = fract( g );
    float in_grid = step( 0.0, gi.x ) * step( gi.x, steps - 1.0 ) * step( 0.0, gi.y ) * step( gi.y, voices - 1.0 );
    // The playhead: a steady sweep, and a soft width so it never flickers.
    float head = fract( clock * 0.12 ) * steps;
    // (the distance to the head around the loop since 04.12.2026: at the wrap the lit column jumped from the last
    // step to the first in one frame)
    float hd = gi.x + 0.5 - head;
    hd -= steps * floor( hd / steps + 0.5 );
    float at_head = exp( -pow( hd * 1.4, 2.0 ) );
    if ( in_grid > 0.5 )
    {
        int   cls = int( mod( gi.y * 2.0 + 1.0, 12.0 ) );
        float e = clamp( audioChroma[cls] * 1.6, 0.0, 1.0 );
        int   band = int( mod( gi.x + gi.y * 5.0, 32.0 ) );
        // (on the slowed bands since 04.12.2026: on the fast spectrum the pads blinked with every note)
        float be = clamp( audioSpectrumSlow[band] * 1.6, 0.0, 1.0 );
        vec3  row_col = imgPalette( hue * 0.159 + float( cls ) / 12.0 ) * 1.4 + 0.15;
        // The step pattern: which pads are switched on, fixed per activation.
        // (faded over a margin of the chroma since 04.12.2026: switched by step(), a pad went from white to dark in
        // one frame when its row's pitch class moved -- 9 jumps up to 7.0 on the catalogue bench with the event piece)
        float on = smoothstep( 0.47 - 0.2 * e, 0.63 - 0.2 * e, hash21( vec2( gi.x, gi.y * 3.0 + 1.0 ) ) );
        // The pad body: a rounded square with the photo in its window.
        vec2  q = gf - 0.5;
        float pad = smoothstep( 0.44, 0.4, max( abs( q.x ), abs( q.y ) ) );
        vec3  window = img( clamp( vec2( gi.x / steps, gi.y / voices ) + q * 0.06 + 0.2, 0.0, 1.0 ) );
        vec3  pad_col = mix( vec3( 0.13, 0.14, 0.15 ), window * 0.5, 0.35 );
        // Lit: on-pads glow with their band, and the playhead lifts them.
        float lit = on * ( 0.25 + 0.75 * be ) * ( 0.35 + 1.1 * at_head );
        pad_col += row_col * lit;
        pad_col += row_col * lit * at_head * ( 0.3 + 0.12 * audioKick ) * 0.6; // (1.1 until 04.12.2026)
        // The pad's own bevel and its lens highlight.
        pad_col *= 0.7 + 0.5 * smoothstep( 0.44, 0.3, max( abs( q.x ), abs( q.y ) ) );
        pad_col += vec3( 1.0 ) * smoothstep( 0.1, 0.0, length( q - vec2( -0.18, 0.18 ) ) )
                   * ( 0.25 + 0.1 * hi ) // (0.1 + 0.4 until 04.12.2026)
                   * ( 0.3 + on * 0.7 );
        col = mix( col, pad_col * panel_light, pad );
        // The dark seat each pad sits in.
        col = mix( col, panel * 0.45 * panel_light,
                   smoothstep( 0.5, 0.44, max( abs( q.x ), abs( q.y ) ) ) * ( 1.0 - pad ) );
    }
    // The playhead bar over the whole column, faint.
    // (around the loop as the pads, and the kick 40 % over it, since 04.12.2026: the bar leapt from the right
    // edge to the left at the wrap, and 0.12 + 0.4 on the kick flashed it)
    float head_x = ( head / steps - 0.5 ) * gw;
    float bx = p.x - head_x;
    bx -= gw * floor( bx / gw + 0.5 );
    col += vec3( 0.8, 0.9, 1.0 ) * exp( -abs( bx ) * 26.0 ) * step( abs( p.y - 0.03 ), 0.34 )
           * ( 0.12 + 0.048 * audioKick );
    // The transport row along the bottom: buttons and a level meter.
    float ty = -0.4;
    for ( int k = 0; k < 4; ++k )
    {
        float fk = float( k );
        vec2  bc = vec2( -aspect * 0.4 + fk * 0.08, ty );
        float b = smoothstep( 0.026, 0.022, max( abs( p.x - bc.x ), abs( p.y - bc.y ) ) );
        vec3  b_col = vec3( 0.28, 0.29, 0.31 );
        if ( k == 0 )
            b_col = mix( b_col, vec3( 0.2, 0.9, 0.35 ), 0.6 ); // run
        if ( k == 1 )
            b_col = mix( b_col, vec3( 0.9, 0.7, 0.2 ), 0.4 );
        col = mix( col, b_col * panel_light * ( 0.7 + 0.28 * hi * float( k == 0 ) ), b ); // (0.5 until 04.12.2026)
    }
    // The meter: eight segments driven by the level.
    for ( int k = 0; k < 8; ++k )
    {
        float fk = float( k );
        vec2  mc = vec2( aspect * 0.42 - fk * 0.035, ty );
        float seg = smoothstep( 0.014, 0.01, max( abs( p.x - mc.x ) * 1.6, abs( p.y - mc.y ) ) );
        // (a segment fades in over a margin since 04.12.2026, it switched)
        float lit = smoothstep( fk / 8.0 - 0.04, fk / 8.0 + 0.04, clamp( audioSwell * 1.4, 0.0, 1.0 ) );
        vec3  seg_col = mix( vec3( 0.2, 0.9, 0.3 ), vec3( 1.0, 0.35, 0.2 ), fk / 7.0 );
        col = mix( col, mix( vec3( 0.12 ), seg_col, lit ) * panel_light, seg );
    }
    // The panel edge and its screws.
    float edge = smoothstep( 0.012, 0.0, abs( max( abs( p.x ) - aspect * 0.47, abs( p.y ) - 0.46 ) ) );
    col = mix( col, vec3( 0.12, 0.12, 0.14 ), edge );
    col *= 0.9 + 0.2 * audioLevel;

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
