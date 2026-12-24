#version 330 core
/*****************************************************************************\
 *                              SpectroDevice.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage companion to SpectroDevice.frag -- see that file's header.
 *
 *  A small prop on a showroom turntable, so unlike the station families a steady single-axis spin is exactly right
 *  here (this is a hi-fi unit on display, not a kilometers-long structure that would have too much inertia to
 *  move).
 *
 *  gl_VertexID picks the vertex's own branch: below meshVertexCount it is
 *  the loaded model, at or above it the enclosing sky shell
 *  Scene3DShader::buildGeometry() appends -- SpectroDevice.frag paints a
 *  synthwave grid horizon onto that shell.
 *
 *  @author René Weller
 */

in vec4 attrA; ///< mesh: xyz = object-space position, w = U.  shell: xyz = world-space position on the shell.
in vec4 attrB; ///< mesh: xyz = object-space normal,   w = V.  shell: xyz = outward direction (reused as "sky
               ///< direction").

uniform mat4  projM;           ///< Projection matrix.
uniform float eyeOff;          ///< Stereo eye offset (0 in mono).
uniform float time;            ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform int   meshVertexCount; ///< Vertices of the scene's mesh.

uniform float audioAdvance; ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                            ///< backwards).
uniform float audioKick;    ///< Kick-drum envelope, 0..1 (fast attack, short decay).

uniform float sizeP; ///< Size knob, 0..1.
uniform float spinP; ///< Spin knob, 0..1.

out vec2 vUV;         ///< Texture coordinate 0..1 over the screen (from the vertex stage).
out vec3 vNormal;     ///< Surface normal (from the vertex stage).
out vec3 vPos;        ///< Position (from the vertex stage).
out vec3 vLocalPos;   ///< object space, pre-scale -- the spectrum bars live in THIS space so they stay painted on the
                      ///< device instead of sliding across it as it turns
out vec3  vObjNormal; ///< object space normal, for picking out the flat front panel
out float vBg;        ///< Background flag (from the vertex stage).

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec3 world, n;
    bool is_bg = gl_VertexID >= meshVertexCount;
    if ( !is_bg )
    {
        float sz = ( sizeP > 0.01 ? sizeP : 1.0 );
        vec3  local = attrA.xyz * ( 30.0 * sz );

        // Showroom turntable: one clean axis, constant rate. The music
        // nudges the rate a little, but never enough to read as a jump.
        float sp = ( spinP > 0.01 ? spinP : 1.0 );
        // Rotation on TIME alone. audioAdvance integrates a beat-driven rate,
        // so anything it turns visibly speeds up on every kick -- measured as
        // residual beat-periodic motion (autocorr 0.46 @ 1s) after every other
        // coupling was removed. The summed coefficient keeps the average pace.
        float rot_y = time * 0.32 * sp;
        // A hair from above, so it isn't seen edge-on (until 24.12.2026 the sign showed it from below).
        const float tilt_x = -0.16;
        float       cy = cos( rot_y ), sy = sin( rot_y );
        float       cx = cos( tilt_x ), sx = sin( tilt_x );
        mat3        rot_y_mat = mat3( cy, 0.0, -sy, 0.0, 1.0, 0.0, sy, 0.0, cy );
        mat3        rot_x_mat = mat3( 1.0, 0.0, 0.0, 0.0, cx, sx, 0.0, -sx, cx );
        mat3        rot_mat = rot_x_mat * rot_y_mat;

        world = rot_mat * local;
        world.z += 78.0;
        n = normalize( rot_mat * attrB.xyz );
        vUV = vec2( attrA.w, attrB.w );
        vLocalPos = attrA.xyz;
        vObjNormal = attrB.xyz;
    }
    else
    {
        world = attrA.xyz;
        n = attrB.xyz;
        vUV = vec2( 0.0 );
        vLocalPos = vec3( 0.0 );
        vObjNormal = vec3( 0.0 );
    }

    vec3 vp = world;
    vp.x -= eyeOff;
    gl_Position = projM * vec4( vp.x, vp.y, -vp.z, 1.0 );
    gl_Position.x += eyeOff * 0.045 * gl_Position.w;
    // The shell is a CUBE of half-side kSkyShellRadius, so its corners sit
    // sqrt(3) times further out than its faces -- past kSceneFar, which
    // clipped visible wedges out of the sky. Pinning shell depth just inside
    // the far plane is the standard skybox fix: no far-plane clipping however
    // big the shell is, and it can never occlude the object in front of it.
    if ( is_bg )
        gl_Position.z = gl_Position.w * 0.999999;

    vNormal = n;
    vPos = world;
    vBg = is_bg ? 1.0 : 0.0;
}
