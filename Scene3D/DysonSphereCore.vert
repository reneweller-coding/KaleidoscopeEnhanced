#version 330 core
/*****************************************************************************\
 *                              DysonSphereCore.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage companion to DysonSphereCore.frag -- see that file's header for this scene's description.
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Vertex attribute A (meaning per geometry kind, see the stage's header; e.g. position or u/v and an
               ///< index).
in vec4 attrB; ///< Vertex attribute B (meaning per geometry kind; e.g. normal or per-element seeds).

uniform mat4  projM;      ///< Projection matrix.
uniform float eyeOff;     ///< Stereo eye offset (0 in mono).
uniform float time;       ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float cubeBudget; ///< FPS detail budget gliding 1..0.5: every 2nd cube shrinks with it, gone at 0.5

uniform float audioAdvance; ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                            ///< backwards).
uniform float audioKick;    ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell;   ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioLevel;   ///< Overall loudness, 0..1.

out vec4 vCol;    ///< Colour (from the vertex stage).
out vec3 vCorner; ///< Corner (from the vertex stage).
out vec3 vPos;    ///< Position (from the vertex stage).
out vec3 vNormal; ///< Surface normal (from the vertex stage).

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float budget_k = ( mod( attrA.w, 2.0 ) > 0.5 ) ? smoothstep( 0.5, 1.0, cubeBudget ) : 1.0;
    if ( budget_k <= 0.0 )
    {
        gl_Position = vec4( 0.0, 0.0, -3.0, 1.0 );
        vCol = vec4( 0.0 );
        vCorner = attrA.xyz;
        return;
    }

    float r1 = attrB.x, r2 = attrB.y, r3 = attrB.z, r4 = attrB.w;

    // We build a massive shell structure out of the cubes
    // 4900 cubes arranged as giant panels on a sphere

    // Distribute evenly on a sphere segment
    float theta = r1 * 6.2831853;       // around Y
    float phi = ( r2 - 0.5 ) * 3.14159; // elevation

    // Radius of the Dyson sphere
    float radius = 150.0;

    // Slow rotation of the sphere
    float rot_t = time * 0.05 + audioAdvance * 0.1;
    theta += rot_t;

    vec3 dir = vec3( cos( phi ) * cos( theta ), sin( phi ), cos( phi ) * sin( theta ) );
    vec3 centre = dir * radius;

    // Scale cubes into huge flat panels or spires
    float is_spire = step( 0.9, r4 );
    vec3  scale = is_spire > 0.5 ? vec3( 2.0, 2.0, 15.0 ) : vec3( 12.0, 12.0, 0.5 );

    // Add some random variation
    scale *= 1.0 + r3 * 0.5;

    // Orient the panel so its flat side faces the center
    // We need a rotation matrix that rotates (0,0,1) to dir
    vec3 up = vec3( 0.0, 1.0, 0.0 );
    if ( abs( dir.y ) > 0.99 )
        up = vec3( 1.0, 0.0, 0.0 );
    vec3 right = normalize( cross( up, dir ) );
    vec3 real_up = cross( dir, right );

    mat3 rot_mat = mat3( right, real_up, dir );

    vec3 local_pos = attrA.xyz * scale * budget_k;

    // Camera is inside the sphere, offset by drift; the space loops so it never runs out of panels.  The loop is
    // taken by the panel's centre and the whole panel moves with it: wrapped corner by corner, a panel across the
    // loop's plane had corners 150 units ahead and 150 behind the eye, and its triangles crossed the whole view for a
    // frame -- 14 flicker frames in 21 s on the recheck of the catalogue bench (03.12.2026).
    float cam_z = time * 2.0 + audioAdvance * 5.0;
    vec3  c = centre - vec3( 0.0, 0.0, cam_z );
    vec3  cw = mod( c + radius, radius * 2.0 ) - radius;
    // ... and it shrinks to nothing before it reaches that plane, so it leaves the far end without a jump
    local_pos *= 1.0 - smoothstep( 0.8 * radius, 0.97 * radius, abs( cw.z ) );
    // ... and near the eye too, between 6 and 2.5 units (since 04.12.2026: a panel that came closer than 2 was culled
    // in one frame, and the eye flies through the shell at two units a second and more -- near panels popped out of the
    // view; the shimmer measure 1.07 on the catalogue bench)
    local_pos *= smoothstep( 2.5, 6.0, length( cw ) );
    vec3 world = cw + rot_mat * local_pos;

    // Distance check for culling.
    //
    // The far bound was 140 while the shell this scene is made of has radius
    // 150 -- the cull was TIGHTER THAN THE STRUCTURE it exists to show.  Only
    // z is actually displaced (world.x/y are already inside [-150,150], so
    // their mod() is a no-op), so whenever cam_z's wrap phase left the shell
    // near its natural radius, EVERY panel failed the test and the frame went
    // uniformly empty: measured 0.0 % survivors at phase 0, and 44 % of all
    // rendered frames came back with zero spatial variance.
    // 260 sits just past the largest distance the wrap can produce (212).
    float z_dist = length( world );
    if ( z_dist < 2.0 || z_dist > 260.0 )
    {
        gl_Position = vec4( 0.0, 0.0, -3.0, 1.0 );
        vCol = vec4( 0.0 );
        vCorner = attrA.xyz;
        return;
    }

    vec3 vp = world;
    vp.x -= eyeOff;
    gl_Position = projM * vec4( vp.x, vp.y, -vp.z, 1.0 );
    gl_Position.x += eyeOff * 0.06 * gl_Position.w;

    // Normal based on cube face
    vec3 n_local = vec3( 0.0 );
    if ( abs( attrA.x ) > 0.49 )
        n_local = vec3( sign( attrA.x ), 0.0, 0.0 );
    else if ( abs( attrA.y ) > 0.49 )
        n_local = vec3( 0.0, sign( attrA.y ), 0.0 );
    else
        n_local = vec3( 0.0, 0.0, sign( attrA.z ) );
    vec3 n_world = rot_mat * n_local;

    vCol = vec4( r1, r2, r3, r4 );
    vCorner = attrA.xyz;
    vPos = world;
    vNormal = n_world;
}
