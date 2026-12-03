#version 330 core
/*****************************************************************************\
 *                              QuarterNoteDelaySpiral.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  QUARTER NOTE DELAY SPIRAL: a tempo echo: the photo is repeated at every quarter note, each repeat smaller,
 *  turned further and fainter, a delay drawn as a spiral of windows; the repeats follow the same movement the main
 *  picture makes, a beat later each, so the movement runs down the spiral like an echo.
 *
 *  The feedback (how long the echoes last) rises with the swell of the music.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioBarPhase   -> the main picture's slow movement; the echoes are the same movement one beat further back
 *    each
 *    audioSwell      -> the feedback: how many echoes stay visible
 *
 *  Knobs: shrinkP (how much smaller each echo is), hueP.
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

uniform float shrinkP; ///< Shrink knob: how much smaller each echo is, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    float b4 = rhyBar() * 4.0;
    float shrink = 0.74 + 0.16 * ( 1.0 - clamp( shrinkP, 0.0, 1.0 ) );
    float fb = 0.55 + 0.35 * clamp( audioSwell, 0.0, 1.0 );
    vec3  col = imgLod( ( p + 0.04 * vec2( sin( 1.5707963 * b4 ), cos( 1.5707963 * b4 ) ) ) * 0.8 + 0.5, 0.6 );
    for ( int k = 1; k < 10; ++k )
    {
        float fk = float( k );
        float m = 1.5707963 * ( b4 - fk );
        float sc = pow( shrink, fk ) * ( 1.0 + 0.08 * sin( m ) );
        float ang = 0.3 * fk + 0.18 * sin( m );
        vec2  q = rot2( -ang ) * ( p - 0.05 * fk * vec2( cos( 0.8 * fk ), sin( 0.8 * fk ) ) ) / sc;
        vec2  d = abs( q ) - vec2( 0.62, 0.36 );
        float inside = smoothstep( 0.04, 0.0, max( d.x, d.y ) );
        vec3  c = imgLod( q * 0.8 + 0.5, 0.6 );
        col = mix( col, c * ( 1.1 + 0.2 * sin( m ) ), inside * pow( fb, fk ) * 0.9 );
    }
    finish( col );
}
