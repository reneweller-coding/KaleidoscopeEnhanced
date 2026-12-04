#version 330 core
/*****************************************************************************\
 *                              LargeHadronCollision.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage companion to LargeHadronCollision.frag -- see that file's header for this scene's description.
 *
 *  @author René Weller
 */
layout( location = 0 ) in vec3 inPos;    ///< Pos (vertex attribute).
layout( location = 1 ) in vec3 inNormal; ///< Normal (vertex attribute).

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
uniform float audioHighSlow; ///< The high band over about a second, 0..1: geometry may follow it (rule V7d).
uniform float audioBassSlow; ///< The low band over about a second, 0..1: geometry may follow it (rule V7d).
uniform vec2  resolution;    ///< Size of the render target in pixels (point sprites scale with it).

out vec3  vPos;     ///< Position (from the vertex stage).
out float vEnergy;  ///< Energy (from the vertex stage).
out float vSpecies; ///< Species (from the vertex stage).

/**  Pseudo-random number 0..1 from a float.
 *
 * @param p  The input value. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash11( float p )
{
    p = fract( p * 0.1031 );
    p *= p + 67.89;
    p *= p + p;
    return fract( p );
}

float PointScale = 1.0; ///< The render height over 1080 (set first thing in main()).

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    // Sized for 1080p and scaled to the render size (17.10.2026): in pixels alone, the sprites covered 2.25 times
    // the picture at 720p -- where the adaptive resolution goes when the GPU is busy -- and ran into a flat sheet.
    PointScale = resolution.y > 0.0 ? resolution.y / 1080.0 : 1.0;
    // Each track is six dots along the way it went in the last frame of 1/30 s, the newest first: a track that
    // moves is a streak whose end joins the next frame's start (since 04.12.2026, one dot a track until then -- on
    // the catalogue bench the dots were a pixel and a half wide and flew 50 to 80 pixels a frame along their
    // helices, each frame a new scatter of sparks: shimmer 1.01-1.02).  10 000 tracks of six dots, the light of the
    // 60 000 single dots before.
    const float TRAIL = 6.0;
    float       id = floor( float( gl_VertexID ) / TRAIL );
    float       tm = time - ( float( gl_VertexID ) - id * TRAIL ) / ( TRAIL - 1.0 ) / 30.0;
    float       seed = hash11( id );
    float       seed2 = hash11( id + 1000.0 );
    float       seed3 = hash11( id + 2000.0 );

    // Continuous collision stream: the phase spread over the FULL cycle
    // matters — with a shared phase (the old seed * 0.1) every particle flew
    // out as one shell and the vertex sat in a black hole for most of each
    // cycle.  Fully spread, tracks of every age coexist: a bright vertex,
    // helical arcs mid-flight, fading ends.  Kick gain on the speed is
    // moderate for the same reason (x1.5 blew everything off-screen).
    // (a cycle of four seconds and the music's push at 0.1 since 04.12.2026, 0.8 and 0.3 until then)
    float t_collision = fract( tm * 0.25 + audioAdvance * 0.1 + seed );
    float burst_speed = ( 2.0 + 3.0 * seed2 ) * ( 1.0 + audioSwell * 0.5 );

    // Initial ejection direction (isotropic spherical spray)
    float theta = acos( seed2 * 2.0 - 1.0 );
    float phi = seed3 * 6.2831853;
    vec3  dir = vec3( sin( theta ) * cos( phi ), sin( theta ) * sin( phi ), cos( theta ) );

    // Magnetic solenoid field curvature: helical Lorentz force trajectory
    float charge = ( seed > 0.5 ) ? 1.0 : -1.0;
    // (0.6 + 0.8 bass since 04.12.2026, 1.5 + 2.0 until then: up to 15 radians a second round the helix)
    float b_field = ( 0.6 + audioBassSlow * 0.8 ) * charge;

    float r = t_collision * burst_speed;
    float helix_angle = phi + r * b_field;

    vec3 pos = vec3( r * cos( helix_angle ), r * sin( helix_angle ), dir.z * r * 2.0 );

    vPos = pos;
    // (03.12.2026: the drums' light at 40 %, as in the scenes that write the factor first -- the recheck of the
    // catalogue bench)
    // (the track comes in over the first twentieth of its cycle since the evening of 04.12.2026: where fract() wrapped
    // it stood at the vertex at full light from nothing, thousands of them at their own moments -- the centre sparkled
    // anew every frame, the shimmer measure 1.02 on the catalogue bench)
    float birth = smoothstep( 0.0, 0.05, t_collision );
    vEnergy = ( 1.0 - t_collision ) * birth * ( 1.0 + audioKick * 0.4 ); // (0.8 until 04.12.2026: 80 %, V7d)
    vSpecies = seed;

    // Stereoscopic 3D camera projection
    vec3 vp = pos;
    vp.z += 5.2;
    vp.x -= eyeOff;

    gl_Position = projM * vec4( vp.x, vp.y, -vp.z, 1.0 );
    gl_Position.x += eyeOff * 0.045 * gl_Position.w;
    // (03.12.2026: the frame follows the slow swell, V7d)

    // Small sprites on purpose: every track converges at the vertex, so the
    // centre integrates ~1/r overdraw — area, not gain, decides whether the
    // species colours survive (the old 32 px cap summed to pure white).
    // sprite sweep 2026-08-22: measured luma 0.031, area x4.6
    // the tracks' size on the slow bass; their light (vEnergy) keeps the kick (03.12.2026, rule V7d: the shape on the
    // slow signal, the light on the fast one)
    float size_energy = ( 1.0 - t_collision ) * birth * ( 1.0 + audioBassSlow * 0.8 );
    gl_PointSize = ( clamp( ( 3.2 + 2.5 * size_energy + audioHighSlow * 1.5 ) * ( 5.5 / vp.z ), 1.0, 20.0 ) )
                   * PointScale;
}
