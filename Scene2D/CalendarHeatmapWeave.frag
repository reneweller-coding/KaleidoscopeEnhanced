#version 330 core
/*****************************************************************************\
 *                              CalendarHeatmapWeave.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CALENDAR HEATMAP WEAVE: a calendar heat map: the rows are weekdays, the columns weeks, and the cells show the
 *  photo in stripes by brightness; the weave winds like a coil spring across the surface in days, each weekday
 *  shifted against the one before.
 *
 *  The length of the week glides, so the cells stretch slowly.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhrasePos -> the length of a week breathes once a phrase (periodic)
 *    audioAdvance   -> the coil runs along (integrated)
 *
 *  Knobs: sizeP (the number of weeks in view), hueP.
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
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioPhrasePos; ///< Position within the current 8-bar phrase, 0..1.

uniform float sizeP; ///< Size knob, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
/**  House finish: loudness brightness and the soft highlight roll-off.
 *
 * @param col  The scene's colour; written to fragColor after the finish. (in)
 **/
void finish( vec3 col )
{
    col *= 0.9 + 0.2 * audioLevel;
    vec3 t = max( col, 0.0 );
    t /= 1.0 + 0.35 * max( t.r, max( t.g, t.b ) );
    fragColor = vec4( clamp( t, 0.0, 1.0 ), 1.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  q = gl_FragCoord.xy / resolution;
    float W0 = 14.0 + 16.0 * clamp( sizeP, 0.0, 1.0 );
    float W = W0 * ( 1.0 + 0.18 * sin( 6.2831853 * audioPhrasePos ) );
    float rows = 7.0;
    float ry = q.y * rows;
    float r = floor( ry );
    float fy = fract( ry );
    // (The rows slide in weeks of the unbreathed length: the slide -- a clock that only grows -- times a week's
    // length on the phrase moved every row by the slide so far times each change of the length; 04.12.2026.)
    float slide = ( 0.14 * r * W + ( 0.02 * audioAdvance + 0.03 * sceneTime ) * W0 ) * 0.5;
    float cx = q.x * W + slide;
    float c = floor( cx );
    float fx = fract( cx );
    vec2  cen = vec2( ( c + 0.5 - slide ) / W, ( r + 0.5 ) / rows );
    // (the photo over about a quarter of a day's cell, level 5: at level 1.5 the place a day reads crossed the
    // photo's fine detail as the weeks breathe, and its bars went on and off from frame to frame -- 37 frames of a
    // blinking tile in 22 s on the bench with the event piece, 04.12.2026)
    vec3  ph = imgLod( ( cen - 0.5 ) * vec2( resolution.x / resolution.y, 1.0 ) * 0.85 + 0.5, 5.0 );
    float l = luma( ph );
    float bars = 3.0;
    float bi = floor( fx * bars );
    float bf = fract( fx * bars );
    float thr = ( bi + 0.5 ) / bars;
    float fill = smoothstep( thr - 0.2, thr + 0.2, l * 1.05 );
    float bar = smoothstep( 0.0, 0.12, bf ) * ( 1.0 - smoothstep( 0.88, 1.0, bf ) ) * smoothstep( 0.08, 0.2, fy )
                * ( 1.0 - smoothstep( 0.8, 0.92, fy ) );
    vec3  col = mix( vec3( 0.05 ), ph * 1.3, fill * bar );
    col += vec3( 0.1 ) * ( 1.0 - fill ) * bar;
    finish( col );
}
