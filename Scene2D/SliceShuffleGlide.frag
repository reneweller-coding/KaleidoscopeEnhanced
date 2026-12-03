#version 330 core
/*****************************************************************************\
 *                              SliceShuffleGlide.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SLICE SHUFFLE GLIDE: the photo in sixteen vertical slices like a chopped breakbeat: on every bar the slices
 *  glide to a new order, in the last beat of the bar, the order a pattern the ear takes for a fill; the glide is
 *  always a movement, never a jump, the slices passing one another, and the picture is whole again at the start of
 *  every phrase.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhrasePos  -> the bar (the order is chosen by the bar), and inside it the glide of the last beat
 *    audioSwell      -> the shadow between the slices
 *
 *  Knobs: sliceP (the slices' width), hueP.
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

uniform float sliceP; ///< Slice knob: the slices' width, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

/**  Pseudo-random number 0..1 from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash21( vec2 p )
{
    vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.x + p3.y ) * p3.z );
}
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
/**  The place of a slice in the order of a bar.
 *
 * @param i    The slice, 0..15. (in)
 * @param bar  The bar, 0..8 (0 and 8 give the original order). (in)
 *
 * @return
 *   The slot, 0..15.
 **/
float sliceSlot( float i, float bar )
{
    if ( bar < 0.5 || bar > 7.5 )
        return i;
    float a = 1.0 + 2.0 * floor( 8.0 * hash21( vec2( bar, 3.1 ) ) );
    float b = floor( 16.0 * hash21( vec2( bar, 9.7 ) ) );
    return mod( a * i + b, 16.0 );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float asp = resolution.x / resolution.y;
    float u = rhyPhrase() * 8.0;
    float f = fract( u );
    float bar = u - f;
    // The glide takes the whole bar, on a cosine (at rest at the bar's turn, at most half the speed of before), and
    // where no slice stands the photo shows dimmed, not black: sixteen slices crossing in the bar's last two fifths
    // opened black gaps between them, and the frame's light swung between 38 and 68 frame by frame for half a
    // second each bar (the recheck of the catalogue bench, 03.12.2026; the last third before that).
    float gl = 0.5 - 0.5 * cos( 3.14159265 * f );
    float x16 = ( p.x / asp + 0.5 ) * 16.0;
    vec3  col = imgLod( vec2( 0.5 + p.x * 0.8, p.y * 0.8 + 0.5 ), 1.5 ) * 0.3;
    float shade = 1.0;
    for ( int ii = 0; ii < 16; ++ii )
    {
        float fi = float( ii );
        float s0 = sliceSlot( fi, bar );
        float s1 = sliceSlot( fi, mod( bar + 1.0, 8.0 ) );
        float ds = s1 - s0;
        if ( ds > 8.0 )
            ds -= 16.0;
        if ( ds < -8.0 )
            ds += 16.0;
        float pos = s0 + ds * gl;
        // a slice taking the short way round leaves one edge and comes in at the other: until 02.12.2026 it vanished
        // off the edge and stood at its new place in one frame when the bar turned (the jump screening of that day)
        float fr = x16 - pos;
        fr -= 16.0 * floor( fr / 16.0 );
        if ( fr >= 0.0 && fr < 1.0 )
        {
            float lift = 0.5 - abs( fr - 0.5 );
            vec2  uv = vec2( 0.5 + ( ( fi + fr ) / 16.0 - 0.5 ) * asp * 0.8, p.y * 0.8 + 0.5 );
            col = imgLod( uv, 0.6 ) * 1.1;
            shade = 1.0 - ( 0.2 + 0.5 * clamp( audioSwell, 0.0, 1.0 ) ) * smoothstep( 0.1, 0.0, lift );
        }
    }
    finish( col * shade );
}
