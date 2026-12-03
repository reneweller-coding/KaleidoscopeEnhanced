#version 330 core
/*****************************************************************************\
 *                              PhotoMix.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  The two photo slots cross-faded into one picture, for the compute simulations that read the photo.
 *
 *  A scene's shader mixes the two photo slots itself ( interpolation * tex0 + ( 1.0 - interpolation ) * tex1 ).
 *  A simulation that reads the photo every frame (the spectrum filter, the pixel sort, the shards, the particles'
 *  colours, the fluid's dye) took the slot on screen alone: it showed the old photo to the last frame of the photos'
 *  cross-fade and the new one from the next, when the slots change places.  RenderPipeline::photoForSims() draws
 *  this mix while a cross-fade runs and hands it to them instead; the alpha (a photo's depth map) is mixed with
 *  the colours.
 *
 *  @author René Weller
 */
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.
uniform vec2      resolution;    ///< Size of the render target in pixels.
out vec4          fragColor;     ///< The pixel's colour (output).

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 uv = gl_FragCoord.xy / resolution;
    fragColor = interpolation * texture( tex0, uv ) + ( 1.0 - interpolation ) * texture( tex1, uv );
}
