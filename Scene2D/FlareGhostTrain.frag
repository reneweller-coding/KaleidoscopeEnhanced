#version 330 core
/*****************************************************************************\
 *                              FlareGhostTrain.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  FLARE GHOST TRAIN: the brightest places of the photo throw ghost images along a line through the middle of the
 *  picture, like the reflections between lenses: each ghost smaller, tinted differently and mirrored.
 *
 *  The line turns slowly and more ghosts fade in as the spectrum widens.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSpread     -> the number of ghosts (the last one fades in continuously)
 *    audioPhase      -> the line turns (integrated)
 *    audioSwell      -> the ghosts' brightness
 *
 *  Knobs: reachP (how far the ghosts reach along the line), hueP.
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
uniform float audioSpread;    ///< Spectral spread, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float reachP; ///< Reach knob: how far the ghosts reach along the line, 0..1.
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
    vec2  uv = p * 0.8 + 0.5;
    float t = sceneTime * 0.1 + 0.8 * audioPhase;
    vec2  dir = vec2( cos( 0.4 + 0.3 * sin( t ) ), sin( 0.4 + 0.3 * sin( t ) ) );
    vec3  col = imgLod( uv, 0.4 );
    float n_g = 2.0 + 4.0 * clamp( audioSpread, 0.0, 1.0 );
    float reach = 0.25 + 0.4 * clamp( reachP, 0.0, 1.0 );
    for ( int k = 1; k <= 6; ++k )
    {
        float fk = float( k );
        float w = clamp( n_g - fk + 1.0, 0.0, 1.0 );
        float s = -( 0.9 - 0.12 * fk );
        vec2  q = p * s + dir * reach * ( fk - 3.0 ) * 0.4;
        vec3  g = imgLod( q * 0.8 + 0.5, 0.8 );
        float L = luma( g );
        vec3  tint = mix( vec3( 1.0 ), vec3( 0.8 + 0.1 * sin( fk ), 0.9, 0.8 + 0.1 * cos( fk * 1.7 ) ), 0.5 );
        col += g * tint * smoothstep( 0.55, 0.95, L ) * w * 0.3 * ( 0.4 + 0.9 * clamp( audioSwell, 0.0, 1.0 ) );
    }
    finish( col * 0.95 );
}
