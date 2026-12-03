#version 330 core
/*****************************************************************************\
 *                              AbneyShiftHueDrift.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ABNEY SHIFT HUE DRIFT: the Abney effect: white light changes the hue of a saturated colour; the picture shows
 *  the photo whose hue shifts with the dilution, changing from saturated to pale.
 *
 *  The colours are diluted with white by a share that swells and fades, and the hue is turned by an amount that
 *  depends on the hue and the dilution, the way the Abney effect turns blues towards purple and yellows towards
 *  green.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the dilution with white (the share of white light)
 *    audioAdvance -> the dilution breathes (integrated)
 *
 *  Knobs: sizeP (the strength of the shift), hueP.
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
/**  HSV (all 0..1) to RGB.
 *
 * @param c  Hue, saturation and value, all 0..1. (in)
 *
 * @return
 *   The RGB colour.
 **/
vec3 hsv2rgb( vec3 c )
{
    vec3 k = clamp( abs( mod( c.x * 6.0 + vec3( 0.0, 4.0, 2.0 ), 6.0 ) - 3.0 ) - 1.0, 0.0, 1.0 );
    return c.z * mix( vec3( 1.0 ), k, c.y );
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
    vec3  c = imgLod( p * 0.85 + 0.5, 0.6 );
    float mx = max( c.r, max( c.g, c.b ) );
    float mn = min( c.r, min( c.g, c.b ) );
    float d = mx - mn;
    float h = 0.0;
    if ( d > 1e-4 )
    {
        if ( mx == c.r )
            h = mod( ( c.g - c.b ) / d, 6.0 );
        else if ( mx == c.g )
            h = ( c.b - c.r ) / d + 2.0;
        else
            h = ( c.r - c.g ) / d + 4.0;
    }
    h /= 6.0;
    float dil = clamp( 0.1 + 0.6 * clamp( audioSwell, 0.0, 1.0 ) + 0.25 * sin( 0.04 * audioAdvance + 0.05 * sceneTime ),
                       0.0, 0.95 );
    float sh = ( 0.12 + 0.2 * clamp( sizeP, 0.0, 1.0 ) ) * dil * sin( 6.2831853 * ( h - 0.1 ) );
    float s = d / max( mx, 1e-3 );
    vec3  col = hsv2rgb( vec3( fract( h + sh ), s * ( 1.0 - dil ), mx ) );
    col = mix( col, vec3( luma( col ) ), 0.0 ) + vec3( dil * 0.18 * mx );
    finish( col * 1.1 );
}
