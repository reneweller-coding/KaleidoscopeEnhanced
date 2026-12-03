#version 330 core
/*****************************************************************************\
 *                              EnneperMinimalSurfaceHyperfold.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ENNEPER MINIMAL SURFACE HYPERFOLD: 220x120 parametric grid of a higher-order self-intersecting Enneper minimal
 *  surface.
 *
 *  Gaussian curvature shading, double-sided specular glints, and photo texturing mapped along isothermal coordinate
 *  patches.
 *
 *    audioAdvance -> rotates isometric parameter domain through 3D space
 *    audioKick    -> flashes Gaussian curvature focal point highlights
 *    audioSwell   -> widens self-intersecting hyperfold blade amplitude
 *    audioCentroid-> shifts minimal surface harmonic color spectra
 *
 *  Per-activation variety:
 *    enneperScaleP float parameter domain scale              (0.8..2.2)
 *    hyperfoldP    float higher-order harmonic folding       (0.5..2.0)
 *    specularP     float double-sided metallic specular gain (0.8..2.5)
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

in vec2  vUV;        ///< Texture coordinate 0..1 over the screen (from the vertex stage).
in vec3  vNormal;    ///< Surface normal (from the vertex stage).
in vec3  vCol;       ///< Colour (from the vertex stage).
in float vCurvature; ///< Curvature (from the vertex stage).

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
    vec3  light_dir = normalize( vec3( 0.5, 0.7, 0.6 ) );
    float diff = max( 0.0, abs( dot( vNormal, light_dir ) ) );
    float spec = pow( max( 0.0, abs( dot( vNormal, vec3( 0.0, 0.0, 1.0 ) ) ) ), 22.0 )
                 * ( specularP > 0.01 ? specularP : 1.2 );

    vec3 photo = img( vUV );

    vec3 col = vCol * ( 0.6 + 0.4 * photo ) * ( 0.5 + 0.5 * diff );
    col += vCol * vCurvature * 2.0 * ( 0.8 + 0.4 * audioSwell );
    // (03.12.2026: the kick at 0.8 on the specular and 0.08 on the colour, from 3.0 and 0.3 -- the whole body
    // went white in the frame of a hit; the catalogue bench counted it in a dozen of these scenes)
    col += vec3( 0.95, 0.95, 1.0 ) * spec * ( 1.0 + 0.8 * audioKick );
    col += vCol * ( audioKick * 0.08 );

    // Soft knee compression
    col /= 1.0 + 0.35 * max( col.r, max( col.g, col.b ) );
    fragColor = vec4( clamp( col, 0.0, 1.0 ), 1.0 );
}
