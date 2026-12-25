#version 330 core
/*****************************************************************************\
 *                              SuperfluidVortexTangle.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Draws a tangle of quantized superfluid vortex rings as glowing point sprites, blending a
 *  deep-ocean-blue-to-electric-cyan/emerald circulation colour with a faint reflection of the current slideshow
 *  photo.
 *
 *  vCirc (local circulation, from the vertex stage) drives a pulsing core
 *  glow that brightens toward white; vRingID cycles the base circulation hue
 *  over time; audioKick punches overall brightness (scaled by the vortexP
 *  preset), and audioChromaHue plus hueP rotate the final colour. A
 *  soft-knee tone map keeps hot audio from clipping to flat white.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

in vec3  vPos;    ///< Position (from the vertex stage).
in float vCirc;   ///< Circ (from the vertex stage).
in float vRingID; ///< Ring ID (from the vertex stage).

uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float glowP;   ///< Glow / afterglow knob, 0..1.
uniform float vortexP; ///< Vortex knob, 0.5..2.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  Rotates a colour's hue by an angle (about the grey axis).
 *
 * @param c  The colour. (in)
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The colour with its hue turned.
 **/
vec3 hueRot( vec3 c, float a )
{
    vec3  k = vec3( 0.57735026919 );
    float cs = cos( a ), sn = sin( a );
    return c * cs + cross( k, c ) * sn + k * dot( k, c ) * ( 1.0 - cs );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float glw = ( glowP > 0.0 ) ? glowP : 1.0;
    float vtx = ( vortexP > 0.0 ) ? vortexP : 1.0;
    float hue = ( hueP > 0.0 ) ? hueP : 0.0;

    // Quantum circulation colors (deep ocean blue to electric cyan/emerald)
    vec3 blue_circ = vec3( 0.05, 0.35, 1.0 );
    vec3 green_circ = vec3( 0.10, 1.00, 0.75 );
    vec3 vortex_col = mix( blue_circ, green_circ, 0.5 - 0.5 * cos( 6.2831853 * ( vRingID * 0.2 + time * 0.15 ) ) );

    // Circulation pulse wave
    float pulse = sin( vCirc * 10.0 - time * 8.0 ) * 0.5 + 0.5;
    vec3  core_glow = mix( vortex_col, vec3( 1.0 ), pulse * 0.7 );

    // Photo reflection mapping
    vec2 photo_uv = vPos.xy * 0.15 + 0.5;
    vec3 photo_col = img( 1.0 - abs( fract( 0.5 * photo_uv ) * 2.0 - 1.0 ) ); // mirrored beyond its edge

    vec3 col = ( core_glow * 2.2 + photo_col * 0.4 ) * ( 0.9 + 0.36 * audioKick ) * vtx * glw; // (0.8 + 1.2 until
                                                                                               // 04.12.2026)

    col = hueRot( col, audioChromaHue + hue );
    // Catalogue review: soft-knee exposure — hot audio compresses
    // instead of clipping the whole frame to white.
    vec3 cat_tone = ( col ) * 0.5;
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( cat_tone, 1.0 );
}
