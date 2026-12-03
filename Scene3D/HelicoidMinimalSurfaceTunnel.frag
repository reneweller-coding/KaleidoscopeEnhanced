#version 330 core
/*****************************************************************************\
 *                              HelicoidMinimalSurfaceTunnel.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  HELICOID MINIMAL SURFACE TUNNEL: 220x120 heightfield grid of an infinite double-helical minimal surface (the
 *  only ruled minimal surface besides the plane).
 *
 *  Ruled spiral ramps, zero mean curvature lighting, specular sheen, and photo texturing.
 *
 *    audioAdvance -> drives continuous helical winding & camera spiral advance
 *    audioKick    -> flashes ruled line reflection glints & caustic highlights
 *    audioSwell   -> widens minimal surface tunnel radius & ramp breadth
 *    audioCentroid-> shifts ruled spiral minimal surface color spectra
 *
 *  Per-activation variety:
 *    helicoidPitchP float helical ramp screw pitch           (0.3..1.2)
 *    specularP      float minimal surface specular reflection (0.8..2.5)
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

in vec2  vUV;            ///< Texture coordinate 0..1 over the screen (from the vertex stage).
in vec3  vNormal;        ///< Surface normal (from the vertex stage).
in vec3  vCol;           ///< Colour (from the vertex stage).
in float vHelicoidAngle; ///< Helicoid angle (from the vertex stage).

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

    // Ruled surface line markings along radius
    vec2  p = vUV * 2.0 - 1.0;
    float ruled_line = exp( -abs( fract( p.x * 12.0 ) - 0.5 ) * 12.0 );

    vec3 photo = img( vUV );

    vec3 col = vCol * ( 0.6 + 0.4 * photo ) * ( 0.4 + 0.6 * diff );
    // (03.12.2026: the kick at 0.8 on the specular and 0.08 on the colour, from 3.0 and 0.3 -- the whole body
    // went white in the frame of a hit; the catalogue bench counted it in a dozen of these scenes)
    col += vec3( 0.95, 0.95, 1.0 ) * spec * ( 1.0 + 0.8 * audioKick );
    col += vCol * ruled_line * 0.8;
    col *= ( 0.85 + 0.35 * audioSwell );
    col += vCol * ( audioKick * 0.08 );

    // Soft knee compression
    col /= 1.0 + 0.35 * max( col.r, max( col.g, col.b ) );
    col *= 2.65; // measured-dark lift (visual pass)
    fragColor = vec4( clamp( col, 0.0, 1.0 ), 1.0 );
}
