#version 330 core
/*****************************************************************************\
 *                              AdamSevenPassReveal.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ADAM SEVEN PASS REVEAL: the progressive image build-up of PNG files: the photo builds itself in seven passes
 *  that interlock, first coarse blocks, then the lines between, until every pixel stands; here it runs as an
 *  endless loop of build-up and tear-down.
 *
 *  Between two passes the blocks of the two neighbouring stages are blended, so no step is a jump.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhrasePos -> the pass in force (periodic over the phrase)
 *    audioAdvance   -> the photo drifts slowly behind the blocks (integrated)
 *
 *  Knobs: sizeP (the size of the base cell), hueP.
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

/**  The photo read in the blocks of one stage of the seven-pass build-up.
 *
 * @param fc  The pixel coordinate. (in)
 * @param s   The stage 0..6. (in)
 * @param U   The unit cell size in pixels. (in)
 * @param px  The pixel scale (render height / 270). (in)
 * @param sh  The shift of the photo. (in)
 *
 * @return
 *   The colour of the block under the pixel.
 **/
vec3 adamStage( vec2 fc, int s, float U, float px, vec2 sh )
{
    float bw = 8.0 / exp2( ceil( float( s ) * 0.5 ) );
    float bh = 8.0 / exp2( floor( float( s ) * 0.5 ) );
    vec2  bs = vec2( bw, bh ) * U;
    vec2  cell = floor( fc / bs );
    vec2  cc = ( cell + 0.5 ) * bs;
    float sz = max( bs.x, bs.y ) / px;
    return imgLod( ( cc - 0.5 * resolution ) / resolution.y * 0.85 + 0.5 + sh, max( log2( sz ) - 0.8, 0.0 ) );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  fc = gl_FragCoord.xy;
    float px = resolution.y / 270.0;
    float U = ( 1.2 + 1.8 * clamp( sizeP, 0.0, 1.0 ) ) * px;
    vec2  sh = 0.03 * vec2( sin( 0.02 * audioAdvance + 0.04 * sceneTime ), cos( 0.017 * audioAdvance ) );
    float st = 6.0 * ( 0.5 - 0.5 * cos( 6.2831853 * audioPhrasePos ) );
    int   s0 = int( floor( st ) );
    float f = smoothstep( 0.0, 1.0, fract( st ) );
    vec3  a = adamStage( fc, s0, U, px, sh );
    vec3  b = adamStage( fc, min( s0 + 1, 6 ), U, px, sh );
    finish( mix( a, b, f ) * 1.1 );
}
