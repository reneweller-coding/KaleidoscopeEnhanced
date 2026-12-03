#version 330 core
/*****************************************************************************\
 *                              BoySurfaceCrossCapImmersion.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  BOY SURFACE CROSS-CAP IMMERSION: 3D non-orientable immersion of the real projective plane RP^2 without singular
 *  points.
 *
 *  Displays three-fold rotational symmetry, self-intersecting triple-point core, double-sided Fresnel glow, and
 *  continuous photo-palette texturing.
 *
 *    audioAdvance -> rotates non-orientable surface sheets through 3D space
 *    audioKick    -> flashes triple-point self-intersection contact core
 *    audioSwell   -> enriches projective surface volume & translucency
 *    audioCentroid-> shifts three-fold symmetry harmonic colors
 *    audioKick    -> also swells the far-field dust motes
 *
 *  The frame is filled by three NESTED counter-rotating shells of the same
 *  immersion (hero / mid / outer) plus a frustum-spread dust field; the vertex
 *  stage splits the host grid into those four sub-meshes and hands each one its
 *  own brightness in vDim.
 *
 *  Per-activation variety:
 *    boyScaleP float projective surface scale                (0.8..2.2)
 *    symmetryP float 3-fold symmetry warping factor          (0.6..1.8)
 *    fresnelP  float double-sided edge rim glow              (0.8..2.5)
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

in vec2  vUV;          ///< Texture coordinate 0..1 over the screen (from the vertex stage).
in vec3  vNormal;      ///< Surface normal (from the vertex stage).
in vec3  vCol;         ///< Colour (from the vertex stage).
in float vTriplePoint; ///< Triple point (from the vertex stage).
in float vDim;         ///< Dim (from the vertex stage).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float audioKick;  ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell; ///< Slow loudness envelope, 0..1 (seconds).

uniform float fresnelP; ///< Fresnel knob: double-sided edge rim glow, 0.8..2.5.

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
    float diff = max( 0.0, abs( dot( vNormal, light_dir ) ) );
    float fresnel = pow( 1.0 - abs( dot( vNormal, vec3( 0.0, 0.0, 1.0 ) ) ), 2.5 )
                    * ( fresnelP > 0.01 ? fresnelP : 1.2 );

    vec3 photo = img( vUV );

    vec3 col = vCol * ( 0.6 + 0.4 * photo ) * ( 0.5 + 0.5 * diff );
    col += vCol * fresnel * 1.6;
    col += vec3( 0.95, 0.95, 1.0 ) * vTriplePoint * 2.2;
    col *= ( 0.85 + 0.35 * audioSwell );
    // (03.12.2026: the kick at 0.8 on the specular and 0.08 on the colour, from 3.0 and 0.3 -- the whole body
    // went white in the frame of a hit; the catalogue bench counted it in a dozen of these scenes)
    col += vCol * ( audioKick * 0.08 );

    // Per-shell / dust brightness (hero 1.0, mid 0.62, outer 0.36, motes ~0.3)
    col *= vDim;

    // Highlight rolloff: transparent below 0.7, hard-limited above it, so more
    // nested geometry can never push the frame into clipping.
    float m = max( col.r, max( col.g, col.b ) );
    col *= 1.0 / ( 1.0 + max( 0.0, m - 0.7 ) );
    fragColor = vec4( clamp( col, 0.0, 1.0 ), 1.0 );
}
