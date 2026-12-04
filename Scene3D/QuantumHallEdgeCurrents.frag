#version 330 core
/*****************************************************************************\
 *                              QuantumHallEdgeCurrents.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Shades the 20 chiral edge-current ribbons of the Quantum Hall scene: a soft-edged glowing strip per ribbon,
 *  blended with a scrolling sample of the live slideshow photo and brightened toward its edges.
 *
 *  This fragment stage reads no audio uniforms directly — all of the audio
 *  reactivity (cyclotron skipping-orbit radius from audioBass, kick phase
 *  jumps from audioKick, chiral pulse timing, hue rotation from
 *  audioChromaHue/audioSwell) is computed per-vertex in
 *  QuantumHallEdgeCurrents.vert and arrives here already baked into vCol;
 *  this shader only uses vSide for the cross-ribbon edge glow and vLength to
 *  scroll the photo sample lengthwise along the ribbon.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

in vec4  vCol;    ///< Colour (from the vertex stage).
in float vSide;   ///< Which side of a strip (from the vertex stage).
in float vLength; ///< Length (from the vertex stage).

uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    // (mirrored since 04.12.2026: fract() cut a seam across the photo that ran down every ribbon, and the texture
    // lookup drew a line of the coarsest mip along it)
    float v = vLength * 4.0 + time * 0.2;
    vec2  uv = vec2( vSide * 0.5 + 0.5, abs( fract( v * 0.5 ) * 2.0 - 1.0 ) );
    vec3  photo = ( interpolation * texture( tex0, uv ) + ( 1.0 - interpolation ) * texture( tex1, uv ) ).rgb;

    float edge = smoothstep( 0.7, 0.98, abs( vSide ) );
    vec3  col = mix( vCol.rgb * 0.55, photo * 1.35, 0.65 );
    col += edge * vCol.rgb * 1.6;

    fragColor = vec4( col, 1.0 );
}
