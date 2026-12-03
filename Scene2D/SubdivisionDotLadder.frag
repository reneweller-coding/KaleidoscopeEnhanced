#version 330 core
/*****************************************************************************\
 *                              SubdivisionDotLadder.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SUBDIVISION DOT LADDER: a ladder of eight rows of dots, the first with one dot to the bar, the last with eight,
 *  a playhead sweeping once a bar from left to right and lighting each dot as it passes with a glow that fades
 *  behind it; the dots wear the photo's colour at their place, and the vertical lines where the rows agree and the
 *  gaps where they do not draw a pattern like Ligeti's polyrhythms.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioBarPhase   -> the playhead (one sweep a bar; the dots of every row lit in turn)
 *    audioSwell      -> the dots' size
 *
 *  Knobs: dotP (the size of the dots), hueP.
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

uniform float dotP; ///< Dot knob: the size of the dots, 0..1.
uniform float hueP; ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    float asp = resolution.x / resolution.y;
    float bar = rhyBar();
    float xs = p.x / asp + 0.5;
    float row = floor( ( 0.5 - p.y ) * 8.0 );
    float yc = 0.5 - ( row + 0.5 ) / 8.0;
    float n = row + 1.0;
    float k = floor( xs * n );
    float xc = ( ( k + 0.5 ) / n - 0.5 ) * asp;
    vec2  dpos = vec2( xc, yc );
    float R = ( 0.03 + 0.03 * clamp( dotP, 0.0, 1.0 ) ) * ( 0.8 + 0.4 * clamp( audioSwell, 0.0, 1.0 ) );
    float dl = mod( bar - ( k + 0.5 ) / n + 0.5, 1.0 ) - 0.5;
    float glow = exp( -max( dl, 0.0 ) * 6.0 + min( dl, 0.0 ) * 14.0 );
    vec3  c = imgLod( dpos * 0.8 + 0.5, 2.0 );
    float d = length( p - dpos );
    float rr = R * ( 1.0 + 0.5 * glow );
    float disc = smoothstep( rr, rr - 0.004, d );
    float head = exp( -pow( ( xs - bar ) / 0.006, 2.0 ) );
    vec3  col = imgLod( p * 0.8 + 0.5, 3.0 ) * 0.26 + c * ( 0.5 + 1.2 * glow ) * disc
                + 0.08 * head * imgLod( vec2( 0.5 ), 6.0 );
    finish( col * 1.1 );
}
