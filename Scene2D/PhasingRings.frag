#version 330 core
/*****************************************************************************\
 *                              PhasingRings.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PHASING RINGS: concentric rings of the photo that turn a little differently fast -- one, two or three turns in a
 *  phrase, forward and back, alternating -- and so shear the picture into a pattern of rotated rings; after the
 *  eight bars of the phrase they have all come round to the same place and the photo stands whole, a soft glow
 *  marking the moment.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhrasePos  -> the rings' angles (whole turns in a phrase, zero at the start)
 *    audioSwell      -> the glow when the picture comes whole
 *
 *  Knobs: ringP (the number of rings), hueP.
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

uniform float ringP; ///< Ring knob, 0..1.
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
    float r = length( p );
    float N = 12.0 + 12.0 * clamp( ringP, 0.0, 1.0 );
    float k = floor( r * N );
    float f = fract( r * N );
    float m = ( mod( k, 2.0 ) < 0.5 ? 1.0 : -1.0 ) * ( 1.0 + mod( k, 3.0 ) );
    float ph = rhyPhrase();
    vec2  q = rot2( 6.2831853 * m * ph ) * p;
    vec3  c = imgLod( q * 0.8 + 0.5, 0.6 );
    float joint = 1.0 - 0.45 * ( smoothstep( 0.12, 0.0, f ) + smoothstep( 0.88, 1.0, f ) );
    float whole = rhyBump( ph, 0.0, 1.0, 0.06 ) * ( 0.3 + 0.6 * clamp( audioSwell, 0.0, 1.0 ) );
    finish( c * joint * ( 1.1 + whole ) );
}
