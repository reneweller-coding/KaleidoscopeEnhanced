#version 330 core
/*****************************************************************************\
 *                              CosmicBoidsVortex.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Fragment shader for the boid-swarm vortex's particles: renders each point sprite as a soft radial glow (Gaussian
 *  falloff, discarded outside a circular mask) for additive blending into thousands of overlapping points.
 *
 *  All audio reactivity for this scene lives upstream in
 *  CosmicBoidsVortex.vert, which sets the incoming vCol per particle:
 *  audioKick lifts the sparks' light a little, audioAdvance the vortex spin
 *  and Z-drift, audioSwell the vortex radius and the sparks' size, audioChromaHue the colour
 *  spectrum, and audioLevel the particle alpha. This fragment stage simply
 *  shapes that colour into a glowing dot.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).
// CosmicBoidsVortex.frag — Soft glowing 3D energy particle (additive blending).
in vec4 vCol; ///< Colour (from the vertex stage).

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  d = gl_PointCoord - 0.5;
    float r2 = dot( d, d );
    if ( r2 > 0.25 )
        discard;
    float alpha = exp( -r2 * 12.0 );
    fragColor = vec4( vCol.rgb * alpha, vCol.a * alpha );
}
