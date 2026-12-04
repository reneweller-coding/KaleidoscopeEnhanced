#version 330 core
/*****************************************************************************\
 *                              SynchrotronRadiationRing.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage companion to SynchrotronRadiationRing.frag -- see that file's header for this scene's description.
 *
 *  @author René Weller
 */
// attrA.x = t along ribbon (0..1), attrA.y = side (-1..+1), attrA.w = ribbon
// id, attrB = per-ribbon seeds (Scene3DShader.cpp GEOM_RIBBON).
in vec4 attrA; ///< Vertex attribute A (meaning per geometry kind, see the stage's header; e.g. position or u/v and an
               ///< index).
in vec4 attrB; ///< Vertex attribute B (meaning per geometry kind; e.g. normal or per-element seeds).

uniform mat4  projM;         ///< Projection matrix.
uniform float eyeOff;        ///< Stereo eye offset (0 in mono).
uniform float time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float audioPhase;    ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioAdvance;  ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                             ///< backwards).
uniform float audioKick;     ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioBass;     ///< Bass band level, 0..1.
uniform float audioMid;      ///< Mid band level, 0..1.
uniform float audioHigh;     ///< High band level, 0..1.
uniform float audioSwell;    ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioBassSlow; ///< The low band over about a second, 0..1: geometry may follow it (rule V7d).

out vec3  vPos;       ///< Position (from the vertex stage).
out vec2  vUV;        ///< Texture coordinate 0..1 over the screen (from the vertex stage).
out float vRadiation; ///< Radiation (from the vertex stage).
out float vBeamID;    ///< Beam ID (from the vertex stage).

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float ribbon_id = attrA.w;
    float t_along = attrA.x * 6.2831853; // Angle around storage ring

    // Storage ring radius
    float R0 = 3.2;

    // Periodic undulator wiggling magnets
    float wiggles = 24.0;
    // (03.12.2026: the frame follows the slow swell, V7d)
    float wiggle_amp = ( 0.15 + 0.1 * audioBassSlow ) * sin( t_along * wiggles );

    float ring_angle = t_along + time * 0.5 + audioAdvance * 0.3;
    float r = R0 + wiggle_amp;

    // Electron orbit coordinates
    vec3 orbit_center = vec3( r * cos( ring_angle ), sin( t_along * 3.0 + ribbon_id ) * 0.2, r * sin( ring_angle ) );

    // Relativistic synchrotron radiation beam emission
    float radiation = abs( cos( t_along * wiggles ) ) * ( 1.0 + audioKick * 0.7 );

    // Ribbon cross-section width
    vec3 tangent = normalize( vec3( -sin( ring_angle ), 0.0, cos( ring_angle ) ) );
    vec3 normal = vec3( 0.0, 1.0, 0.0 );

    // the ribbon's width on the slow bass; its light (vRadiation) keeps the kick (03.12.2026, rule V7d: the shape on
    // the slow signal, the light on the fast one)
    float width = ( 0.05 + 0.03 * abs( cos( t_along * wiggles ) ) * ( 1.0 + audioBassSlow * 0.7 ) )
                  * ( 1.0 + audioSwell * 0.5 );
    vec3  pos = orbit_center + normal * ( attrA.y * 0.5 ) * width;

    // Half the ribbons are TANGENTIAL RADIATION JETS: light thrown off
    // along the tangent wherever the beam is bent — that IS synchrotron
    // radiation, and it is what ties the picture to the name.
    if ( ribbon_id >= 10.0 )
    {
        float src_a = ( ribbon_id - 10.0 ) * 0.628318 + time * 0.5 + audioAdvance * 0.3;
        vec3  src = vec3( R0 * cos( src_a ), 0.0, R0 * sin( src_a ) );
        vec3  jt = normalize( vec3( -sin( src_a ), 0.0, cos( src_a ) ) );
        float lt = attrA.x;
        pos = src + jt * lt * 3.4;
        pos.y += ( attrA.y * 0.5 ) * ( 0.04 + lt * 0.45 ); // the fan opens up
        radiation = ( 1.0 - lt * 0.65 ) * ( 1.8 + audioKick * 0.8 );
    }

    vPos = pos;
    vUV = vec2( attrA.x, attrA.y * 0.5 + 0.5 );
    vRadiation = radiation;
    vBeamID = ribbon_id / 20.0;

    // Stereoscopic 3D camera projection
    vec3 vp = pos;
    // Orbit + pitch: the storage ring was seen edge-on as a thin band
    float yaw = time * 0.11 + audioAdvance * 0.05;
    float cy = cos( yaw ), sy = sin( yaw );
    vp.xz = mat2( cy, -sy, sy, cy ) * vp.xz;
    float pit = -0.55 + 0.10 * sin( time * 0.13 );
    float cp = cos( pit ), sp = sin( pit );
    vp.yz = mat2( cp, -sp, sp, cp ) * vp.yz;
    vp.y += 1.3;
    vp.z += 5.0;
    vp.x -= eyeOff;

    gl_Position = projM * vec4( vp.x, vp.y, -vp.z, 1.0 );
    gl_Position.x += eyeOff * 0.045 * gl_Position.w;
}
