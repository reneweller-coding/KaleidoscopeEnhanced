#version 330 core
/*****************************************************************************\
 *                              FenceCorridorMoire.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  FENCE CORRIDOR MOIRE: a flight through a corridor of fence planes set one behind the other, the photo behind
 *  them all: the perspective of the grids lays moire fringes over the picture, running with the flight; each fence
 *  is a net of fine threads that thickens as it nears and fades as it passes.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the flight (integrated)
 *    audioPhrasePos  -> the distance between the fences swells and shrinks over the phrase (continuous)
 *    audioSwell      -> the threads' thickness
 *
 *  Knobs: meshP (the nets' mesh), hueP.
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
uniform float audioChromaHue; ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                              ///< 0..1 level.
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioPhrasePos; ///< Position within the current 8-bar phrase, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float meshP; ///< Mesh knob: the nets' mesh, 0..1.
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    vec2  uv = p * 0.8 + 0.5;
    float run = 0.05 * sceneTime + 0.35 * audioAdvance;
    float gap = 1.0 + 0.4 * sin( 6.2831853 * clamp( audioPhrasePos, 0.0, 1.0 ) );
    float m = 1.0;
    float N = 8.0 + 14.0 * clamp( meshP, 0.0, 1.0 );
    for ( int i = 0; i < 9; ++i )
    {
        // (The gap bends the fences' places between the nearest and the farthest, it does not divide the way: the
        // way -- a clock that only grows -- divided by a gap on the phrase moved every fence by the way so far
        // times each change of the gap, twenty times the walk's own pace a minute into the scene; 04.12.2026.)
        float d0 = fract( float( i ) / 9.0 + run * 0.5 );
        float d = pow( d0, gap );
        float s = 1.0 / ( 0.15 + 1.6 * d );
        vec2  q = p * s * N;
        vec2  f = abs( fract( q ) - 0.5 );
        float th = ( 0.03 + 0.05 * clamp( audioSwell, 0.0, 1.0 ) ) * ( 0.5 + d * 1.5 );
        float line = smoothstep( 0.5 - th, 0.5 - th * 0.3, max( f.x, f.y ) );
        float fade = sin( 3.14159265 * d0 );
        m *= 1.0 - 0.7 * line * fade * fade;
    }
    vec3 col = imgLod( uv, 0.5 ) * ( 0.12 + 1.0 * m );
    finish( col );
}
