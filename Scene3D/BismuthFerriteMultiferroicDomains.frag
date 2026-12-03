#version 330 core
/*****************************************************************************\
 *                              BismuthFerriteMultiferroicDomains.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  BISMUTH FERRITE MULTIFERROIC DOMAINS: 3D quad terraces of multiferroic domain walls in BiFeO3.
 *
 *  Displays cross-coupled ferroelectric polarization terraces, conductive domain wall channels, metallic ceramic
 *  reflections, and photo texturing.
 *
 *    audioAdvance -> switches ferroelectric domain wall polarization states
 *    audioKick    -> flashes conductive domain wall nano-channel current pulses
 *    audioSwell   -> thickens multiferroic terrace step height & ceramic sheen
 *    audioCentroid-> shifts polarization domain color spectra
 *
 *  Per-activation variety:
 *    stepHeightP  float domain terrace step elevation        (0.04..0.18)
 *    channelGlowP float conductive domain wall edge luminance (0.8..2.5)
 *    specularP    float perovskite ceramic specular sheen     (0.8..2.2)
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

in vec2  vUV;         ///< Texture coordinate 0..1 over the screen (from the vertex stage).
in vec3  vNormal;     ///< Surface normal (from the vertex stage).
in vec3  vCol;        ///< Colour (from the vertex stage).
in float vDomainType; ///< Domain type (from the vertex stage).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float audioKick;  ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell; ///< Slow loudness envelope, 0..1 (seconds).

uniform float channelGlowP; ///< Channel glow knob: conductive domain wall edge luminance (0.8..2.5).
uniform float specularP;    ///< Specular knob, 0..1.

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
    // Quad edge conductive channel detection
    vec2  edge_uv = abs( vUV * 2.0 - 1.0 );
    float edge_dist = max( edge_uv.x, edge_uv.y );
    float channel_glow = smoothstep( 0.82, 0.98, edge_dist ) * ( channelGlowP > 0.01 ? channelGlowP : 1.2 );

    vec3  light_dir = normalize( vec3( 0.4, 0.6, 0.7 ) );
    float diff = max( 0.0, dot( vNormal, light_dir ) );
    float spec = pow( max( 0.0, dot( reflect( -light_dir, vNormal ), vec3( 0.0, 0.0, 1.0 ) ) ), 24.0 )
                 * ( specularP > 0.01 ? specularP : 1.2 );

    vec3 photo = img( vUV );

    vec3 col = vCol * ( 0.6 + 0.4 * photo ) * ( 0.5 + 0.5 * diff );
    col += vec3( 0.9, 0.95, 1.0 ) * channel_glow * ( 1.0 + 3.0 * audioKick );
    col += vec3( 1.0, 0.95, 0.8 ) * spec;
    col *= ( 0.85 + 0.35 * audioSwell );
    // (03.12.2026: the kick at 0.8 on the specular and 0.08 on the colour, from 3.0 and 0.3 -- the whole body
    // went white in the frame of a hit; the catalogue bench counted it in a dozen of these scenes)
    col += vCol * ( audioKick * 0.08 );

    // Soft knee compression
    col /= 1.0 + 0.35 * max( col.r, max( col.g, col.b ) );
    col *= 2.35; // measured-dark lift (visual pass)
    fragColor = vec4( clamp( col, 0.0, 1.0 ), 1.0 );
}
