#version 330 core
/*****************************************************************************\
 *                              EmptyRibs.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of EmptyRibs.frag: the camera's path and where everything stands (see there).
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Position of the vertex (xyz) and its texture u (w).
in vec4 attrB; ///< Normal (xyz; its length is the shade) and texture v (w).

uniform mat4  projM;            ///< Projection matrix.
uniform float eyeOff;           ///< Stereo eye offset (0 in mono).
uniform float time;             ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float sceneTime;        ///< Seconds since this activation (starts at 0).
uniform float sceneProgress;    ///< Progress through this scene's solo time, 0..1.
uniform int   meshVertexCount;  ///< Vertices of the first model.
uniform int   mesh2VertexCount; ///< First vertex of the sky shell (the second model's run ends here).

uniform float viewP; ///< Which of the scene's camera places (see the file description of the .frag).

out vec2  vUV;     ///< Material texture coordinate.
out vec3  vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
out vec3  vPos;    ///< Position relative to the camera, along the world's axes.
out vec3  vLocal;  ///< Position in the model's own frame, metres.
out vec3  vWorld;  ///< Position in the scene, metres.
out vec3  vTint;   ///< What the paint is multiplied by: every cargo drum has a colour of its own.
out float vLamp;   ///< Factor for the piece's own lamps.
out float vPart;   ///< 0 the sky, 1 the first model, 2 the second.

const float Unit = 0.1;        ///< World units to a metre.
const float ShipFile = 1600.0; ///< Metres to a unit of the freighter's file (Tools/shipyard/route.py).
const float RingZ = 520.0;     ///< Where her crew ring sits, metres from the middle of the file.

/**  Projects a world position through a camera that looks from an eye towards a target.
 *
 * @param w     The position (world). (in)
 * @param eye   The camera's place. (in)
 * @param look  The direction it looks in (unit). (in)
 * @param up    Which way is up for it. (in)
 *
 * @return
 *   The clip-space position.  Its depth is that of a projection without a far plane: hulls and halls run on for
 *   more than the engine's 220 units, and what lies behind stays behind.
 *
 * The world is left-handed: x to the right, y up, z away from the camera.
 **/
vec4 project( vec3 w, vec3 eye, vec3 look, vec3 up )
{
    vec3 right = normalize( cross( up, look ) );
    vec3 top = cross( look, right );
    vec3 d = w - eye;
    vec3 vp = vec3( dot( right, d ), dot( top, d ), dot( look, d ) );
    vp.x -= eyeOff;
    vec4 clip = projM * vec4( vp.x, vp.y, -vp.z, 1.0 );
    clip.x += eyeOff * 0.045 * clip.w;
    clip.z = clip.w - 1.0;
    return clip;
}

/**  Turns her crew ring, and only it.
 *
 * @param m  The vertex in metres, nose +Z. (in/out)
 * @param n  Its normal. (in/out)
 * @param a  The ring's angle in radians. (in)
 **/
void crewRing( inout vec3 m, inout vec3 n, float a )
{
    float dz = abs( m.z - RingZ ), r = length( m.xy );
    if ( dz > 39.0 || ( r < 38.5 && ( r < 31.0 || dz < 30.5 ) ) )
        return;
    float c = cos( a ), s = sin( a );
    m.xy = vec2( c * m.x - s * m.y, s * m.x + c * m.y );
    n.xy = vec2( c * n.x - s * n.y, s * n.x + c * n.y );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount, second = gl_VertexID >= meshVertexCount;
    float t = sceneTime, p = sceneProgress;
    float lamp = 1.0;
    vec3  m = attrA.xyz * ShipFile, n = attrB.xyz, local = m, tint = vec3( 1.0 ), w, eye, look,
          up = vec3( 0.0, 1.0, 0.0 );
    crewRing( m, n, 0.27 * time );
    w = m;
    float z = -318.0 + 640.0 * p + 0.3 * t;
    if ( viewP > 1.5 )
    {
        eye = vec3( -172.0 + 10.0 * sin( 0.03 * t ), 66.0, z - 40.0 );
        look = normalize( vec3( 0.40, -0.12, 0.90 ) );
    }
    else if ( viewP > 0.5 )
    {
        eye = vec3( 42.0, 73.0, 330.0 - 600.0 * p - 0.3 * t );
        look = normalize( vec3( -0.05, -0.06 + 0.03 * sin( 0.05 * t ), -1.0 ) );
        up = normalize( vec3( 0.5, 0.866, 0.0 ) );
    }
    else
    {
        eye = vec3( -42.0, 74.0, z );
        look = normalize( vec3( 0.07, -0.05 + 0.10 * p, 1.0 ) );
        up = normalize( vec3( -0.32, 0.95, 0.0 ) );
    }
    second = false;

    if ( sky )
    {
        w = eye + attrA.xyz / Unit;
        n = vec3( 0.0 );
        local = vec3( 0.0 );
    }
    gl_Position = project( w * Unit, eye * Unit, look, up );
    if ( sky )
        gl_Position.z = gl_Position.w * 0.999999;

    vUV = vec2( attrA.w, attrB.w );
    vNormal = n; // not normalised: its length is the shade (MeshImport.cpp)
    vPos = ( w - eye ) * Unit;
    vLocal = local;
    vWorld = w;
    vTint = tint;
    vLamp = lamp;
    vPart = sky ? 0.0 : second ? 2.0
                               : 1.0;
}
