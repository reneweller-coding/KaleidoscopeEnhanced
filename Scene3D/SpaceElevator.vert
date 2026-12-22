#version 330 core
/*****************************************************************************\
 *                              SpaceElevator.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SPACE ELEVATOR: A towering structure extending from a planet's surface into orbit.
 *
 *  Elevators travel along the massive tether, with structural rings and orbital tethers surrounding it.
 *
 *  REBUILT V3. The placement/camera mathematics below is copied VERBATIM from
 *  TachyonCommRelay.vert -- the geom=cubes travel-axis scene whose rendering is
 *  proven (verified frames in the catalogue) -- with only the ROLES remapped:
 *  the central spire becomes the tether, the rings stay support rings, and a
 *  slice of the ring population becomes elevator cars hugging the tether with
 *  their own, faster climb so they visibly overtake the camera. Two previous
 *  from-scratch layouts for this scene each rendered (near-)nothing; copying
 *  the one formula that demonstrably works ends that guessing game.
 *  vCol.w carries the ROLE (0.2 tether / 0.6 ring / 0.9 car) for the frag.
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

/// GEOM_CUBES draws 36 non-indexed vertices per cube, so instance index and
/// corner are both fully recoverable from gl_VertexID alone. This scene's
/// vertex ATTRIBUTES arrive broken (attrA corners included): five successive
/// layouts -- whether built on attrB seeds or on in-shader hashes of attrA.w
/// -- all collapsed the 4900 instances into one or two giant clumps, the same
/// below-source-level fingerprint the RenderDoc follow-up task tracks for
/// EndOfTheUniverse. Rebuilding the identity from gl_VertexID sidesteps the
/// attribute path entirely.
const vec3 Cube[36] = vec3[36](
    vec3( -0.5, -0.5, -0.5 ), vec3( 0.5, -0.5, -0.5 ), vec3( 0.5, 0.5, -0.5 ),
    vec3( -0.5, -0.5, -0.5 ), vec3( 0.5, 0.5, -0.5 ), vec3( -0.5, 0.5, -0.5 ),
    vec3( -0.5, -0.5, 0.5 ), vec3( 0.5, 0.5, 0.5 ), vec3( 0.5, -0.5, 0.5 ),
    vec3( -0.5, -0.5, 0.5 ), vec3( -0.5, 0.5, 0.5 ), vec3( 0.5, 0.5, 0.5 ),
    vec3( -0.5, -0.5, -0.5 ), vec3( -0.5, 0.5, -0.5 ), vec3( -0.5, 0.5, 0.5 ),
    vec3( -0.5, -0.5, -0.5 ), vec3( -0.5, 0.5, 0.5 ), vec3( -0.5, -0.5, 0.5 ),
    vec3( 0.5, -0.5, -0.5 ), vec3( 0.5, 0.5, 0.5 ), vec3( 0.5, 0.5, -0.5 ),
    vec3( 0.5, -0.5, -0.5 ), vec3( 0.5, -0.5, 0.5 ), vec3( 0.5, 0.5, 0.5 ),
    vec3( -0.5, -0.5, -0.5 ), vec3( -0.5, -0.5, 0.5 ), vec3( 0.5, -0.5, 0.5 ),
    vec3( -0.5, -0.5, -0.5 ), vec3( 0.5, -0.5, 0.5 ), vec3( 0.5, -0.5, -0.5 ),
    vec3( -0.5, 0.5, -0.5 ), vec3( 0.5, 0.5, 0.5 ), vec3( -0.5, 0.5, 0.5 ),
    vec3( -0.5, 0.5, -0.5 ), vec3( 0.5, 0.5, -0.5 ), vec3( 0.5, 0.5, 0.5 ) );

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float idx = float( gl_VertexID / 36 );
    vec3  corner_id = Cube[gl_VertexID - ( gl_VertexID / 36 ) * 36];

    float budget_k = ( mod( idx, 2.0 ) > 0.5 ) ? smoothstep( 0.5, 1.0, cubeBudget ) : 1.0;
    if ( budget_k <= 0.0 )
    {
        gl_Position = vec4( 0.0, 0.0, -3.0, 1.0 );
        vCol = vec4( 0.0 );
        vCorner = corner_id;
        return;
    }

    float r1 = fract( sin( idx * 12.9898 ) * 43758.5453 );
    float r2 = fract( sin( idx * 78.2330 ) * 43758.5453 );
    float r3 = fract( sin( idx * 37.7190 ) * 43758.5453 );
    float r4 = fract( sin( idx * 93.9890 ) * 43758.5453 );

    vec3  scale;
    vec3  centre;
    mat3  rot_mat;
    float role_w;

    float spin = time * 0.2 + audioAdvance * 0.5;

    // RADIUS BUDGET: commit 7a8212f's RenderDoc-driven finding for THIS scene
    // was that instances at radius 15-50 from the travel axis render nothing,
    // while radius 2-10 is reliable. Whatever the underlying cause (never
    // found at source level), the whole layout therefore lives inside that
    // proven 2-10 band: a tight elevator-shaft ride up the tether.
    if ( r4 >= 0.8 )
    {
        // TETHER: the central column, long along Z.
        scale = vec3( 0.9, 0.9, 10.0 ) * ( 1.0 + r1 * 0.4 );
        float z = ( r2 - 0.5 ) * 200.0;
        centre = vec3( 0.0, 0.0, z );

        rot_mat = mat3(
            cos( spin ), -sin( spin ), 0.0,
            sin( spin ), cos( spin ), 0.0,
            0.0, 0.0, 1.0 );
        role_w = 0.2;
    }
    else if ( r4 >= 0.55 )
    {
        // ELEVATOR CARS: pods hugging the tether at their own, faster climb
        // (time*14 vs the camera's time*8), so they overtake the view --
        // the motion cue that sells the ascent.
        float phi = floor( r1 * 4.0 ) / 4.0 * 6.2831853 + 0.7854;
        float z = ( r2 - 0.5 ) * 200.0 + time * 14.0 + audioAdvance * 26.0;
        centre = vec3( 2.6 * cos( phi ), 2.6 * sin( phi ), z );
        scale = vec3( 0.9, 0.9, 2.6 ) * ( 0.9 + 0.4 * r3 );

        rot_mat = mat3(
            cos( spin ), -sin( spin ), 0.0,
            sin( spin ), cos( spin ), 0.0,
            0.0, 0.0, 1.0 );
        role_w = 0.9;
    }
    else
    {
        // SUPPORT RINGS: tight collars around the shaft, inside the proven
        // radius band (5..9.2), sweeping past as the camera climbs.
        float ring_id = floor( r3 * 4.0 ); // 4 distinct rings
        float radius = 5.0 + ring_id * 1.4;
        float z = ( r3 - 0.5 ) * 80.0;

        float theta = r1 * 6.2831853 + spin * ( ring_id * 0.5 + 1.0 ) * ( mod( ring_id, 2.0 ) > 0.5 ? 1.0 : -1.0 );

        centre = vec3( radius * cos( theta ), radius * sin( theta ), z );
        scale = vec3( 1.6, 0.5, 1.6 ) * ( 1.0 + r2 );

        vec3 forward = vec3( 0.0, 0.0, 1.0 );
        vec3 up = normalize( vec3( -cos( theta ), -sin( theta ), 0.0 ) ); // face center
        vec3 right = cross( up, forward );

        rot_mat = mat3( right, up, forward );
        role_w = 0.6;
    }

    vec3 local_pos = corner_id * scale * budget_k;

    // Camera climbs slowly along the tether axis.
    float cam_z = time * 8.0 + audioAdvance * 15.0;
    // The loop and the cull are taken by the part's centre, and the part shrinks to nothing within six units of the
    // eye and before the far cut: wrapped and culled corner by corner, a part crossing the eye's plane had corners
    // 200 units apart, and the corners culled to a point in the middle of the frame drew slivers toward it for a
    // frame (found in the source on 03.12.2026, after DysonSphereCore's torn panels on the recheck of the catalogue
    // bench).
    // (by its near end and its far end, half its length from the centre: the spire on the eye's axis is up to 20
    // long, and by its centre it reached the eye unshrunk -- the eye inside it, its faces filling the frame, 23
    // flicker frames on the recheck)
    // Only a part whose cross-section holds the eye's path shrinks at the eye (the spire); the others pass beside it.
    // The loop runs from 12 behind the eye, so a part is wholly behind it when it goes round, and only a part wholly
    // behind it is culled: by the centre at 1 ahead, a panel beside the eye whose front half was still in the frame
    // vanished at once (the fourth recheck, 03.12.2026).  What crosses the near plane the GPU clips.
    float cz = mod( centre.z - cam_z + 12.0, 200.0 ) - 12.0, hz = 0.5 * scale.z;
    float hw = 0.75 * max( scale.x, scale.y ), side = length( centre.xy + vec2( 1.8, -0.7 ) );
    float in_path = 1.0 - smoothstep( hw + 0.3, hw + 1.5, side );
    local_pos *= mix( 1.0, smoothstep( 1.5, 6.0, cz - hz ), in_path ) * ( 1.0 - smoothstep( 150.0, 168.0, cz + hz ) );
    vec3 world = vec3( centre.xy, cz ) + rot_mat * local_pos;

    // Wrap around for an endless ascent. THE ROOT CAUSE of every black/clumped
    // rendering of this scene (and the old 2D AsteroidMiningBase's magenta-test black):
    // the projection below hands projM `-vp.z`, so only world.z > 0 is IN
    // FRONT of the camera -- but the wrap/cull formula inherited from
    // TachyonCommRelay kept world.z in [-180, 2], i.e. everything except a
    // 2-unit-thin slice sat BEHIND the camera. Tachyon itself only ever shows
    // the lucky near-plane crossers of that slice. Wrap ahead instead:
    // (the wrap above: (0, 200] ahead of the lens)

    // Step the camera OFF the axis so it rides beside the column instead of
    // inside it.
    world.x += 1.8;
    world.y -= 0.7;

    // Cull things at the lens or too far
    if ( cz + hz < 0.0 || cz - hz > 170.0 )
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

    // Face normal from which pair of table triangles this vertex belongs to
    int  face = ( gl_VertexID - ( gl_VertexID / 36 ) * 36 ) / 6;
    vec3 n_local = face == 0   ? vec3( 0.0, 0.0, -1.0 )
                   : face == 1 ? vec3( 0.0, 0.0, 1.0 )
                   : face == 2 ? vec3( -1.0, 0.0, 0.0 )
                   : face == 3 ? vec3( 1.0, 0.0, 0.0 )
                   : face == 4 ? vec3( 0.0, -1.0, 0.0 )
                               : vec3( 0.0, 1.0, 0.0 );
    vec3 n_world = rot_mat * n_local;

    vCol = vec4( r1, r2, r3, role_w ); // role_w tells the frag what part it is
    vCorner = corner_id;
    vPos = world;
    vNormal = n_world;
}
