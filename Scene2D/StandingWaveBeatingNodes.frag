#version 330 core
/*****************************************************************************\
 *                              StandingWaveBeatingNodes.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  STANDING WAVE BEATING NODES: standing waves in two directions of slightly different frequency: a grid that
 *  beats; the picture shows nodes that wander, with the photo behind.
 *
 *  Two standing-wave patterns whose frequencies differ slightly (the detuning follows the roughness) are added, so
 *  the nodal lines of the sum creep across the picture, and the photo shines through the antinodes.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioRoughness -> the detuning of the two systems (the beat speed)
 *    audioAdvance   -> the nodes creep (integrated)
 *
 *  Knobs: sizeP (the wave number), hueP.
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
uniform float audioRoughness; ///< Roughness (dissonance) of the sound, 0..1.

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
    float k = 12.0 + 24.0 * clamp( sizeP, 0.0, 1.0 );
    float det = 0.02 + 0.08 * clamp( audioRoughness, 0.0, 1.0 );
    float t = 0.05 * audioAdvance + 0.08 * sceneTime;
    float a = sin( k * p.x ) * sin( k * p.y ) * cos( t );
    float b = sin( k * ( 1.0 + det ) * p.x + 0.5 ) * sin( k * ( 1.0 - det ) * p.y + 0.3 ) * cos( t * 1.07 + 1.0 );
    float c2 = sin( k * 0.7 * ( p.x + p.y ) ) * sin( k * 0.7 * ( p.x - p.y ) ) * cos( t * 0.9 + 2.0 );
    float u = a + b + 0.6 * c2;
    float node = 1.0 - smoothstep( 0.0, 0.12, abs( u ) );
    float anti = smoothstep( 0.5, 1.8, abs( u ) );
    vec3  c = imgLod( p * 0.85 + 0.5, 0.8 );
    c = mix( vec3( luma( c ) ), c, 1.3 );
    vec3 col = c * ( 0.15 + 1.2 * anti ) + vec3( 0.9, 0.95, 1.0 ) * node * 0.2;
    finish( col );
}
