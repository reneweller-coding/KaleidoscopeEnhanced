#version 330 core
/*****************************************************************************\
 *                              PhraseClockPhotoSpiral.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PHRASE CLOCK PHOTO SPIRAL: a spiral of thirty-two windings, one for each beat of the phrase: the winding that is
 *  counting is bright, the ones already counted keep a calmer light, the ones to come wait dim, and every winding
 *  carries the photo at a scale and place of its own.
 *
 *  At the end of the phrase the lit windings fade as the count starts again, so the spiral closes round; the spiral
 *  rolls slowly with the drive of the music.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhrasePos  -> the counting winding (32 beats a phrase)
 *    audioAdvance    -> the spiral rolls (integrated)
 *    audioSwell      -> the light of the counted windings
 *
 *  Knobs: turnP (the width of the windings), hueP.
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

uniform float turnP; ///< Turn knob: the width of the windings, 0..1.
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


/**  The position inside the phrase (eight bars), 0..1, continuous (16 s a phrase where the tempo is not known).
 *
 * @return
 *   The phase; it wraps once a phrase.
 **/
float rhyPhrase()
{
    return audioPhrasePos;
}
/**  A smooth bump on a cycle: 1 at a position, 0 farther away than a width, the cycle closing round (no jump at its
 * end).
 *
 * @param x   The position on the cycle. (in)
 * @param at  The bump's centre. (in)
 * @param n   The cycle's length. (in)
 * @param w   The bump's half width. (in)
 *
 * @return
 *   The bump, 0..1.
 **/
float rhyBump( float x, float at, float n, float w )
{
    float d = abs( mod( x - at + 0.5 * n, n ) - 0.5 * n );
    return smoothstep( w, 0.0, d );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float r = length( p ), a = atan( p.y, p.x );
    float spin = 0.03 * audioAdvance + 0.005 * sceneTime;
    float K = 22.0 + 12.0 * ( 1.0 - clamp( turnP, 0.0, 1.0 ) );
    float turn = ( a + 3.1415927 ) / 6.2831853;
    float across = r * K - spin * 6.2831853;
    float u = across - turn;
    // the way along the thread: at the left of the centre, where the angle starts anew, it goes on into the next turn
    float s0 = floor( u ) + turn + 32.0 * 4.0;
    float ph = rhyPhrase() * 32.0;
    float fu = fract( u );
    float body = smoothstep( 0.0, 0.1, fu ) * smoothstep( 1.0, 0.9, fu );
    float head = rhyBump( s0, ph, 32.0, 1.8 );
    float way = mod( s0, 32.0 );
    float seen = smoothstep( 0.0, 0.7, way ) * smoothstep( ph + 0.6, ph - 0.6, way )
                 * ( 1.0 - rhyBump( ph, 0.0, 32.0, 1.6 ) );
    float sf = 0.5 + 0.5 * sin( 0.35 * across );
    vec2  q = p * ( 0.5 + 0.8 * sf );
    vec2  uv = q * 0.8 + 0.5 + vec2( 0.1 * sin( 0.9 * across ), 0.1 * cos( 0.7 * across ) );
    vec3  c = imgLod( uv, 0.6 + 1.2 * sf );
    float lit = 0.32 + ( 0.3 + 0.35 * clamp( audioSwell, 0.0, 1.0 ) ) * seen + 1.0 * head;
    finish( c * lit * ( 0.25 + 0.75 * body ) * 1.15 );
}
