#version 330 core
/*****************************************************************************\
 *                              QuillingCoils.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  QUILLING COILS: strips of paper rolled into spirals: every cell of a grid holds a coil in the colour of the
 *  photo at that place, and the coils roll up and down, their winding count swelling and falling, the tape shaded
 *  round its edge so each reads as a rolled strip.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the number of windings of every coil
 *    audioPhase      -> the coils turn (integrated)
 *
 *  Knobs: cellsP (how many coils), tapeP (the tape's width), hueP.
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

uniform float cellsP; ///< Cells knob: how many coils, 0..1.
uniform float tapeP;  ///< Tape knob: the tape's width, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    float t = sceneTime * 0.3 + 2.0 * audioPhase;
    float N = 6.0 + 8.0 * clamp( cellsP, 0.0, 1.0 );
    vec2  q = p * N;
    vec2  cell = floor( q );
    vec2  f = fract( q ) - 0.5;
    vec3  c = imgLod( ( cell + 0.5 ) / N * 0.8 + 0.5, 2.0 );
    float rho = length( f ) * 2.0;
    float ph = atan( f.y, f.x ) / 6.2831853 + 0.5;
    float turns = 3.0 + 4.0 * clamp( audioSwell, 0.0, 1.0 );
    float dir = mod( cell.x + cell.y, 2.0 ) < 0.5 ? 1.0 : -1.0;
    float s = rho * turns - dir * ( ph + 0.12 * t );
    float tape = 0.45 + 0.4 * clamp( tapeP, 0.0, 1.0 );
    float fr = fract( s );
    float strip = smoothstep( 0.0, 0.08, fr ) * smoothstep( tape + 0.08, tape, fr );
    float shade = sin( 3.14159265 * clamp( fr / tape, 0.0, 1.0 ) );
    float inside = smoothstep( 1.0, 0.92, rho );
    vec3  paper = c * ( 0.55 + 0.7 * shade );
    vec3  ground = imgLod( p * 0.8 + 0.5, 4.5 ) * 0.35;
    vec3  col = mix( ground, paper, strip * inside );
    finish( col * 1.1 );
}
