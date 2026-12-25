#version 330 core
/*****************************************************************************\
 *                              PhotonicTopologicalEdgeStates.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PHOTONIC TOPOLOGICAL EDGE STATES: 3D ribbon lattice of coupled optical waveguides.
 *
 *  Demonstrates robust, backscattering-immune topological edge currents routing light pulses around defects, with
 *  core laser pulses and iridescent photo texturing.
 *
 *    audioAdvance -> drives edge current photon propagation velocity
 *    audioKick    -> flashes high-energy laser pulse injection bursts
 *    audioSwell   -> thickens waveguide ribbon width & cladding glow
 *    audioCentroid-> shifts topological edge band spectrum
 *
 *  Per-activation variety:
 *    ribbonWidthP float waveguide ribbon thickness          (0.02..0.1)
 *    edgeSpeedP   float topological pulse propagation speed (0.8..3.0)
 *    glowP        float waveguide cladding luminance         (0.8..2.5)
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

in vec2  vUV;       ///< Texture coordinate 0..1 over the screen (from the vertex stage).
in float vSide;     ///< Which side of a strip (from the vertex stage).
in float vRibbonID; ///< Ribbon ID (from the vertex stage).
in vec3  vCol;      ///< Colour (from the vertex stage).
in float vPulse;    ///< Pulse (from the vertex stage).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

uniform float glowP; ///< Glow / afterglow knob, 0..1.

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

/**  The house palette: a colour of the photo on an arc that turns with the music's hue.
 *
 * @param t  Position on the palette arc, 0..1 for one turn. (in)
 *
 * @return
 *   The palette colour (RGB).
 **/
vec3 imgPalette( float t )
{
    float ang = audioChromaHue + audioAdvance * 0.04 + t * 6.2831853;
    float rad = 0.16 + 0.08 * sin( audioAdvance * 0.013 );
    // the photo at a coarse mip (~64 texels): the point drifts with the key, and at full detail every fine line it
    // crossed flashed the palette for a few frames (the jump screening of 02.12.2026)
    vec2  puv = clamp( vec2( 0.5 ) + rad * vec2( cos( ang ), sin( ang ) ), 0.0, 1.0 );
    vec3 col = ( interpolation * textureLod( tex0, puv, 4.0 ) + ( 1.0 - interpolation ) * textureLod( tex1, puv, 4.0 ) )
                   .rgb;
    float g = dot( col, vec3( 0.333 ) );
    return mix( vec3( g ), col, 0.55 + 0.45 * audioValence );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    // Waveguide core profile across ribbon side (-1 to +1)
    float core_falloff = 1.0 - abs( vSide );
    float core_glow = pow( core_falloff, 2.5 );
    float edge_rim = exp( -abs( abs( vSide ) - 0.9 ) * 15.0 );

    // Sample background photo mapped along waveguide ribbon length
    vec2 photo_uv = 1.0 - abs( fract( 0.5 * ( vec2( vUV.x * 2.0, vUV.y ) ) ) * 2.0 - 1.0 );
    vec3 photo_sample = img( photo_uv );

    // Combine vertex color, photo, and laser pulse
    vec3 col = vCol * ( 0.6 + 0.4 * photo_sample );
    col += vCol * core_glow * ( glowP > 0.01 ? glowP : 1.2 ) * ( 0.8 + 0.4 * audioSwell );
    col += vec3( 0.9, 0.95, 1.0 ) * vPulse * 2.5;
    col += vCol * edge_rim * 1.5;
    // (03.12.2026: the kick at 0.8 on the specular and 0.08 on the colour, from 3.0 and 0.3 -- the whole body
    // went white in the frame of a hit; the catalogue bench counted it in a dozen of these scenes)
    col += vCol * ( audioKick * 0.08 );

    // Soft knee compression
    col /= 1.0 + 0.35 * max( col.r, max( col.g, col.b ) );
    fragColor = vec4( clamp( col, 0.0, 1.0 ), 1.0 );
}
