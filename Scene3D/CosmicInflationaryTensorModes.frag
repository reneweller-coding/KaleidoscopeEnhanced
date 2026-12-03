#version 330 core
/*****************************************************************************\
 *                              CosmicInflationaryTensorModes.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  COSMIC INFLATIONARY TENSOR MODES: 220x120 heightfield grid of primordial gravitational wave tensor fluctuations
 *  from the inflationary epoch.
 *
 *  Plus (+) and cross (x) polarization metric strains stretch and squeeze spacetime grid lines with cosmic
 *  microwave background photo texturing.
 *
 *    audioAdvance -> propagates cosmological tensor gravitational wave perturbations
 *    audioKick    -> flashes quantum metric fluctuation horizon re-entry bursts
 *    audioSwell   -> widens inflationary spacetime metric tensor strain amplitude
 *    audioCentroid-> shifts tensor mode quadrupolar temperature anisotropy spectra
 *
 *  Per-activation variety:
 *    tensorScaleP float gravitational wave metric strain amplitude(0.6..2.2)
 *    specularP    float spacetime metric grid specular highlight  (0.8..2.5)
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

in vec2  vUV;            ///< Texture coordinate 0..1 over the screen (from the vertex stage).
in vec3  vNormal;        ///< Surface normal (from the vertex stage).
in vec3  vCol;           ///< Colour (from the vertex stage).
in float vGravWavePhase; ///< Grav wave phase (from the vertex stage).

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

    // Spacetime coordinate grid lines
    vec2  p = vUV * 22.0;
    float grid_line = exp( -abs( fract( p.x ) - 0.5 ) * 16.0 ) + exp( -abs( fract( p.y ) - 0.5 ) * 16.0 );

    vec3 photo = img( vUV );

    vec3 col = vCol * ( 0.6 + 0.4 * photo ) * ( 0.4 + 0.6 * diff );
    // (03.12.2026: the kick at 0.8 on the specular and 0.08 on the colour, from 3.0 and 0.3 -- the whole body
    // went white in the frame of a hit; the catalogue bench counted it in a dozen of these scenes)
    col += vec3( 0.95, 0.95, 1.0 ) * spec * ( 1.0 + 0.8 * audioKick );
    col += vCol * grid_line * 0.8;
    col *= ( 0.85 + 0.35 * audioSwell );
    col += vCol * ( audioKick * 0.08 );

    // Soft knee compression
    col /= 1.0 + 0.35 * max( col.r, max( col.g, col.b ) );
    fragColor = vec4( clamp( col, 0.0, 1.0 ), 1.0 );
}
