#version 330 core
/*****************************************************************************\
 *                              MeshFoundryPour.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage companion to MeshFoundryPour.frag -- see that file's header.
 *
 *  Two models: the sand mould (model=) on the foundry floor, and the ladle (model2=) hanging above it, tipping
 *  toward the mould on the scene clock -- a rotation about its trunnion axis, eased, and back up again at the end.
 *  The lip's and the cup's world positions go to the fragment stage, which paints the stream between them on the
 *  shell.
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Vertex attribute A (meaning per geometry kind, see the stage's header; e.g. position or u/v and an
               ///< index).
in vec4 attrB; ///< Vertex attribute B (meaning per geometry kind; e.g. normal or per-element seeds).

uniform mat4  projM;            ///< Projection matrix.
uniform float eyeOff;           ///< Stereo eye offset (0 in mono).
uniform float time;             ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform int   meshVertexCount;  ///< Vertices of the scene's mesh.
uniform int   mesh2VertexCount; ///< Vertices of the scene's second mesh.
uniform vec3  meshExtent;       ///< Half size of the scene's mesh bounding box.
uniform vec3  meshCenter;       ///< Centre of the scene's mesh bounding box.
uniform vec3  meshExtent2;      ///< Half size of the second mesh's bounding box.
uniform vec3  meshCenter2;      ///< Centre of the second mesh's bounding box.
uniform float sceneProgress;    ///< Progress through this scene's solo time, 0..1.

uniform float sizeP;  ///< Size knob, 0..1.
uniform float ladleP; ///< ladle size relative to the mould (default 0.8)
uniform float lipP;   ///< the ladle's yaw, to bring its lip toward the mould (radians)

out vec2  vUV;     ///< Texture coordinate 0..1 over the screen (from the vertex stage).
out vec3  vNormal; ///< Surface normal (from the vertex stage).
out vec3  vPos;    ///< Position (from the vertex stage).
out vec3  vLocal;  ///< Object-space position (from the vertex stage).
out float vBg;     ///< Background flag (from the vertex stage).
out float vLadle;  ///< Ladle (from the vertex stage).
out float vPour;   ///< Pour (from the vertex stage).
out vec3  vLip;    ///< Lip (from the vertex stage).
out vec3  vCup;    ///< Cup (from the vertex stage).

const float Dist = 48.0;    ///< Distance of the main object from the camera (world units).
const float Ground = -18.0; ///< Height of the ground (world units).

// The ladle in the units of its drawing (Tools/workshop/craft.py, ladle()), x to the spout, z away from the viewer.
const float LadleSpan = 4.2905;                         ///< Its longest side: the chain's height.
const vec3  LadleMid = vec3( 0.0673, 2.1453, -0.0495 ); ///< The middle of its box.
const vec3  LadlePin = vec3( 0.0, 0.62, 0.0 );          ///< The axis the pan turns about.
const vec3  LadleLip = vec3( 0.60, 0.95, 0.0 );         ///< The end of the spout.

// ---- shadow map of the scene's lamp (Tools/scenegen/patch_shadow3d.py) ----
uniform float shadowPass;                           ///< 1 during the shadow map's depth-only pass.
const vec3    SmLamp = vec3( -0.2, 0.8, -0.5 );     ///< Toward the lamp main() shades with.
const vec3    SmCentre = vec3( 0.0, Ground, Dist ); ///< Centre of the shadow box (world units).
const float   SmBox = 35.0;                         ///< Half size of the shadow box (world units).

/**  A point in the clip space of the lamp's shadow map: an orthographic view along the lamp onto the box around
 * SmCentre.
 *
 * @param p  The point (world units). (in)
 *
 * @return
 *   Its clip coordinates (w = 1).
 *
 * The construction of RenderPipeline::updateLightMatrixGeneric() -- eye 2 SmBox out along the lamp, looking at the
 * box centre, near 0.1, far 4 SmBox -- but along the scene's own lamp, so the shadows fall where its light says.
 **/
