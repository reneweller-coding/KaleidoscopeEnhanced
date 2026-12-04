#version 330 core
/*****************************************************************************\
 *                              QuantumWavepacketCollapse.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Additive point-sprite shader for a cloud of particles representing a superposed 3D quantum eigenstate wavepacket
 *  that collapses toward a shifting nodal centre on the beat.
 *
 *  Each sprite is a soft circular blob (gl_PointCoord falloff, discarded
 *  outside its radius). Its colour comes from imgPalette — a live sample of
 *  the slideshow photo whose sampling angle is driven by the per-particle
 *  phase angle vPhase plus audioPhase, and internally by audioChromaHue,
 *  audioAdvance and audioValence — pushed past normal saturation because
 *  thousands of additive sprites would otherwise pile up to plain white.
 *  Brightness follows the particle's probability density vProb, boosted by
 *  audioKick so the whole cloud flashes on the collapse transient; hueP
 *  optionally rotates the final hue. The underlying collapse motion (mixing
 *  each particle toward a moving singularity on a kick) is computed in
 *  QuantumWavepacketCollapse.vert.
 *
 *  @author René Weller
 */
in vec3  vPos;   ///< Position (from the vertex stage).
in float vProb;  ///< Prob (from the vertex stage).
in float vPhase; ///< Phase (from the vertex stage).

out vec4 fragColor; ///< The pixel's colour (output).

uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float audioPhase;   ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioAdvance; ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                            ///< backwards).
uniform float audioKick;    ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioBass;    ///< Bass band level, 0..1.
uniform float audioMid;     ///< Mid band level, 0..1.
uniform float audioHigh;    ///< High band level, 0..1.
uniform float audioSwell;   ///< Slow loudness envelope, 0..1 (seconds).

uniform float glowP;     ///< Glow / afterglow knob, 0..1.
uniform float collapseP; ///< Collapse knob, 0.5..2.
uniform float hueP;      ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.


uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.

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


/**  IMG-PALETTE (house standard): colours come from a rotating arc in the CURRENT slideshow image, so every
 * activation inherits a fresh palette from the photos; the arc follows the musical key (audioChromaHue is circular-
 * slewed = jump-free) with a slow advance drift, valence shapes saturation.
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
    vec3  pc = ( interpolation * textureLod( tex0, puv, 4.0 ) + ( 1.0 - interpolation ) * textureLod( tex1, puv, 4.0 ) )
                   .rgb;
    float pg = dot( pc, vec3( 0.333 ) );
    return mix( vec3( pg ), pc, 0.55 + 0.45 * audioValence );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float glw = ( glowP > 0.0 ) ? glowP : 1.0;
    float hue = ( hueP > 0.0 ) ? hueP : 0.0;

    vec2  circ = gl_PointCoord - vec2( 0.5 );
    float r = length( circ );
    if ( r > 0.5 )
        discard;

    float alpha = smoothstep( 0.5, 0.10, r );

    // Quantum phase chromatic mapping (complex phase angle to color).
    // Saturation is pushed past the house default because thousands of these
    // sprites accumulate additively — anything pale piles up to plain white.
    vec3 phase_color = imgPalette( ( vPhase + audioPhase ) * 0.159 );
    phase_color = mix( vec3( dot( phase_color, vec3( 0.333 ) ) ), phase_color, 1.5 );

    // Probability density intensity modulation (kick gain kept moderate for
    // the same reason: the old *2.5 burned the whole cloud to white).
    vec3 col = phase_color * ( 0.30 + 0.55 * vProb ) * ( 1.0 + audioKick * 0.4 ) * glw; // (1.1 until 04.12.2026)

    if ( hue > 0.001 )
        col = hueRot( col, hue );

    fragColor = vec4( col, alpha );
}
