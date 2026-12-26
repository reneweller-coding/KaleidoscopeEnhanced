#version 330 core
/*****************************************************************************\
 *                              RingCorridor.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of RingCorridor.frag: the camera's path and where everything stands (see there).
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Position of the vertex (xyz) and its texture u (w).
in vec4 attrB; ///< Normal (xyz; its length is the shade) and texture v (w).

uniform mat4  projM;            ///< Projection matrix.
uniform float eyeOff;           ///< Stereo eye offset (0 in mono).
uniform float sceneTime;        ///< Seconds since this activation (starts at 0).
uniform float sceneProgress;    ///< Progress through this scene's solo time, 0..1.
uniform int   meshInstances;    ///< Number of instances the scene draws (the entry's instances).
uniform int   mesh2VertexCount; ///< First vertex of the sky shell (the second model's run ends here).

uniform float viewP; ///< Which of the scene's camera places (see the file description of the .frag).
uniform float dirP;  ///< Which way it goes: 1 or -1.

out vec2  vUV;     ///< Material texture coordinate.
out vec3  vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
out vec3  vPos;    ///< Position relative to the camera, along the world's axes.
out vec3  vLocal;  ///< Position in the model's own frame, metres.
out vec3  vWorld;  ///< Position in the scene, metres.
out vec3  vTint;   ///< What the paint is multiplied by: every cargo drum has a colour of its own.
out float vLamp;   ///< Factor for the piece's own lamps.
out float vPart;   ///< 0 the sky, 1 the first model, 2 the second.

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

const float Rim = 126.0;    ///< The ring's radius at the floor, metres (Tools/shipyard/route.py).
const float Bay = 3.998328; ///< Length of a bay of the passage, metres.

/**  A place in the passage.
 *
 * @param s  Metres along the floor. (in)
 * @param x  Metres across it. (in)
 * @param h  Metres above it. (in)
 *
 * @return
 *   The place, the ring's axis being z.
 **/
vec3 place( float s, float x, float h )
{
    float a = s / Rim;
    return vec3( -( Rim - h ) * cos( a ), ( Rim - h ) * sin( a ), -x );
}

/**  Where on the way the walker is.
 *
 * @return
 *   Metres along the floor.
 **/
float walked()
{
    float s = 1.05 * sceneTime + 16.0 * sceneProgress;
    return dirP >= 0.0 ? 100.0 + s : 700.0 - s;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount;
    float t = sceneTime, lamp = 1.0, at = walked(), len = 22.0 * Bay;
    vec3  n = attrB.xyz, tint = vec3( 1.0 ), eye, look, up, w = attrA.xyz * 100.0, local;
    // The piece the walker is in, the one before it and the one behind it; the others lie hidden by the bend.
    float a = ( floor( at / len + 0.5 ) + float( gl_InstanceID - meshInstances / 2 ) ) * len / Rim, c = cos( a ),
          q = sin( a );
    w.xy = vec2( w.x * c + w.y * q, w.y * c - w.x * q );
    n.xy = vec2( n.x * c + n.y * q, n.y * c - n.x * q );
    local = vec3( atan( w.y, -w.x ) * Rim, -w.z, Rim - length( w.xy ) );
    local.x += 6.2831853 * Rim * floor( ( at - local.x ) / ( 6.2831853 * Rim ) + 0.5 );

    float across = 0.10 * sin( 0.21 * t ), turn = 0.07 * sin( 0.13 * t ), tip = -0.02;
    if ( viewP > 0.5 )
    {
        across = 0.95;
        turn = -0.66 + 0.10 * sin( 0.05 * t );
        tip = -0.06;
    }
    a = at / Rim;
    up = vec3( cos( a ), -sin( a ), 0.0 );
    eye = place( at, across, 1.58 );
    vec3 ahead = vec3( sin( a ), cos( a ), 0.0 ) * ( dirP >= 0.0 ? 1.0 : -1.0 ), out_ = vec3( 0.0, 0.0, -1.0 );
    look = normalize( ahead * cos( turn ) + out_ * sin( turn ) + up * tip );
    if ( sky )
    {
        w = eye + ( gl_InstanceID > 0 ? 0.0 : 1.0 ) * attrA.xyz; // the sky once
        n = vec3( 0.0 );
    }
    gl_Position = project( w * 4.0, eye * 4.0, look, up ); // a quarter of a metre to a unit: walls pass close by
    if ( sky )
        gl_Position.z = gl_Position.w * 0.999999;

    vUV = vec2( attrA.w, attrB.w );
    vNormal = n; // not normalised: its length is the shade (MeshImport.cpp)
    vPos = w - eye;
    vLocal = local;
    vWorld = w;
    vTint = tint;
    vLamp = lamp;
    vPart = sky ? 0.0 : 1.0;
}
