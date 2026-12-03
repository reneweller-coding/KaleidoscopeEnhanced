#version 330 core
/*****************************************************************************\
 *                              StereoHocketPanels.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  STEREO HOCKET PANELS: a hocket: the notes pass between the left and the right and the picture follows: the left
 *  and the right half show the photo under different mappings, and the line between them swings to and fro in time
 *  with the bar, while each side brightens on its own beats (left on one and three, right on two and four).
 *
 *  The stereo width decides how far the halves part, a blurred glimpse of the photo showing between them.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioBarPhase   -> the dividing line swings, the sides take turns on the beats
 *    audioStereo     -> how far the halves part
 *
 *  Knobs: swingP (how far the line swings), hueP.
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
uniform float audioStereo;      ///< Stereo width of the music, 0..1.
uniform float audioBeatPhase;   ///< Position within the current beat, 0..1.
uniform float audioBarPhase;    ///< Position within the current bar, 0..1.
uniform float audioPhrasePos;   ///< Position within the current 8-bar phrase, 0..1.
uniform float audioSectionId; ///< Slot of the current song section in the analyzer's fingerprint store (-1: none yet).
uniform float audioSectionPrev; ///< Slot of the previous song section.
uniform float audioSectionAge;  ///< Seconds since the current song section began.

uniform float swingP; ///< Swing knob: how far the line swings, 0..1.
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
    float bar = rhyBar();
    float x0 = ( 0.08 + 0.2 * clamp( swingP, 0.0, 1.0 ) ) * sin( 6.2831853 * bar );
    float gap = 0.015 + 0.3 * clamp( audioStereo, 0.0, 1.0 );
    float sh = 0.06 * sin( 6.2831853 * 2.0 * bar );
    vec3  cl = imgLod( vec2( p.x + sh, p.y ) * 0.8 + 0.5, 0.6 ) * ( 0.75 + 0.3 * cos( 6.2831853 * 2.0 * bar ) );
    vec3  cr = imgLod( ( rot2( 0.18 ) * vec2( -p.x + sh, p.y ) ) * 1.1 * 0.8 + 0.5, 0.6 )
               * ( 0.75 - 0.3 * cos( 6.2831853 * 2.0 * bar ) );
    vec3  mid = imgLod( p * 0.8 + 0.5, 5.0 ) * 0.5;
    float wl = smoothstep( x0 - 0.5 * gap + 0.01, x0 - 0.5 * gap - 0.01, p.x );
    float wr = smoothstep( x0 + 0.5 * gap - 0.01, x0 + 0.5 * gap + 0.01, p.x );
    vec3  col = mid * ( 1.0 - wl - wr ) + cl * wl + cr * wr;
    finish( col * 1.1 );
}
