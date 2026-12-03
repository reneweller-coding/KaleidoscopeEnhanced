#version 330 core
/*****************************************************************************\
 *                              StellarNurseryCollapse.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  attrA.xyz = 0.0, attrA.w = point ID (0..59999), attrB = seeds (GEOM_POINTS).
 *
 *  @author René Weller
 */
in vec4 attrA; ///< Vertex attribute A (meaning per geometry kind, see the stage's header; e.g. position or u/v and an
               ///< index).
in vec4 attrB; ///< Vertex attribute B (meaning per geometry kind; e.g. normal or per-element seeds).

uniform mat4  projM;        ///< Projection matrix.
uniform float eyeOff;       ///< Stereo eye offset (0 in mono).
uniform float time;         ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float audioPhase;   ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioAdvance; ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                            ///< backwards).
uniform float audioKick;    ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioBass;    ///< Bass band level, 0..1.
uniform float audioMid;     ///< Mid band level, 0..1.
uniform float audioHigh;    ///< High band level, 0..1.
uniform float audioSwell;   ///< Slow loudness envelope, 0..1 (seconds).
uniform vec2  resolution;   ///< Size of the render target in pixels (point sprites scale with it).

out vec3  vPos;    ///< Position (from the vertex stage).
out float vTemp;   ///< Temp (from the vertex stage).
out float vSeed;   ///< Per-instance random seed (from the vertex stage).
out float vRadius; ///< Radius (from the vertex stage).

float PointScale = 1.0; ///< The render height over 1080 (set first thing in main()).

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    // Sized for 1080p and scaled to the render size (17.10.2026): in pixels alone, the sprites covered 2.25 times
    // the picture at 720p -- where the adaptive resolution goes when the GPU is busy -- and ran into a flat sheet.
    PointScale = resolution.y > 0.0 ? resolution.y / 1080.0 : 1.0;
    float id = attrA.w;
    vec4  seed = attrB;

    // Distribute particles into disk + spherical halo + bipolar jets
    float is_jet = step( 0.92, seed.x );                     // 8% of particles in jets
    float is_halo = step( 0.70, seed.x ) * ( 1.0 - is_jet ); // 22% in halo
    float is_disk = 1.0 - is_jet - is_halo;                  // 70% in accretion disk

    // Radius from center
    float r = pow( seed.y, 1.8 ) * 4.5 + 0.15;

    // Keplerian orbital rotation
    float omega = sqrt( 2.0 / ( r * r * r + 0.2 ) ) * ( time * 0.4 + audioAdvance * 0.2 );
    float angle = seed.z * 6.28318 + omega;

    // Spiral density wave perturbation
    float spiral = sin( angle * 2.0 - r * 3.5 + audioPhase * 0.5 ) * 0.2;
    r += spiral * is_disk;

    // Gravitational collapse compression on bass
    r *= ( 1.0 - 0.15 * audioSwell );

    vec3 pos = vec3( 0.0 );

    if ( is_disk > 0.5 )
    {
        // Flat disk with slight vertical flaring
        float h = ( seed.w - 0.5 ) * ( 0.1 + r * 0.08 );
        pos = vec3( cos( angle ) * r, h, sin( angle ) * r );
    }
    else if ( is_halo > 0.5 )
    {
        // Spherical outer cloud
        float phi = seed.z * 6.28318;
        float theta = acos( clamp( seed.w * 2.0 - 1.0, -1.0, 1.0 ) );
        float r_halo = seed.y * 5.5 + 1.0;
        pos = vec3( sin( theta ) * cos( phi ), cos( theta ), sin( theta ) * sin( phi ) ) * r_halo;
    }
    else
    {
        // Bipolar relativistic plasma jets
        float jet_sign = ( seed.w > 0.5 ) ? 1.0 : -1.0;
        float jet_h = ( seed.y * 4.0 + 0.5 ) * jet_sign;
        float jet_r = ( 0.05 + 0.08 * abs( jet_h ) ) * ( 0.5 + 0.5 * seed.z );
        float jet_phi = angle * 2.0;
        // the jet's length with the swell (on the kick it shot out and back with every beat)
        pos = vec3( cos( jet_phi ) * jet_r, jet_h * ( 1.0 + 0.5 * clamp( audioSwell, 0.0, 1.0 ) ),
                    sin( jet_phi ) * jet_r );
    }

    // Temperature (core is ultra-hot white-blue, outer disk is reddish-orange)
    float temp = clamp( 1.0 - ( r / 5.0 ), 0.0, 1.0 );
    if ( is_jet > 0.5 )
        temp = 1.0 + audioKick * 0.8;

    vPos = pos;
    vTemp = temp;
    vSeed = seed.x;
    vRadius = r;

    // Stereoscopic 3D camera projection
    vec3  vp = pos;
    float tilt_angle = 0.45;
    float cos_t = cos( tilt_angle ), sin_t = sin( tilt_angle );
    vec3  rotated_vp = vec3( vp.x, vp.y * cos_t - vp.z * sin_t, vp.y * sin_t + vp.z * cos_t );

    rotated_vp.z += 6.5;
    rotated_vp.x -= eyeOff;

    gl_Position = projM * vec4( rotated_vp.x, rotated_vp.y, -rotated_vp.z, 1.0 );
    gl_Position.x += eyeOff * 0.045 * gl_Position.w;
    // (03.12.2026: the frame follows the slow swell, V7d)

    // Dynamic point size (larger near core and during beat hits)
    float p_size = ( 1.5 + temp * 4.0 + 3.0 * audioSwell * step( 0.8, temp ) ) * ( 1.0 + 0.5 * audioSwell );
    gl_PointSize = ( clamp( p_size * ( 6.5 / rotated_vp.z ), 1.0, 48.0 ) ) * PointScale;
}
