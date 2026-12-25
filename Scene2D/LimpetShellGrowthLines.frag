#version 330 core
/*****************************************************************************\
 *                              LimpetShellGrowthLines.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  LIMPET SHELL GROWTH LINES: limpets: growth lines in concentric bands, with radial ribs; the photo shows in the
 *  zones of different years, and the bands grow.
 *
 *  A cone seen from above: bands whose width follows a slow rhythm (good and bad years), a rib every few degrees
 *  that is raised at the lines, and a conical shading; the photo is read at the radius of each band.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the width of the bands breathes
 *    sceneAdvance -> the shell grows outwards (the bands run outward): the music carries it (integrated)
 *    audioKick    -> the growth lines light up (light only)
 *
 *  Knobs: sizeP (the number of ribs), hueP.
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
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).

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
    float r = length( p ) + 1e-4;
    float th = atan( p.y, p.x );
    float g = 0.008 * sceneTime + 1.2 * sceneAdvance;
    float K = 14.0 + 6.0 * clamp( audioSwell, 0.0, 1.0 );
    float u = r * K - g + 0.5 * sin( 5.0 * r * K * 0.3 ) * 0.5;
    float band = floor( u );
    float fb = fract( u );
    float nr = 18.0 + 30.0 * clamp( sizeP, 0.0, 1.0 );
    // a whole number of ribs round the shell: between two numbers the one melts into the other
    float n0 = floor( nr ), bow = 0.3 * sin( band );
    float rib = 0.5
                + 0.5 * mix( cos( n0 * th + bow ), cos( ( n0 + 1.0 ) * th + bow ), smoothstep( 0.0, 1.0, nr - n0 ) );
    float line = smoothstep( 0.0, 0.1, fb ) * ( 1.0 - smoothstep( 0.0, 0.35, 1.0 - fb ) * 0.0 );
    float edge = 1.0 - smoothstep( 0.0, 0.12, fb );
    float cone = 1.0 - 0.55 * smoothstep( 0.0, 0.65, r );
    vec2  pr = rot2( 0.05 * band ) * p;
    vec3  c = imgLod( pr * 0.85 + 0.5 + 0.0, 0.8 );
    c = mix( vec3( luma( c ) ), c, 1.3 );
    float tone = 0.65 + 0.4 * mod( band, 2.0 ) * 0.5;
    vec3  col = c * tone * ( 0.7 + 0.45 * rib ) * cone * 1.25;
    col = mix( col, vec3( 0.9, 0.85, 0.75 ) * luma( c ) * ( 1.0 + 0.6 * clamp( audioKick, 0.0, 1.0 ) ), edge * 0.5 );
    finish( col );
}
