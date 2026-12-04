#version 330 core
/*****************************************************************************\
 *                              DragonFlight.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Point-sprite shader shared by every particle of the flying dragon (body scales, wing membranes, fire breath and
 *  sky embers): a soft additive glow dot with Gaussian falloff.
 *
 *  All of this scene's audio reactivity -- the bar-locked wingbeat
 *  (audioBarPhase), the fire breath's intensity on audioDropSlow/audioKick, body
 *  shimmer from audioBass/audioSwell, and hue drift from audioChromaHue -- is
 *  computed per-particle upstream in DragonFlight.vert and arrives here
 *  already baked into vCol; this stage only shapes it into a glowing point.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).
// DragonFlight.frag — soft glowing point (additive blending).
in vec4 vCol; ///< Colour (from the vertex stage).

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  d = gl_PointCoord - 0.5;
    float a = exp( -dot( d, d ) * 10.0 );
    fragColor = vec4( vCol.rgb * a, 1.0 );
}
