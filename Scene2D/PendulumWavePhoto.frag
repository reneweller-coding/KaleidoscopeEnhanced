#version 330 core
/*****************************************************************************\
 *                              PendulumWavePhoto.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PENDULUM WAVE PHOTO: the photo in upright strips, each swinging up and down with a period of its own -- more
 *  swings in the phrase than the strip before it -- so waves run across the strips and fall apart, and at the end
 *  of the phrase all the strips stand even again, whole.
 *
 *  The swing is a slow vertical slide of the photo within each strip, with a soft shade to show the direction.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhrasePos  -> the base period: the strips swing from one to sixteen times in a phrase
 *    audioSwell      -> the amplitude of the swing
 *
 *  Knobs: stripP (the number of strips), hueP.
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

uniform float stripP; ///< Strip knob: the number of strips, 0..1.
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


/**  The position inside the phrase (eight bars), 0..1, continuous (16 s a phrase where the tempo is not known).
 *
 * @return
 *   The phase; it wraps once a phrase.
 **/
float rhyPhrase()
{
    return audioPhrasePos;
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float asp = resolution.x / resolution.y;
    float N = 12.0 + 12.0 * clamp( stripP, 0.0, 1.0 );
    float xs = ( p.x / asp + 0.5 ) * N;
    float k = floor( xs );
    float f = fract( xs );
    float ph = rhyPhrase();
    float amp = ( 0.16 - 0.08 * k / N ) * ( 0.6 + 0.6 * clamp( audioSwell, 0.0, 1.0 ) );
    float cyc = 6.2831853 * ( 1.0 + floor( k * 16.0 / N ) ) * ph;
    vec2  uv = vec2( p.x * 0.8 + 0.5, ( p.y + amp * sin( cyc ) ) * 0.8 + 0.5 );
    vec3  c = imgLod( uv, 0.6 );
    float joint = 1.0 - 0.4 * ( smoothstep( 0.08, 0.0, f ) + smoothstep( 0.92, 1.0, f ) );
    finish( c * joint * ( 1.0 + 0.1 * cos( cyc ) ) * 1.08 );
}
