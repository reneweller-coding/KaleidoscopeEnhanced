#version 330 core
/*****************************************************************************\
 *                              ScissorLatticeBloom.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SCISSOR LATTICE BLOOM: a scissor lattice (lazy tongs) that opens and closes: a grid of rhombi whose sides stay
 *  the same length while their angle changes, so that the lattice widens as it flattens and narrows as it rises,
 *  and a wave of bending runs through the hinges; every rhombus shows the photo (stretched with the rhombus), the
 *  hinges are small bright pins.
 *
 *  The opening follows the swell of the music, the wave of the hinges the bar, once through it.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the opening of the lattice (the angle of the rhombi)
 *    audioBarPhase   -> the wave runs through the hinges once a bar
 *
 *  Knobs: sizeP (the size of the rhombi), hueP.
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
uniform float audioBeatPhase;   ///< Position within the current beat, 0..1.
uniform float audioBarPhase;    ///< Position within the current bar, 0..1.
uniform float audioPhrasePos;   ///< Position within the current 8-bar phrase, 0..1.
uniform float audioSectionId; ///< Slot of the current song section in the analyzer's fingerprint store (-1: none yet).
uniform float audioSectionPrev; ///< Slot of the previous song section.
uniform float audioSectionAge;  ///< Seconds since the current song section began.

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


/**  The position inside the bar (four beats), 0..1, continuous (it stands where the tempo is not known).
 *
 * @return
 *   The phase; it wraps once a bar.
 **/
float rhyBar()
{
    return audioBarPhase;
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float bar = rhyBar();
    float s = 0.34 - 0.16 * clamp( sizeP, 0.0, 1.0 );
    vec2  q = p + 0.025 * vec2( sin( 5.0 * p.y - 6.2831853 * bar ), cos( 5.0 * p.x - 6.2831853 * bar ) );
    float al = 0.8 + 0.25 * sin( 0.3 * sceneTime ) + 0.3 * ( clamp( audioSwell, 0.0, 1.0 ) - 0.5 );
    float a = s * cos( al ), b = s * sin( al );
    vec2  uvl = vec2( q.x / a, q.y / b );
    float p1 = ( uvl.x + uvl.y ) * 0.5, p2 = ( uvl.x - uvl.y ) * 0.5;
    vec2  cell_i = vec2( floor( p1 ), floor( p2 ) );
    vec2  f = vec2( fract( p1 ), fract( p2 ) );
    vec2  uv = vec2( 0.5 ) + ( f - 0.5 ) * 0.7 * vec2( a, b ) * 6.0
               + 0.1 * vec2( sin( cell_i.x * 1.7 ), cos( cell_i.y * 2.3 ) );
    vec3  c = imgLod( uv, 0.8 );
    float edge = smoothstep( 0.0, 0.05, min( min( f.x, 1.0 - f.x ), min( f.y, 1.0 - f.y ) ) );
    vec2  hv = abs( f - 0.5 ) - 0.5;
    float pin = smoothstep( 0.1, 0.0, length( f - vec2( 0.0, 0.0 ) ) )
                + smoothstep( 0.1, 0.0, length( f - vec2( 1.0, 0.0 ) ) )
                + smoothstep( 0.1, 0.0, length( f - vec2( 0.0, 1.0 ) ) )
                + smoothstep( 0.1, 0.0, length( f - vec2( 1.0, 1.0 ) ) );
    finish( c * ( 0.45 + 0.55 * edge ) * 1.1 + 0.5 * pin * vec3( 1.0, 0.95, 0.85 ) );
}
