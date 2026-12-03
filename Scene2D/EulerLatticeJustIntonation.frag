#version 330 core
/*****************************************************************************\
 *                              EulerLatticeJustIntonation.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  EULER LATTICE JUST INTONATION: an Euler lattice of just tuning: one axis is fifths, the other pure thirds, and
 *  every lattice point is a pure note; the photo is spread over a rhombic tiling in which neighbours are harmonic.
 *
 *  Each rhomb takes the photo's colour at its own place and a brightness from its pitch class, and the net turns
 *  with the key.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the net turns (integrated)
 *    audioSwell       -> the cell size breathes
 *
 *  Knobs: sizeP (the cell size), hueP.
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
    float S = ( 0.07 + 0.07 * clamp( sizeP, 0.0, 1.0 ) ) * ( 1.0 + 0.2 * clamp( audioSwell, 0.0, 1.0 ) );
    vec2  q = rot2( 0.05 * audioHarmAdvance + 0.03 * sceneTime ) * p / S;
    vec2  e1 = vec2( 1.0, 0.0 );
    vec2  e2 = vec2( 0.42, 0.907 );
    float det = e1.x * e2.y - e1.y * e2.x;
    vec2  uv = vec2( ( q.x * e2.y - q.y * e2.x ) / det, ( -q.x * e1.y + q.y * e1.x ) / det );
    vec2  ci = floor( uv );
    vec2  f = fract( uv );
    float pc = mod( 7.0 * ci.x + 4.0 * ci.y, 12.0 );
    vec2  cen = ( ci.x + 0.5 ) * e1 + ( ci.y + 0.5 ) * e2;
    vec2  pcen = rot2( -( 0.05 * audioHarmAdvance + 0.03 * sceneTime ) ) * ( cen * S );
    vec3  c = imgLod( pcen * 0.85 + 0.5, 1.2 );
    float br = 0.65 + 0.4 * cos( 6.2831853 * pc / 12.0 );
    float edge = smoothstep( 0.0, 0.06, min( min( f.x, 1.0 - f.x ), min( f.y, 1.0 - f.y ) ) );
    float dot_ = 1.0 - smoothstep( 0.1, 0.18, length( f ) );
    finish( c * br * ( 0.35 + 0.65 * edge ) * 1.25 + dot_ * 0.1 );
}
