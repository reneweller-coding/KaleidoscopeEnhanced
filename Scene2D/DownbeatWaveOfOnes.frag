#version 330 core
/*****************************************************************************\
 *                              DownbeatWaveOfOnes.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  DOWNBEAT WAVE OF ONES: a grid of flowers, each unfolding by its place in the bar: the one blooms first, in the
 *  corner where the bar begins, and two, three and four follow as a wave over the diagonal of the picture; the
 *  petals are the photo, the heart of each flower the photo's brightest colour there, and between the flowers the
 *  dark.
 *
 *  The bloom runs once through every bar and the flowers close again behind the wave.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioBarPhase   -> the bloom runs over the diagonal once a bar
 *    audioSwell      -> how large the flowers open
 *
 *  Knobs: gridP (the size of the cells), hueP.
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

uniform float gridP; ///< Grid knob, 0..1.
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
    float asp = resolution.x / resolution.y;
    float sz = 0.22 - 0.1 * clamp( gridP, 0.0, 1.0 );
    vec2  g = p / sz;
    vec2  cell = floor( g );
    vec2  f = fract( g ) - 0.5;
    vec2  cp = ( cell + 0.5 ) * sz;
    float diag = clamp( ( cp.x / asp + 0.5 ) * 0.5 + ( 0.5 - cp.y ) * 0.5, 0.0, 1.0 );
    float bloom = rhyBump( rhyBar(), diag * 0.75, 1.0, 0.32 );
    float size = 0.16 + 0.78 * bloom * ( 0.6 + 0.5 * clamp( audioSwell, 0.0, 1.0 ) );
    float r = length( f ), a = atan( f.y, f.x );
    float petals = 0.74 + 0.26 * cos( 5.0 * a + 2.0 * bloom );
    float flower = smoothstep( 0.03, 0.0, r - 0.5 * size * petals );
    vec2  uv = p * 0.8 + 0.5;
    vec3  c = imgLod( uv, 0.7 );
    vec3  heart = imgLod( cp * 0.8 + 0.5, 2.5 ) * 1.6;
    vec3  col = mix( imgLod( uv, 3.0 ) * 0.2, c * ( 0.75 + 0.5 * bloom ), flower );
    col = mix( col, heart, smoothstep( 0.1 * size + 0.01, 0.06 * size, r ) * flower );
    finish( col * 1.1 );
}
