#version 330 core
/*****************************************************************************\
 *                              FresnelSheetFacets.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  FRESNEL SHEET FACETS: a Fresnel lens sheet in front of the photo: concentric prism rings displace the strips of
 *  the picture, each ring differently, so that the photo jumps in circles and yet runs on steadily; the centre of
 *  the rings wanders.
 *
 *  The three colours are displaced a little differently, as in real prisms, so the ring edges have colour fringes.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the centre wanders (integrated)
 *    audioSwell   -> the strength of the prisms
 *
 *  Knobs: sizeP (the width of the rings), hueP.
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
    vec2  cen = vec2( 0.3 * sin( 0.03 * audioAdvance + 0.05 * sceneTime ),
                      0.2 * cos( 0.025 * audioAdvance + 0.04 * sceneTime ) );
    vec2  q = p - cen;
    float r = length( q );
    float w = 0.035 + 0.06 * clamp( sizeP, 0.0, 1.0 );
    float fr = fract( r / w );
    float S = 0.45 + 0.45 * clamp( audioSwell, 0.0, 1.0 );
    vec2  dir = q / max( r, 1e-4 );
    float disp = ( fr - 0.5 ) * w * S * 2.0;
    vec3  col;
    for ( int k = 0; k < 3; ++k )
    {
        float dk = disp * ( 1.0 + 0.12 * ( float( k ) - 1.0 ) );
        vec2  uv = ( p - dir * dk ) * 0.8 + 0.5;
        vec3  c = imgLod( uv, 0.5 );
        col[k] = c[k];
    }
    float groove = smoothstep( 0.0, 0.05, fr ) * ( 1.0 - 0.0 * fr );
    col *= 0.78 + 0.28 * groove;
    finish( col * 1.1 );
}
