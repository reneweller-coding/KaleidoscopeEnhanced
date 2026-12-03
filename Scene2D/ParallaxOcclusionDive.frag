#version 330 core
/*****************************************************************************\
 *                              ParallaxOcclusionDive.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PARALLAX OCCLUSION DIVE: a surface with parallax occlusion: the photo lies as depth beneath a grid of thin ribs,
 *  and one glides into it -- looking through the grid at a relief that is deeper where the photo is dark, its edges
 *  hiding one another as in a real relief, found by marching along the line of sight; the ribs are dark metal on
 *  the top level.
 *
 *  The view tips with the phase of the music, the depth of the relief follows the swell, and the camera sinks
 *  slowly toward the surface.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase      -> the view tips (integrated)
 *    audioSwell      -> the depth of the relief
 *
 *  Knobs: gridP (the fineness of the grid), hueP.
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
    float N = 6.0 + 10.0 * clamp( gridP, 0.0, 1.0 );
    float tilt = 0.25 * sin( 0.2 * audioPhase + 0.05 * sceneTime );
    float turn = 0.4 * audioPhase * 0.2 + 0.02 * sceneTime;
    vec2  dir = 0.35 * vec2( cos( turn ), sin( turn ) ) * ( 1.0 + tilt );
    float D = 0.15 + 0.3 * clamp( audioSwell, 0.0, 1.0 );
    vec2  uv = p * 0.8 + 0.5;
    float depth = 0.0;
    vec2  q = uv;
    float hit_depth = 0.0;
    for ( int i = 0; i < 24; ++i )
    {
        float lay = float( i ) / 24.0;
        q = uv + dir * lay * D;
        float surf = ( 1.0 - luma( imgLod( q, 1.8 ) ) );
        if ( surf < lay )
        {
            hit_depth = lay;
            break;
        }
        hit_depth = lay;
    }
    vec3  c = imgLod( q, 0.7 );
    vec2  gp = fract( p * N * 1.2 ) - 0.5;
    float rib = max( smoothstep( 0.42, 0.46, abs( gp.x ) ), smoothstep( 0.42, 0.46, abs( gp.y ) ) );
    vec3  metal = vec3( 0.05, 0.055, 0.06 ) + 0.15 * imgLod( uv, 5.0 );
    vec3  col = c * ( 1.15 - 0.7 * hit_depth );
    finish( mix( col, metal, rib ) );
}
