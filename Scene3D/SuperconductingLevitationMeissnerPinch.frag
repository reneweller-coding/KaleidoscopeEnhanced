#version 330 core
/*****************************************************************************\
 *                              SuperconductingLevitationMeissnerPinch.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SUPERCONDUCTING LEVITATION MEISSNER PINCH: an ARRAY of eight levitation cells -- stable magnetic levitation via
 *  the Meissner-Ochsenfeld effect and flux pinning over high-Tc YBCO discs, each on a wide cryostat cold plate
 *  whose rim meets its neighbours', so the bed spans the frame.
 *
 *  Expelled magnetic flux lines, fluxon vortex pinning channels, metallic mirror sheen, and cryogenic photo
 *  texturing.
 *
 *    audioAdvance -> navigates magnetic flux pinning creep & levitating magnet precession
 *    audioKick    -> brightens magnetic flux expulsion compression & quantum pinning bursts (light, 40 %)
 *    audioSwell   -> widens magnetic levitation gap distance & superconducting diamagnetic glow
 *    audioHighSlow-> shifts YBCO superconducting transition & diamagnetic color spectra (slow)
 *
 *  Per-activation variety:
 *    diskScaleP float superconductor disk scale, remapped to a narrow band now
 *               that eight assemblies share the frame       (0.8..2.2)
 *    specularP  float permanent magnet facet specular gain  (0.8..2.5)
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

in vec2  vUV;           ///< Texture coordinate 0..1 over the screen (from the vertex stage).
in vec3  vNormal;       ///< Surface normal (from the vertex stage).
in vec3  vCol;          ///< Colour (from the vertex stage).
in float vMeissnerGlow; ///< Meissner glow (from the vertex stage).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float audioKick;  ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell; ///< Slow loudness envelope, 0..1 (seconds).

uniform float specularP; ///< Specular knob, 0..1.

/**  The photo at a coordinate: the cross-fade of tex0 and tex1.
 *
 * @param uv  Coordinate in the photo, 0..1. (in)
 *
 * @return
 *   The cross-faded photo colour (RGB).
 **/
vec3 img( vec2 uv )
{
    return ( interpolation * texture( tex0, uv ) + ( 1.0 - interpolation ) * texture( tex1, uv ) ).rgb;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec3  light_dir = normalize( vec3( 0.5, 0.6, 0.7 ) );
    float diff = max( 0.0, dot( vNormal, light_dir ) );
    float spec = pow( max( 0.0, dot( reflect( -light_dir, vNormal ), vec3( 0.0, 0.0, 1.0 ) ) ), 24.0 )
                 * ( specularP > 0.01 ? specularP : 1.2 );

    vec3 photo = img( vUV );

    // Fluxon vortex pinning channels: an Abrikosov lattice creeping across the
    // superconductor's face. Constant coefficients on `time` (anti-flicker safe),
    // ~0.3 Hz, and it is the fine surface detail the header promises but that the
    // shading never actually drew.
    float fx = sin( vUV.x * 44.0 + time * 0.9 ) * sin( vUV.y * 26.0 - time * 0.7 );
    float fluxon = 0.72 + 0.28 * fx;

    vec3 col = vCol * ( 0.6 + 0.4 * photo ) * ( 0.4 + 0.6 * diff ) * fluxon;
    // (03.12.2026: the kick at 0.8 on the specular and 0.08 on the colour, from 3.0 and 0.3 -- the whole body
    // went white in the frame of a hit; the catalogue bench counted it in a dozen of these scenes)
    // (0.4 since 04.12.2026)
    col += vec3( 0.95, 0.95, 1.0 ) * min( spec * ( 1.0 + 0.4 * audioKick ), 1.6 );
    col += min( vec3( 0.2, 0.85, 1.0 ) * vMeissnerGlow * 2.2, vec3( 0.35, 1.10, 1.30 ) );
    col *= ( 0.85 + 0.35 * audioSwell );
    col += vCol * ( audioKick * 0.08 );

    // Soft knee compression
    col /= 1.0 + 0.35 * max( col.r, max( col.g, col.b ) );
    fragColor = vec4( clamp( col, 0.0, 1.0 ), 1.0 );
}
