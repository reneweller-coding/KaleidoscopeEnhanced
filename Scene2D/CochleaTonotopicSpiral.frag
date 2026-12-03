#version 330 core
/*****************************************************************************\
 *                              CochleaTonotopicSpiral.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  COCHLEA TONOTOPIC SPIRAL: the snail of the ear: a logarithmic spiral on which every frequency has its place; the
 *  travelling wave runs in from the oval window and peaks where its frequency lies.
 *
 *  The photo lies in the turns, swirled into the spiral, and the wave lights four places of the spiral (the places
 *  are fixed; only their strength follows the music).
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHigh, audioMid, audioBass, audioSubBass -> the strength of the four peaks along the spiral (places fixed,
 *    light only)
 *    audioAdvance -> the travelling wave runs in (integrated)
 *
 *  Knobs: sizeP (the swirl of the photo), hueP.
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
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioMid;       ///< Mid band level, 0..1.
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioSubBass;   ///< Sub-bass band level, 0..1.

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
    float r = length( p ) + 1e-4;
    float th = atan( p.y, p.x );
    float sw = 1.2 + 1.8 * clamp( sizeP, 0.0, 1.0 );
    vec3  c = imgLod( rot2( sw * ( 1.0 - 1.6 * r ) ) * p * 0.85 + 0.5, 0.6 );
    float psi = th / 6.2831853 - 1.4 * log( r / 0.05 );
    float s = clamp( log( r / 0.05 ) / log( 10.0 ), 0.0, 1.2 );
    float wave = 0.5 + 0.5 * cos( 6.2831853 * ( 4.0 * psi - 0.04 * audioAdvance - 0.05 * sceneTime ) );
    float env = 0.0;
    env += clamp( audioHigh, 0.0, 1.0 ) * exp( -pow( ( s - 0.2 ) / 0.1, 2.0 ) );
    env += clamp( audioMid, 0.0, 1.0 ) * exp( -pow( ( s - 0.45 ) / 0.1, 2.0 ) );
    env += clamp( audioBass, 0.0, 1.0 ) * exp( -pow( ( s - 0.7 ) / 0.1, 2.0 ) );
    env += clamp( audioSubBass, 0.0, 1.0 ) * exp( -pow( ( s - 0.92 ) / 0.1, 2.0 ) );
    float arm = smoothstep( 0.0, 0.1, fract( psi * 4.0 ) ) * ( 1.0 - smoothstep( 0.9, 1.0, fract( psi * 4.0 ) ) );
    float fade = smoothstep( 0.03, 0.08, r );
    vec3  col = c * ( 0.45 + 0.25 * arm ) + c * wave * env * 0.9 + vec3( 0.9, 0.8, 0.6 ) * wave * env * 0.15;
    finish( col * fade * 1.15 );
}
