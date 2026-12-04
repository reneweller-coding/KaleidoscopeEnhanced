#version 330 core
/*****************************************************************************\
 *                              PlasmaVortexGrid.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PLASMA VORTEX GRID: a glowing funnel grid swirled by a TRAVELING SPIRAL WAVE (rigid base rotation + bounded
 *  radial wave - no mesh shear), the camera banking around and into the funnel.
 *
 *    audioKick -> shock tsunami    audioSubBass -> funnel depth
 *    audioSpectrum -> Bessel ripple heights
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

in vec3 vWorld; ///< World position (from the vertex stage).
in vec2 vUV;    ///< Texture coordinate 0..1 over the screen (from the vertex stage).
in vec4 vCol;   ///< Colour (from the vertex stage).
in vec2 vSlide; ///< How far the grid slides under the pixel in a frame of 1/30 s, in cells (from the vertex stage).

uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    // Glowing laser grid lines across the heightfield
    // Filtered over the pixel: a line of half a tenth of a cell, box-filtered by the cell's size on screen, and where
    // cells get smaller than some pixels their mean.  (Unfiltered, 220 x 120 lines below the pixel's size shimmered:
    // one frame of the look run was all but uncorrelated with the next -- the change over two frames no larger than
    // over one, 04.12.2026.)
    vec2 grid_g = vUV * vec2( 220.0, 120.0 );
    vec2 grid_fw = max( fwidth( grid_g ), vec2( 1e-4 ) );
    vec2 grid_d = abs( fract( grid_g ) - 0.5 );
    vec2 grid_lines = clamp( ( 0.05 + 0.5 * grid_fw - grid_d ) / grid_fw, 0.0, 1.0 );
    grid_lines = mix( grid_lines, vec2( 0.1 ), smoothstep( 0.2, 0.5, grid_fw ) );
    // and their mean where they slide more than an eighth of a cell in a frame (since 04.12.2026, see vSlide)
    grid_lines = mix( grid_lines, vec2( 0.1 ), smoothstep( vec2( 0.12 ), vec2( 0.25 ), vSlide ) );
    float grid_glow = max( grid_lines.x, grid_lines.y );

    // Sample texture projected onto the whirlpool
    vec3 photo = ( interpolation * texture( tex0, vUV ) + ( 1.0 - interpolation ) * texture( tex1, vUV ) ).rgb;

    vec3 col = vCol.rgb * ( 0.3 + 0.7 * grid_glow );
    col += photo * 0.4;
    col += grid_glow * vec3( 1.0, 0.9, 0.7 ) * 1.5;

    // Atmospheric depth fade
    float dist = length( vWorld );
    col *= exp( -dist * 0.015 );

    fragColor = vec4( col, 1.0 );
}
