#version 330 core
/*****************************************************************************\
 *                              FlipDotWaveBoard.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  FLIP DOT WAVE BOARD: a flip-dot display: every dot is a two-sided disc (bright and dark) that turns over; the
 *  photo stands there as the threshold of its brightness, and a slow wave of the threshold runs through the board
 *  so that rows of discs turn over one after the other: the picture appears as a travelling flip front.
 *
 *  The discs are seen edge-on while they turn, so the front is a thin band of slivers.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the threshold glides with the harmony (integrated)
 *    audioAdvance     -> the wave runs on
 *    audioSwell       -> the depth of the wave
 *
 *  Knobs: sizeP (the size of the discs), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;        ///< Seconds since this scene was activated.
uniform float sceneAdvance;     ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;     ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                ///< backwards).
uniform float audioLevel;       ///< Overall loudness, 0..1.
uniform float audioValence;     ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue;   ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).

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
    vec2  fc = gl_FragCoord.xy;
    float sb = 7.0 + 12.0 * clamp( sizeP, 0.0, 1.0 );
    float S = sb * resolution.y / 270.0;
    vec2  cell = floor( fc / S );
    vec2  cc = ( cell + 0.5 ) * S;
    vec2  q = ( fc - cc ) / S;
    vec2  pc = ( cc - 0.5 * resolution ) / resolution.y;
    vec3  c = imgLod( pc * 0.8 + 0.5, 1.0 + log2( sb / 8.0 ) );
    float l = luma( c );
    float thr = 0.62 + 0.1 * sin( 0.2 * audioHarmAdvance + 0.04 * sceneTime );
    float wc = dot( pc, vec2( cos( 0.5 ), sin( 0.5 ) ) ) * 3.2 - 0.05 * audioAdvance - 0.03 * sceneTime;
    float tl = thr + ( 0.16 + 0.1 * clamp( audioSwell, 0.0, 1.0 ) ) * sin( 6.2831853 * wc );
    float psi = 3.1415927 * smoothstep( -0.07, 0.07, l - tl );
    float cw = cos( psi );
    float wd = max( abs( cw ), 0.06 );
    vec2  e = vec2( q.x / wd, q.y );
    float d = length( e ) - 0.44;
    float disc = 1.0 - smoothstep( -0.04, 0.06, d );
    vec3  bright = mix( vec3( 0.95 ), c * 1.2, 0.7 );
    vec3  dark = vec3( 0.05, 0.05, 0.06 );
    vec3  side = cw > 0.0 ? dark : bright;
    float sliver = 1.0 - 0.5 * ( 1.0 - abs( cw ) );
    vec3  col = mix( vec3( 0.02 ), side * sliver, disc );
    finish( col );
}
