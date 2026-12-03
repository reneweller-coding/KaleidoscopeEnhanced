#version 330 core
/*****************************************************************************\
 *                              HomageSquaresPhoto.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  HOMAGE SQUARES PHOTO: Albers's squares: nested squares sitting on one baseline, each in a colour taken from the
 *  photo at that place and a little under the influence of the square around it, so that the colours seem to change
 *  with their neighbours; a lattice of such panels fills the picture.
 *
 *  The nesting slides up and down in the golden ratio with the drive of the music, and the number of squares
 *  follows the key (the innermost fading in and out).
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the nesting slides (golden-ratio phases, integrated)
 *    audioHarmAdvance -> the number of squares (the last fading in and out)
 *
 *  Knobs: sizeP (the size of the panels), hueP.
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
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).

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
/**  Luminance of a colour (Rec. 601 weights).
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The luminance.
 **/
float luma( vec3 c )
{
    return dot( c, vec3( 0.299, 0.587, 0.114 ) );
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float s = 0.6 - 0.25 * clamp( sizeP, 0.0, 1.0 );
    vec2  cell = floor( p / s + 0.5 );
    vec2  d = p - cell * s;
    vec3  col = imgLod( p * 0.8 + 0.5, 4.0 ) * 0.5;
    float n_sq = 4.0 + 3.0 * ( 0.5 + 0.5 * sin( 0.45 * audioHarmAdvance ) );
    vec3  prev = imgLod( cell * s * 0.8 + 0.5, 3.0 );
    float base = -0.5 * s * 0.92;
    for ( int k = 0; k < 7; ++k )
    {
        float fk = float( k );
        float h = 0.46 * s * pow( 0.72, fk );
        float slide = 0.012 * s * sin( 0.08 * audioAdvance + 1.618 * fk * 2.0 );
        vec2  cc = vec2( 0.0, base + h + slide * 8.0 );
        vec3  c = imgLod( ( cell * s + vec2( 0.08 * ( fk - 2.0 ), 0.05 * fk ) ) * 0.8 + 0.5, 3.0 );
        c = clamp( mix( vec3( luma( c ) ), c, 1.5 ), 0.0, 1.0 );
        c = mix( c, prev, 0.28 );
        float w = clamp( n_sq - fk, 0.0, 1.0 );
        vec2  q = abs( d - cc );
        float inside = smoothstep( 0.004, -0.004, max( q.x, q.y ) - h ) * w;
        col = mix( col, c, inside );
        prev = c;
    }
    finish( col * 1.05 );
}
