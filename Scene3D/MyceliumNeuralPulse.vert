#version 330 core
/*****************************************************************************\
 *                              MyceliumNeuralPulse.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage companion to MyceliumNeuralPulse.frag -- see that file's header for this scene's description.
 *
 *  Audio Reactivity:
 *    audioAdvance   -> camera orbit around the thicket (pre-integrated phase)
 *    audioKick      -> action-potential firing (in the .comp generator)
 *    audioLowMid    -> harmonic breath: the whole mycelium mat inflates on
 *                      150-500 Hz pad/body warmth and contracts when the
 *                      harmony thins out
 *    audioRoughness -> dissonance tangle: rough/clustered harmony bends every
 *                      strand off its clean radial path through a smooth
 *                      spatial field, so the network visibly snarls
 *
 *  NOTE: the compute generator (MyceliumNeuralPulse.comp) is a SEPARATE
 *  program and only receives the small hand-picked uniform set in
 *  Scene3DShader::runGenerator(), so anything outside that set has to be
 *  applied here on the baked geometry instead.
 *
 *  @author René Weller
 */
// attrA.xyz = world pos (baked by the compute generator), attrA.w = pulse
// attrB.w   = branchLevel (Scene3DShader.cpp GEOM_INDIRECT, 8-float layout)
in vec4 attrA; ///< Vertex attribute A (meaning per geometry kind, see the stage's header; e.g. position or u/v and an
               ///< index).
in vec4 attrB; ///< Vertex attribute B (meaning per geometry kind; e.g. normal or per-element seeds).

uniform mat4  projM;          ///< Projection matrix.
uniform float eyeOff;         ///< Stereo eye offset (0 in mono).
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float time;           ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioLowMid;    ///< Low-mid band level (150-500 Hz), 0..1.
uniform float audioRoughness; ///< Roughness (dissonance) of the sound, 0..1.
uniform float audioMidSlow;   ///< The middle band over about a second, 0..1: geometry may follow it (rule V7d).

out vec3  vPos;   ///< Position (from the vertex stage).
out float vPulse; ///< Pulse (from the vertex stage).
out float vLevel; ///< Level (from the vertex stage).

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    // (03.12.2026, rule V7d: what reaches a position follows the slow signals -- the low, middle and high band over
    // a second, the swell, the eased drop --, not the drums' or the bands' own envelopes: on those the shape stood
    // elsewhere within a frame or two of every hit.  Found by following the variables to gl_Position.)
    vec3 world_p = attrA.xyz;

    // HARMONIC BREATH: pad/body warmth (150-500 Hz) inflates the mat; a thin
    // harmony lets it settle back.  Pure shape scale -- no time factor.
    world_p *= 1.0 + 0.26 * clamp( audioMidSlow, 0.0, 1.0 );

    // DISSONANCE TANGLE: a smooth (C1-continuous) spatial field, so every
    // vertex of one hyphae ribbon moves together -- a per-vertex hash here
    // would tear the two-triangle ribbons apart.  Consonant harmony leaves
    // the network clean, rough clusters snarl it.
    vec3 tangle = vec3( sin( world_p.y * 3.1 + world_p.z * 2.3 ),
                        sin( world_p.z * 2.7 + world_p.x * 3.5 ),
                        sin( world_p.x * 2.9 + world_p.y * 2.1 ) );
    world_p += tangle * ( 0.34 * clamp( audioRoughness, 0.0, 1.0 ) );

    vPos = world_p;
    vPulse = attrA.w;
    vLevel = attrB.w;

    // Stereoscopic 3D camera projection
    // ORBIT (user feedback): the camera circles the structure
    vec3  vp = world_p;
    float oyaw = time * 0.12 + audioAdvance * 0.07;
    float ocy = cos( oyaw ), osy = sin( oyaw );
    vp.xz = mat2( ocy, -osy, osy, ocy ) * vp.xz;
    float opit = -1.00 + 0.08 * sin( time * 0.11 ); // look down onto the mycelium mat instead of into the tangle
    float opc = cos( opit ), ops = sin( opit );
    vp.yz = mat2( opc, -ops, ops, opc ) * vp.yz;
    vp.z += 6.5;
    vp.x -= eyeOff;

    gl_Position = projM * vec4( vp.x, vp.y, -vp.z, 1.0 );
    gl_Position.x += eyeOff * 0.045 * gl_Position.w;
}
