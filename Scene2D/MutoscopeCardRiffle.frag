#version 330 core
/*****************************************************************************\
 *                              MutoscopeCardRiffle.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MUTOSCOPE CARD RIFFLE: a mutoscope: a stack of cards snaps past, each showing the photo a little shifted; the
 *  picture flips as a fan in which the cards alternate light and dark and throw thin shadows on each other.
 *
 *  The cards run on as an endless stack: new ones appear at the back while the first ones leave at the front.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the riffle's rate (integrated)
 *    audioSwell   -> the shift between the cards
 *
 *  Knobs: sizeP (the number of cards in view), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;      ///< Seconds since this scene was activated.
uniform float sceneAdvance;   ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float N = 12.0 + 12.0 * clamp( sizeP, 0.0, 1.0 );
    float ph = 0.06 * audioAdvance + 0.05 * sceneTime;
    float f = fract( ph );
    float id0 = floor( ph );
    float sp = 0.1 + 0.12 * clamp( audioSwell, 0.0, 1.0 );
    vec3  col = imgLod( p * 0.6 + 0.5, 3.0 ) * 0.3;
    for ( int j = 0; j < 24; ++j )
    {
        float fj = float( j );
        if ( fj >= N )
            break;
        float u = ( fj + f ) / N;
        float alpha = ( j == 0 ? f : 1.0 ) * ( fj + 1.0 >= N ? 1.0 - f : 1.0 );
        vec2  o = vec2( ( u - 0.5 ) * ( 0.7 + 3.0 * sp ), ( u - 0.5 ) * 0.12 );
        float sz = 0.62;
        vec2  q = rot2( -( u - 0.5 ) * ( 0.12 + 0.5 * sp ) ) * ( p - o ) / sz;
        if ( abs( q.x ) < 0.9 && abs( q.y ) < 0.5 )
        {
            // a card's own number is fj - id0: at the wrap card j becomes card j + 1 and id0 counts on; fj + id0
            // shifted every card's picture by 0.02 there (the jump screening of 02.12.2026)
            vec3  c = imgLod( q * 0.85 + 0.5 + 0.01 * ( fj - id0 ) * vec2( 1.0, 0.5 ), 0.5 );
            float par = mod( fj + id0, 2.0 );
            c *= 0.8 + 0.28 * par;
            float edge = smoothstep( 0.0, 0.03, 0.9 - abs( q.x ) ) * smoothstep( 0.0, 0.03, 0.5 - abs( q.y ) );
            float shadow = 1.0 - 0.35 * smoothstep( 0.12, 0.0, 0.9 - abs( q.x ) );
            col = mix( col, c * shadow, alpha * edge );
        }
    }
    finish( col * 1.1 );
}
