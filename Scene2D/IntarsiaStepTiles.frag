#version 330 core
/*****************************************************************************\
 *                              IntarsiaStepTiles.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  INTARSIA STEP TILES: intarsia in the style of tumbling blocks: rhombs of three woods make a pile of cubes; the
 *  photo is rastered into diamonds and every rhomb is turned to one of three sides.
 *
 *  The three sides of a cube are light, middle and dark; the photo gives the tone and the hue of each cube, and the
 *  cubes turn slowly: the borders between their faces wander round.
 *
 *  Audio Reactivity (structure, not only light):
 *    sceneAdvance -> the cubes turn (the face borders wander round): the music carries the turn (integrated)
 *    audioKick    -> the top faces and the face borders light up (light only)
 *    audioSwell   -> the contrast between the three faces
 *
 *  Knobs: sizeP (the size of the cubes), hueP.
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
    float S = ( 0.07 + 0.07 * clamp( sizeP, 0.0, 1.0 ) );
    vec2  q = p / S;
    vec2  r = vec2( 1.0, 1.7320508 );
    vec2  h = r * 0.5;
    vec2  a = mod( q, r ) - h;
    vec2  b = mod( q - h, r ) - h;
    vec2  gv = dot( a, a ) < dot( b, b ) ? a : b;
    vec2  id = q - gv;
    float ang = atan( gv.y, gv.x ) + 2.5 * sceneAdvance + 0.008 * sceneTime + 1.5707963;
    float sec = floor( mod( ang / 6.2831853 + 8.0, 1.0 ) * 3.0 );
    float fs = fract( mod( ang / 6.2831853 + 8.0, 1.0 ) * 3.0 );
    vec3  c = imgLod( ( id * S ) * 0.85 + 0.5, 1.2 );
    float ct = 0.35 + 0.35 * clamp( audioSwell, 0.0, 1.0 );
    float tone = sec < 0.5 ? 1.05 * ( 1.0 + 0.35 * clamp( audioKick, 0.0, 1.0 ) )
                           : ( sec < 1.5 ? 1.0 - ct * 0.55 : 1.0 - ct * 1.1 );
    float hexd = max( abs( gv.x ) * 0.8660254 + abs( gv.y ) * 0.5, abs( gv.y ) );
    float edge = smoothstep( 0.5, 0.44, hexd );
    float seam = smoothstep( 0.0, 0.05, fs ) * ( 1.0 - smoothstep( 0.95, 1.0, fs ) );
    vec3  col = c * tone * ( 0.7 + 0.3 * seam ) + c * ( 1.0 - seam ) * 0.45 * clamp( audioKick, 0.0, 1.0 );
    finish( col * edge * 1.25 + ( 1.0 - edge ) * vec3( 0.03 ) );
}
