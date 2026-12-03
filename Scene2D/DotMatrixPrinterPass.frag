#version 330 core
/*****************************************************************************\
 *                              DotMatrixPrinterPass.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  DOT MATRIX PRINTER PASS: a dot-matrix printer: the head runs over the picture line by line and sets nine needle
 *  dots to a column by the brightness; the lines are offset, a band of light runs after the head, and the photo
 *  stands in coarse dots and ribs, in its own colours on grey paper.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the dots' size
 *    audioAdvance    -> the head's pass (integrated)
 *
 *  Knobs: rowsP (how many printed lines), hueP.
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
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float rowsP; ///< Rows knob: how many printed lines, 0..1.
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
/**  Saturation of a colour, 0..1.
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The saturation, 0..1.
 **/
float satOf( vec3 c )
{
    float mx = max( c.r, max( c.g, c.b ) );
    return ( mx - min( c.r, min( c.g, c.b ) ) ) / max( mx, 1e-3 );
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
    vec2  p = screenP();
    vec2  uv = p * 0.8 + 0.5;
    float t = 0.08 * sceneTime + 0.6 * audioAdvance;
    float lines = 8.0 + 8.0 * clamp( rowsP, 0.0, 1.0 );
    float ly = p.y * lines;
    float li = floor( ly );
    float fy = fract( ly );
    float pin = floor( fy * 9.0 );
    float fp = fract( fy * 9.0 ) - 0.5;
    float W = 150.0;
    float xoff = 0.5 * mod( li, 2.0 ) + 0.3 * mod( pin, 2.0 );
    float x = p.x * W + xoff;
    float cx = floor( x );
    vec2  cp = vec2( ( cx + 0.5 - xoff ) / W, ( li + ( pin + 0.5 ) / 9.0 ) / lines );
    vec3  c = imgLod( cp * 0.8 + 0.5, 1.5 );
    float ink = clamp( 0.3 + 0.9 * ( 1.0 - luma( c ) ) + 0.7 * satOf( c ), 0.05, 1.0 );
    float r = ( 0.34 + 0.16 * clamp( audioSwell, 0.0, 1.0 ) ) * sqrt( ink );
    vec2  f = vec2( fract( x ) - 0.5, fp );
    float dotm = smoothstep( r, r * 0.65, length( f ) );
    float head_y = fract( t * 0.3 ) * 1.4 - 0.7;
    float head = exp( -pow( ( p.y - head_y ) / 0.07, 2.0 ) );
    vec3  paper = vec3( 0.86, 0.84, 0.78 );
    vec3  col = mix( paper, clamp( mix( vec3( luma( c ) ), c, 1.7 ), 0.0, 1.0 ) * 0.85, dotm ) * ( 1.0 + 0.3 * head );
    finish( col );
}
