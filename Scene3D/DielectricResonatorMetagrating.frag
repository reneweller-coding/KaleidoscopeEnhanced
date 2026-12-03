#version 330 core
/*****************************************************************************\
 *                              DielectricResonatorMetagrating.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  DIELECTRIC RESONATOR METAGRATING: 2D array of resonant high-refractive-index silicon dielectric nanopillars.
 *
 *  High-Q electric and magnetic Mie dipole resonances, polarimetric phase retardation, diffraction beam splitting,
 *  and photo-derived optical texturing.
 *
 *    audioAdvance -> navigates dielectric polarimetric phase wavefront translation
 *    audioKick    -> flashes high-Q Mie dipole resonance optical transmission bursts
 *    audioSwell   -> thickens silicon nanopillar cross-section & dielectric field glow
 *    audioCentroid-> shifts Mie resonance optical transmission wavelength spectra
 *
 *  Per-activation variety:
 *    mieGlowP  float Mie dipole resonance field luminance (0.8..2.5)
 *    specularP float silicon facet specular reflectivity  (0.8..2.2)
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

in vec2  vUV;           ///< Texture coordinate 0..1 over the screen (from the vertex stage).
in vec3  vNormal;       ///< Surface normal (from the vertex stage).
in vec3  vCol;          ///< Colour (from the vertex stage).
in float vMieResonance; ///< Mie resonance (from the vertex stage).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float audioKick;  ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell; ///< Slow loudness envelope, 0..1 (seconds).

uniform float mieGlowP;  ///< Mie glow knob: Mie dipole resonance field luminance (0.8..2.5).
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

    vec2  p = vUV * 2.0 - 1.0;
    float edge_glow = exp( -abs( max( abs( p.x ), abs( p.y ) ) - 0.88 ) * 16.0 );

    vec3 photo = img( vUV );

    vec3 col = vCol * ( 0.6 + 0.4 * photo ) * ( 0.4 + 0.6 * diff );
    // (03.12.2026: the kick at 0.8 on the specular and 0.08 on the colour, from 3.0 and 0.3 -- the whole body
    // went white in the frame of a hit; the catalogue bench counted it in a dozen of these scenes)
    col += vec3( 0.95, 0.95, 1.0 ) * spec * ( 1.0 + 0.8 * audioKick );
    col += vCol * vMieResonance * ( mieGlowP > 0.01 ? mieGlowP : 1.3 ) * 1.5;
    col += vCol * edge_glow * 1.4;
    col *= ( 0.85 + 0.35 * audioSwell );
    col += vCol * ( audioKick * 0.08 );

    // Soft knee compression
    col /= 1.0 + 0.35 * max( col.r, max( col.g, col.b ) );
    col *= 2.66; // measured-dark lift (visual pass)
    // Highlights x0.5 before the clamp (17.10.2026): 22 % of the frame was bright, colourless and flat -- values
    // above 1 clipped to one plateau, which the soft knee and the auto exposure turned into a flat grey.  The
    // auto exposure lifts the frame back; the highlights keep their gradation.
    const float HiK = 0.5;
    fragColor = vec4( clamp( col * HiK, 0.0, 1.0 ), 1.0 );
}
