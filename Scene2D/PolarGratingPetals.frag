#version 330 core
/*****************************************************************************\
 *                              PolarGratingPetals.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  POLAR GRATING PETALS: a grating in polar coordinates -- an angular and a radial frequency -- modulated by the
 *  photo: a pattern of petals in whose blades the photo stands; its brightness bends the lines so the picture is
 *  drawn in their wavering.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the petal count steps along with the key (cross-faded, integrated)
 *    audioSwell      -> the radial frequency and the photo's bend
 *    audioAdvance    -> the pattern turns and runs outward (integrated)
 *
 *  Knobs: petalsP (the base petal count), radialP (the base radial frequency), hueP.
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

uniform float petalsP; ///< Petals knob: the base petal count, 0..1.
uniform float radialP; ///< Radial knob: the base radial frequency, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    float t = sceneTime * 0.2 + 1.5 * audioAdvance;
    float nf = 5.0 + 10.0 * clamp( petalsP, 0.0, 1.0 );
    // The count of petals rises and falls with the harmony (by up to four), and between two counts the two
    // gratings are mixed as pictures.  Until 03.12.2026 the count stayed n and the fraction of the next one wrapped:
    // ( 1 - fr ) * n * th + fr * ( n + 1 ) * th went from n + 1 petals back to n in one frame at every wrap (21 times
    // its neighbourhood on the catalogue bench), and a fractional count tore the grating along the angle's seam.
    float m = nf + 4.0 * ( 0.5 - 0.5 * cos( 0.15 * audioHarmAdvance ) );
    float n = floor( m );
    float fr = smoothstep( 0.55, 1.0, fract( m ) );
    float th = atan( p.y, p.x );
    float r = length( p );
    float L = luma( imgLod( uv, 1.5 ) );
    float F = 3.0 + 9.0 * clamp( radialP, 0.0, 1.0 ) + 4.0 * clamp( audioSwell, 0.0, 1.0 );
    float ph = 6.2831853 * ( F * r - 0.3 * t ) + 3.0 * ( 0.5 + clamp( audioSwell, 0.0, 1.0 ) ) * L + 0.4 * t;
    float g = mix( 0.5 + 0.5 * cos( ph + n * th ), 0.5 + 0.5 * cos( ph + ( n + 1.0 ) * th ), fr );
    vec3  col = imgLod( uv, 0.5 ) * ( 0.3 + 0.9 * g );
    finish( col );
}
