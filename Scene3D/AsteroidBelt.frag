#version 330 core
/*****************************************************************************\
 *                              AsteroidBelt.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Shades a single asteroid chunk with a matte rock face plus a faint cool rim light along its cube-corner edges,
 *  keeping silhouettes readable against black space.
 *
 *  This fragment stage carries no audio uniforms of its own: vCol (the base
 *  rock colour, already audio/position-modulated per vertex) and vCorner (a
 *  local box coordinate used purely to detect edges via smoothstep) are the
 *  only inputs, so any audio reactivity for this scene lives in the companion
 *  vertex shader.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).
// AsteroidBelt.frag — matte rock faces; a faint cool rim keeps silhouettes
// readable against black space.
in vec4 vCol;    ///< Colour (from the vertex stage).
in vec3 vCorner; ///< Corner (from the vertex stage).

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec3  a = abs( vCorner ) * 2.0;
    float e1 = smoothstep( 0.86, 0.99, a.x );
    float e2 = smoothstep( 0.86, 0.99, a.y );
    float e3 = smoothstep( 0.86, 0.99, a.z );
    float edge = clamp( e1 * e2 + e2 * e3 + e1 * e3, 0.0, 1.0 );
    // (the edge light fades with the rock: added at full strength, the edges of a rock stood in the frame at once
    // when it came within 130 units -- found in the source on 03.12.2026)
    vec3 col = vCol.rgb + vec3( 0.10, 0.12, 0.16 ) * edge * vCol.a;
    fragColor = vec4( col, 1.0 );
}
