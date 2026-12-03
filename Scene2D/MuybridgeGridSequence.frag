#version 330 core
/*****************************************************************************\
 *                              MuybridgeGridSequence.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MUYBRIDGE GRID SEQUENCE: a grid of image fields like Muybridge's series photographs: every field shows the photo
 *  at a later moment of its own movement (zoom, turn, shift), and the fields run through time one after another in
 *  rows, so the whole grid is one slow movement cut into steps.
 *
 *  The movement is the same in every field, only its moment differs.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the time that passes between fields and the running of the series (integrated)
 *    audioSwell   -> the size of the movement
 *
 *  Knobs: sizeP (the number of fields), hueP.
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
    float cols = 3.0 + floor( 2.99 * clamp( sizeP, 0.0, 1.0 ) );
    float rows = cols - 1.0;
    vec2  g = vec2( ( p.x / 1.78 + 0.5 ) * cols, ( p.y + 0.5 ) * rows );
    vec2  ci = floor( g );
    vec2  f = fract( g ) - 0.5;
    float idx = ci.y * cols + ci.x;
    float t = 0.05 * audioAdvance + 0.06 * sceneTime - idx * 0.35;
    float A = 0.25 + 0.3 * clamp( audioSwell, 0.0, 1.0 );
    float z = 1.0 + A * 0.4 * sin( t );
    float r = A * 0.5 * sin( 0.7 * t + 1.0 );
    vec2  sh = A * 0.12 * vec2( sin( 1.3 * t ), cos( 0.9 * t ) );
    vec2  q = rot2( r ) * ( f * vec2( 1.78 / cols * 1.0, 1.0 / rows * 1.0 ) * 1.0 ) / z;
    vec2  uv = q * vec2( cols * 0.55, rows * 0.7 ) + 0.5 + sh;
    vec3  c = imgLod( uv, 0.6 );
    float fr = smoothstep( 0.0, 0.03, 0.5 - abs( f.x ) ) * smoothstep( 0.0, 0.03, 0.5 - abs( f.y ) );
    vec3  line = vec3( 0.04 );
    finish( mix( line, c * 1.15, fr ) );
}
