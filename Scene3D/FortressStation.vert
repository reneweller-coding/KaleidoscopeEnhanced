#version 330 core
/*****************************************************************************\
 *                              FortressStation.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage companion to FortressStation.frag -- see that file's header.
 *
 *  Shared by every armored/military station (geom="mesh"): these are kilometers-long megastructures, not debris --
 *  they hold a FIXED orientation (a one-time angle, chosen only so the hull isn't seen flat-on) and float stably;
 *  all the camera-facing motion comes from the camera's own sweep (this scene's rig* formulas in
 *  Presets/Komplett.xml) plus a small audio-reactive rattle, not from the hull tumbling in place. gl_VertexID picks
 *  the vertex's own branch: below meshVertexCount it is the loaded model, at or above it the enclosing sky shell
 *  Scene3DShader:: buildGeometry() appends -- FortressStation.frag paints a nebula onto it.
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
uniform vec3  meshExtent;      ///< Half size of the model's box, without generator threads.
uniform vec3  meshCenter;      ///< Centre of the model's box.

uniform float audioAdvance; ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                            ///< backwards).
uniform float audioKick;    ///< Kick-drum envelope, 0..1 (fast attack, short decay).

uniform float sizeP;     ///< Size knob, 0..1.
uniform float spinP;     ///< Spin knob, 0..1.
uniform float spinAxisP; ///< Spin axis knob, 0..1.

out vec2  vUV;     ///< Texture coordinate 0..1 over the screen (from the vertex stage).
out vec3  vNormal; ///< Surface normal (from the vertex stage).
out vec3  vPos;    ///< Position (from the vertex stage).
out float vBg;     ///< Background flag (from the vertex stage).

/**  Rotation about one of the model's own object-space axes.
 *
 * @param axis  The axis: 0 = x, 1 = y, 2 = z. (in)
 * @param ang   The angle in radians. (in)
 *
 * @return
 *   The rotation matrix.
 *
 * spinAxisP: 0 = X, 1 = Y, 2 = Z -- set per instance to the axis the hull is actually rotationally symmetric about
 * (measured per model, not guessed). A station only spins if it HAS such an axis: turning an irregular hull reads as
 * tumbling, which a structure this size would never do, whereas a symmetric one that does NOT turn reads as broken spin
 * gravity.
 **/
mat3 axisSpin( float axis, float ang )
{
    float c = cos( ang ), s = sin( ang );
    if ( axis < 0.5 )
        return mat3( 1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c );
    if ( axis < 1.5 )
        return mat3( c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c );
    return mat3( c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec3 world, n;
    bool is_bg = gl_VertexID >= meshVertexCount;
    if ( !is_bg )
    {
        float sz = ( sizeP > 0.01 ? sizeP : 1.0 );
        // 44 units on the hull's longest side, measured without the generator's threads (meshExtent), centred
        // (17.10.2026): at 32 on the raw box a station filled about a sixth of the frame's height, less where
        // threads had stretched the box.
        float fit = 0.5 / max( max( meshExtent.x, meshExtent.y ), meshExtent.z );
        vec3  local = ( attrA.xyz - meshCenter ) * ( 44.0 * sz * fit );

        // A fixed VIEWING angle (chosen once, so the hull never tumbles),
        // composed with a spin about the model's own symmetry axis. Only
        // hulls that HAVE such an axis get a non-zero spinP -- see
        // axisSpin() above. Kick adds a barely-there positional jolt, as if
        // a distant impact just rattled the structure.
        const float rot_y = 0.5, rot_x = -0.30; // from above: a wheel seen edge-on is a bar
        float       cy = cos( rot_y ), sy = sin( rot_y );
        float       cx = cos( rot_x ), sx = sin( rot_x );
        mat3        rot_y_mat = mat3( cy, 0.0, -sy, 0.0, 1.0, 0.0, sy, 0.0, cy );
        mat3        rot_x_mat = mat3( 1.0, 0.0, 0.0, 0.0, cx, sx, 0.0, -sx, cx );
        mat3 rot_mat = rot_y_mat * rot_x_mat * axisSpin( spinAxisP, time * 0.08 * max( spinP, 0.0 ) ); // time alone:
                                                                                                       // advance jerks
                                                                                                       // on kicks

        world = rot_mat * local;
        world.z += 105.0;
        // (kick hull shake removed, V7d)   // rattle, not a bob
        n = rot_mat * attrB.xyz; // not normalised: its length is the shade (MeshImport.cpp)
        vUV = vec2( attrA.w, attrB.w );
    }
    else
    {
        world = attrA.xyz;
        n = attrB.xyz;
        vUV = vec2( 0.0 );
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
