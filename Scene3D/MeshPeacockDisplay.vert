#version 330 core
/*****************************************************************************\
 *                              MeshPeacockDisplay.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage companion to MeshPeacockDisplay.frag -- see that file's header.
 *
 *  gl_VertexID picks the loaded bird (below meshVertexCount) or the enclosing sky shell.
 *
 *  The bird stands on the ground and turns slowly, as a displaying peacock
 *  does, presenting the train; the train itself quivers -- a small
 *  displacement along the vertex normal, on the train only, at a fixed rate,
 *  with its AMPLITUDE on the slow swell. The train is picked out in the
 *  model's own normalised frame: the ring of the fan away from the body,
 *  excluding the rock it stands on.
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Vertex attribute A (meaning per geometry kind, see the stage's header; e.g. position or u/v and an
               ///< index).
in vec4 attrB; ///< Vertex attribute B (meaning per geometry kind; e.g. normal or per-element seeds).

uniform mat4  projM;           ///< Projection matrix.
uniform float eyeOff;          ///< Stereo eye offset (0 in mono).
uniform float time;            ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform int   meshVertexCount; ///< Vertices of the scene's mesh.
uniform vec3  meshExtent;      ///< Half size of the scene's mesh bounding box.
uniform vec3  meshCenter;      ///< Centre of the scene's mesh bounding box.

uniform float audioSwell; ///< Slow loudness envelope, 0..1 (seconds).

uniform float sizeP; ///< Size knob, 0..1.
uniform float yawP;  ///< a fixed viewing yaw (radians) on top of the slow turn

out vec2  vUV;     ///< Texture coordinate 0..1 over the screen (from the vertex stage).
out vec3  vNormal; ///< Surface normal (from the vertex stage).
out vec3  vPos;    ///< Position (from the vertex stage).
out vec3  vLocal;  ///< object space, normalised to -1..1 per axis
out float vTrain;  ///< 1 on the fanned train, 0 on the body and the rock
out float vBg;     ///< Background flag (from the vertex stage).

const float Dist = 54.0;    ///< Distance of the main object from the camera (world units).
const float Ground = -21.0; ///< Height of the ground (world units).

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool is_bg = gl_VertexID >= meshVertexCount;
    vec3 world, n;
    if ( !is_bg )
    {
        float sz = 22.0 * ( sizeP > 0.01 ? sizeP : 1.0 ); // half of the longest axis, world units
        vec3  c = attrA.xyz - meshCenter;
        vec3  nl = c / meshExtent;
        float mx = max( meshExtent.x, max( meshExtent.y, meshExtent.z ) );
        vec3  local = c / mx * sz;

        float train = smoothstep( 0.30, 0.60, length( nl.xy ) ) * ( 1.0 - smoothstep( -0.65, -0.85, nl.y ) );
        vTrain = train;

        // The quiver: fixed rate, amplitude on the swell.
        float swell = clamp( audioSwell, 0.0, 1.0 );
        float q = train * 0.22 * ( 0.3 + 0.7 * swell ) * sin( time * 9.0 + nl.x * 7.0 + nl.y * 5.0 );
        local.z += q; // the whole feather, front and back together (24.12.2026: along the normal, which let it swell)

        // The slow turn, about the bird's own vertical, plus a fixed yaw.
        // The generator builds the model facing ITS camera, which is the
        // mesh's +Z -- and +Z here points away from ours, so without the
        // half turn the shot shows the back of the fan (first render did).
        float yaw = 3.14159265 + 0.30 * sin( time * 0.19 ) + yawP;
        float cy = cos( yaw ), sy = sin( yaw );
        mat3  yaw_m = mat3( cy, 0.0, -sy, 0.0, 1.0, 0.0, sy, 0.0, cy );

        world = yaw_m * local + vec3( 0.0, Ground + meshExtent.y / mx * sz, Dist );
        n = normalize( yaw_m * attrB.xyz );
        vUV = vec2( attrA.w, attrB.w );
        vLocal = nl;
    }
    else
    {
        world = attrA.xyz;
        n = attrB.xyz;
        vUV = vec2( 0.0 );
        vLocal = vec3( 0.0 );
        vTrain = 0.0;
    }

    vec3 vp = world;
    vp.x -= eyeOff;
    gl_Position = projM * vec4( vp.x, vp.y, -vp.z, 1.0 );
    gl_Position.x += eyeOff * 0.045 * gl_Position.w;
    if ( is_bg )
        gl_Position.z = gl_Position.w * 0.999999;

    vNormal = n;
    vPos = world;
    vBg = is_bg ? 1.0 : 0.0;
}