vec4 smClip( vec3 p )
{
    vec3  l = normalize( SmLamp );
    vec3  f = -l;
    vec3  up = ( abs( f.y ) > 0.98 ) ? vec3( 1.0, 0.0, 0.0 ) : vec3( 0.0, 1.0, 0.0 );
    vec3  s = normalize( cross( f, up ) );
    vec3  u = cross( s, f );
    vec3  q = p - SmCentre - l * ( 2.0 * SmBox );
    float zn = 0.1, zf = 4.0 * SmBox;
    return vec4( dot( q, s ) / SmBox, dot( q, u ) / SmBox, ( 2.0 * dot( q, f ) - zf - zn ) / ( zf - zn ), 1.0 );
}
// ---- end of the shadow map ----

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool is_mould = gl_VertexID < meshVertexCount;
    bool is_ladle = gl_VertexID >= meshVertexCount && gl_VertexID < mesh2VertexCount;
    bool is_bg = gl_VertexID >= mesh2VertexCount;
    vec3 world, n;
    vLadle = is_ladle ? 1.0 : 0.0;

    float sz = 11.0 * ( sizeP > 0.01 ? sizeP : 1.0 );
    float mx_m = max( meshExtent.x, max( meshExtent.y, meshExtent.z ) );
    vec3  mould_half = meshExtent / mx_m * sz;
    vec3  mould_pos = vec3( 4.0, Ground + mould_half.y, Dist );
    vCup = mould_pos + vec3( 0.0, mould_half.y * 0.92, -mould_half.z * 0.17 );

    // The pour: tips over the middle of the scene, rights itself at the end.
    float pour = smoothstep( 0.12, 0.45, sceneProgress ) * ( 1.0 - smoothstep( 0.82, 0.98, sceneProgress ) );
    vPour = pour;
    // The ladle hangs from a crane: its pan turns about two pins in a yoke, the yoke and the chain above it hang still.
    // (24.12.2026: the whole ladle turned about its middle, and away from the mould.)
    float s_l = 1.3 * sz * ( ladleP > 0.01 ? ladleP : 0.8 ); // world units per unit of the workshop's drawing
    float mx_l = max( meshExtent2.x, max( meshExtent2.y, meshExtent2.z ) );
    vec3  ladle_pos = vec3( 4.0 - 0.82 * s_l, Ground + 2.0 * mould_half.y + 0.74 * s_l, vCup.z ); // where the pins are
    float tilt = -1.05 * pour;
    float ct = cos( tilt ), st = sin( tilt );
    mat3  tilt_m = mat3( ct, st, 0.0, -st, ct, 0.0, 0.0, 0.0, 1.0 ); // tips toward +x, toward the mould
    float cy = cos( 3.14159265 + lipP ), sy = sin( 3.14159265 + lipP );
    mat3  yaw_m = mat3( cy, 0.0, -sy, 0.0, 1.0, 0.0, sy, 0.0, cy );
    // The lip: the end of the spout, after the tilt.
    vLip = tilt_m * ( ( LadleLip - LadlePin ) * s_l ) + ladle_pos;

    const mat3 turn_m = mat3( -1.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, -1.0 );
    if ( is_mould )
    {
        vec3 c = attrA.xyz - meshCenter;
        world = turn_m * ( c / mx_m * sz ) + mould_pos;
        n = normalize( turn_m * attrB.xyz );
        vUV = vec2( attrA.w, attrB.w );
        vLocal = c / meshExtent;
    }
    else if ( is_ladle )
    {
        vec3 c = attrA.xyz - meshCenter2;
        vec3 q = yaw_m * c * ( 0.5 * LadleSpan / mx_l ) + LadleMid; // back in the drawing's own units
        // The pan lies below the crossbeam and between the yoke's arms (and its wheel in front of them).
        bool pan = q.y < 1.0 && ( abs( q.z ) < 0.50 || abs( q.z ) > 0.64 );
        world = ( pan ? tilt_m * ( q - LadlePin ) : q - LadlePin ) * s_l + ladle_pos;
        n = normalize( pan ? tilt_m * ( yaw_m * attrB.xyz ) : yaw_m * attrB.xyz );
        vUV = vec2( attrA.w, attrB.w );
        vLocal = q;
    }
    else
    {
        world = attrA.xyz;
        n = attrB.xyz;
        vUV = vec2( 0.0 );
        vLocal = vec3( 0.0 );
    }

    if ( shadowPass > 0.5 )
    {
        // The shadow map's depth pass (patch_shadow3d.py): the objects through the lamp's view, never the sky.
        gl_Position = is_bg ? vec4( 0.0, 0.0, 2.0, 1.0 ) : smClip( world );
        return;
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
