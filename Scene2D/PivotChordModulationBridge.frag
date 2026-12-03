#version 330 core
/*****************************************************************************\
 *                              PivotChordModulationBridge.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PIVOT CHORD MODULATION BRIDGE: a modulation through a pivot chord: two colour regions (two keys) are joined by a
 *  bridge that makes sense in both; the picture shows two halves of the photo whose border glides over a shared
 *  strip when the key changes.
 *
 *  The left half is tinted warm, the right half cool, and inside the bridge both tints stand in thin interleaved
 *  stripes that fuse to the photo's own colours at its middle.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the bridge wanders with the harmony: a chord change carries it on (integrated)
 *    audioSwell       -> the width of the bridge
 *
 *  Knobs: sizeP (the strength of the tints), hueP.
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

/**  Rotates a colour's hue by an angle (about the grey axis).
 *
 * @param c  The colour. (in)
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The colour with its hue turned.
 **/
vec3 hueRot( vec3 c, float a )
{
    float s = sin( a );
    float co = cos( a );
    vec3  k = vec3( 0.57735 );
    return c * co + cross( k, c ) * s + k * dot( k, c ) * ( 1.0 - co );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float asp = resolution.x / resolution.y;
    vec2  uv = p * 0.85 + 0.5 + 0.02 * vec2( sin( 0.04 * sceneTime ), cos( 0.035 * sceneTime ) );
    vec3  c = imgLod( uv, 0.5 );
    float tint = 0.5 + 0.8 * clamp( sizeP, 0.0, 1.0 );
    vec3  warm = hueRot( c, -0.55 * tint ) * vec3( 1.1, 1.0, 0.85 );
    vec3  cool = hueRot( c, 0.7 * tint ) * vec3( 0.85, 1.0, 1.15 );
    float b = 0.4 * asp * 0.5 * sin( 0.5 * audioHarmAdvance + 0.02 * sceneTime )
              + 0.06 * sin( 3.0 * p.y + 0.9 * audioHarmAdvance );
    float w = 0.08 + 0.2 * clamp( audioSwell, 0.0, 1.0 );
    float m = smoothstep( b - w, b + w, p.x );
    float stripe = 0.5 + 0.5 * sin( ( p.x - b ) * 120.0 + 12.0 * p.y );
    float inb = 1.0 - smoothstep( 0.0, w, abs( p.x - b ) );
    float mm = mix( m, smoothstep( 0.35, 0.65, stripe ), 0.7 * inb );
    vec3  col = mix( warm, cool, mm );
    col = mix( col, c, 0.55 * inb * inb );
    finish( col * 1.1 );
}
