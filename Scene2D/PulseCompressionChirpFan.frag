#version 330 core
/*****************************************************************************\
 *                              PulseCompressionChirpFan.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PULSE COMPRESSION CHIRP FAN: the pulse compression of radar: a linear chirp is convolved with its mirror image,
 *  and a long wave becomes a narrow peak; the photo lies in strips that begin as chirps and end as spikes.
 *
 *  Each strip is a plot of its own signal, in the colour of the photo where it passes, and its compression runs
 *  through the strips as a slow wave, so the picture alternates between long waves and sharp peaks.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the compression wave runs through the strips (integrated)
 *    audioSwell   -> the length of the chirps (and the height of the peaks)
 *
 *  Knobs: sizeP (the number of strips), hueP.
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
    float rows = 8.0 + 8.0 * clamp( sizeP, 0.0, 1.0 );
    float row = floor( q.y * rows );
    float fy = fract( q.y * rows );
    float ph = 0.02 * audioAdvance + 0.025 * sceneTime - row * 0.045;
    float c = 0.5 - 0.5 * cos( 6.2831853 * ph );
    float x0 = 0.5 + 0.3 * sin( 0.7 * row + 0.1 * sceneTime ) + 0.0;
    float dx = q.x - x0;
    float kch = 900.0 + 1400.0 * clamp( audioSwell, 0.0, 1.0 );
    float env_w = mix( 0.35, 0.05, c );
    float env = exp( -dx * dx / ( env_w * env_w ) );
    float chirp = cos( kch * dx * dx ) * env;
    float peak = exp( -dx * dx / 0.0008 ) * 1.1;
    float s = mix( chirp, peak, smoothstep( 0.55, 1.0, c ) );
    float yv = 0.5 + 0.38 * s * ( 0.5 + 0.5 * mix( 1.0, 1.6, c ) );
    float d = abs( fy - yv );
    float line = 1.0 - smoothstep( 0.02, 0.06, d );
    vec3  ph3 = imgLod( vec2( q.x * 0.85 + 0.075, ( row + fy ) / rows * 0.85 + 0.075 ), 1.5 );
    ph3 = mix( vec3( luma( ph3 ) ), ph3, 1.5 );
    vec3  base = imgLod( vec2( q.x, q.y ) * 0.85 + 0.075, 2.5 ) * 0.14;
    float gl = exp( -d * d / 0.004 ) * 0.35;
    vec3  col = base + ph3 * ( line + gl ) * 1.4;
    float edge = smoothstep( 0.0, 0.04, fy ) * ( 1.0 - smoothstep( 0.96, 1.0, fy ) );
    finish( col * ( 0.6 + 0.4 * edge ) );
}
