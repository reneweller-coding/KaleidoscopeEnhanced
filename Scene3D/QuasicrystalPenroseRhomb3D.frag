#version 330 core
/*****************************************************************************\
 *                              QuasicrystalPenroseRhomb3D.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  QUASICRYSTAL PENROSE RHOMB 3D: 3D icosahedral Penrose quasicrystal (Ammann-Kramer-Neri tiling).
 *
 *  Rhombohedral building blocks with 5-fold non-crystallographic aperiodic order, Bragg diffraction glints, golden
 *  ratio shell scaling, and photo texturing.
 *
 *    audioAdvance -> rotates 6D-to-3D projection slice & aperiodic phason dynamics
 *    audioKick    -> flashes 5-fold Bragg diffraction specular reflections
 *    audioSwell   -> thickens rhombohedron crystal facet cross-section & sheen
 *    audioCentroid-> shifts aperiodic quasi-lattice color spectra
 *
 *  Per-activation variety:
 *    cubeSizeP float rhombohedral crystal facet size          (0.03..0.12)
 *    specularP float quasicrystal facet specular highlight    (0.8..2.5)
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

in vec3  vNormal;     ///< Surface normal (from the vertex stage).
in vec3  vCol;        ///< Colour (from the vertex stage).
in float vQuasiShell; ///< Quasi shell (from the vertex stage).
in vec3  vLocalPos;   ///< Object-space position (from the vertex stage).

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

    vec3  a_pos = abs( vLocalPos );
    float edge_glow = smoothstep( 0.42, 0.5, max( max( a_pos.x, a_pos.y ), a_pos.z ) );

    vec2 photo_uv = 1.0 - abs( fract( 0.5 * ( vLocalPos.xy * 2.0 + 0.5 ) ) * 2.0 - 1.0 );
    vec3 photo = img( photo_uv );

    vec3 col = vCol * ( 0.6 + 0.4 * photo ) * ( 0.4 + 0.6 * diff );
    // (03.12.2026: the kick at 0.8 on the specular and 0.08 on the colour, from 3.0 and 0.3 -- the whole body
    // went white in the frame of a hit; the catalogue bench counted it in a dozen of these scenes)
    col += vec3( 0.95, 0.95, 1.0 ) * spec * ( 1.0 + 0.8 * audioKick );
    col += vCol * edge_glow * 1.5;
    col *= ( 0.85 + 0.35 * audioSwell );
    col += vCol * ( audioKick * 0.08 );

    // Shell depth cue.  vQuasiShell (the rhomb's distance from the lattice
    // centre) was passed through and never read; with the whole 4900-cube
    // lattice now drawing, the inner shells would otherwise be buried in an
    // undifferentiated mass.  Outer shells sit back a stop, which is both the
    // depth read and the guard against the dense core over-exposing.
    // 0.68, not 0.55: most of a sqrt-distributed ball IS the outer shells, so
    // the old figure was really a global -45% exposure on a frame that already
    // measured luma 0.011.
    col *= mix( 1.0, 0.68, clamp( vQuasiShell / 3.8, 0.0, 1.0 ) );

    // Soft knee compression
    col /= 1.0 + 0.35 * max( col.r, max( col.g, col.b ) );
    fragColor = vec4( clamp( col, 0.0, 1.0 ), 1.0 );
}
