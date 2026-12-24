#version 330 core
/*****************************************************************************\
 *                              MeshDominoWave.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage companion to MeshDominoWave.frag -- see that file's header.
 *
 *  ONE domino drawn 224 times (instances="224") in eight serpentine lanes on a table, seen from a low angle, and
 *  the wave of toppling runs along the serpentine on sceneProgress: each tile rotates about its bottom edge in its
 *  lane's direction, on its own smooth curve, as the front reaches it. The shell is drawn by instance 0 only.
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Vertex attribute A (meaning per geometry kind, see the stage's header; e.g. position or u/v and an
               ///< index).
in vec4 attrB; ///< Vertex attribute B (meaning per geometry kind; e.g. normal or per-element seeds).

uniform mat4  projM;           ///< Projection matrix.
uniform float eyeOff;          ///< Stereo eye offset (0 in mono).
uniform int   meshVertexCount; ///< Vertices of the scene's mesh.
uniform int   meshInstances;   ///< Number of mesh instances.
uniform vec3  meshExtent;      ///< Half size of the scene's mesh bounding box.
uniform vec3  meshCenter;      ///< Centre of the scene's mesh bounding box.
uniform float sceneProgress;   ///< Progress through this scene's solo time, 0..1.

uniform float sizeP; ///< Size knob, 0..1.

out vec2  vUV;     ///< Texture coordinate 0..1 over the screen (from the vertex stage).
out vec3  vNormal; ///< Surface normal (from the vertex stage).
out vec3  vPos;    ///< Position (from the vertex stage).
out vec3  vLocal;  ///< Object-space position (from the vertex stage).
out float vBg;     ///< Background flag (from the vertex stage).
out float vInst;   ///< Inst (from the vertex stage).
out float vFall;   ///< Fall (from the vertex stage).
out vec3  vFront;  ///< world position of the wave front, for the spotlight that follows it

const float Ground = -8.0; ///< Height of the ground (world units).
const int   PerLane = 28;  ///< Dominoes per lane.
const float Pitch = 2.4;   ///< Spacing between neighbouring dominoes (world units).

// ---- shadow map of the scene's lamp (Tools/scenegen/patch_shadow3d.py) ----
uniform float shadowPass;                           ///< 1 during the shadow map's depth-only pass.
const vec3    SmLamp = vec3( 0.2, 0.7, -0.5 );      ///< Toward the lamp main() shades with.
const vec3    SmCentre = vec3( 0.0, Ground, 55.0 ); ///< Centre of the shadow box (world units).
const float   SmBox = 45.0;                         ///< Half size of the shadow box (world units).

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

/**  Resting position of tile k (lanes of tiles, alternating direction).
 *
 * @param k  Index of the tile. (in)
 *
 * @return
 *   The position.
 **/
vec3 tilePos( int k )
{
    int   lane = k / PerLane;
    int   j = k - lane * PerLane;
    float dir_sign = ( lane - ( lane / 2 ) * 2 == 0 ) ? 1.0 : -1.0;
    float x = ( float( j ) - 13.5 ) * Pitch * dir_sign;
    float z = 30.0 + float( lane ) * 7.0;
    return vec3( x, Ground, z );
}

/**  How far a tile leans, from the contact with the next one: its top edge rests on the back of its neighbour.
 *
 * @param g       How many tiles ago the wave touched it; below 0 it still stands. (in)
 * @param height  Height of a tile (world units). (in)
 * @param thick   Its thickness (world units). (in)
 *
 * @return
 *   The angle from upright, in radians.
 *
 * With the neighbour at the angle b, the distance of the edge from its back is Pitch cos b - thick - height sin(a - b);
 * it is 0 where they touch.  The front tile gets from upright to the first contact in one step of the wave, every one
 * behind it follows from the one before it; in the end all are parallel and lie on each other.
 **/
float leanAngle( float g, float height, float thick )
{
    float steps = min( max( g, 0.0 ), 16.0 ); // by then nothing moves any more
    int   n = int( steps );
    float a = asin( clamp( ( Pitch - thick ) / height, 0.0, 1.0 ) ) * ( steps - float( n ) );
    for ( int i = 0; i < n; ++i )
        a += asin( clamp( ( Pitch * cos( a ) - thick ) / height, 0.0, 1.0 ) );
    return a;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    int  inst = gl_InstanceID;
    bool is_bg = gl_VertexID >= meshVertexCount;
    vec3 world, n;
    vInst = float( inst );

    // The front, and its spotlight.
    float f = sceneProgress * ( float( meshInstances ) + 30.0 ) - 12.0;
    int   fk = int( clamp( f, 0.0, float( meshInstances ) - 1.0 ) );
    vFront = tilePos( fk );
    vFall = 0.0;

    if ( !is_bg )
    {
        int   lane = inst / PerLane;
        float dir_sign = ( lane - ( lane / 2 ) * 2 == 0 ) ? 1.0 : -1.0;
        float sz = 2.2 * ( sizeP > 0.01 ? sizeP : 1.0 );
        vec3  c = attrA.xyz - meshCenter;
        float mx = max( meshExtent.x, max( meshExtent.y, meshExtent.z ) );
        vec3  local = c / mx * sz;
        local.y += meshExtent.y / mx * sz; // pivot at the bottom edge

        // Broad face across the lane: +Z to +X (or -X).
        mat3 face = mat3( 0.0, 0.0, -dir_sign, 0.0, 1.0, 0.0, dir_sign, 0.0, 0.0 );
        // The fall: over its front lower edge, until it leans on the next tile.
        float g = f - float( inst );
        float half_thick = meshExtent.z / mx * sz;
        vFall = smoothstep( 0.0, 6.0, g );
        float ang = -leanAngle( g, 2.0 * meshExtent.y / mx * sz, 2.0 * half_thick ) * dir_sign;
        local.z -= half_thick;
        float ca = cos( ang ), sa = sin( ang );
        mat3  rot_z = mat3( ca, sa, 0.0, -sa, ca, 0.0, 0.0, 0.0, 1.0 );
        mat3  M = rot_z * face;

        world = M * local + tilePos( inst ) + vec3( dir_sign * half_thick, 0.0, 0.0 );
        n = normalize( M * attrB.xyz );
        vUV = vec2( attrA.w, attrB.w );
        vLocal = c / meshExtent;
    }
    else
    {
        world = attrA.xyz;
        n = attrB.xyz;
        vUV = vec2( 0.0 );
        vLocal = vec3( 0.0 );
        if ( inst > 0 )
        {
            gl_Position = vec4( 0.0, 0.0, 2.0, 1.0 );
            vNormal = n;
            vPos = world;
            vBg = 1.0;
            return;
        }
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
