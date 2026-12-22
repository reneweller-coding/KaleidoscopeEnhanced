#version 330 core
/*****************************************************************************\
 *                              StationDock.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of StationDock.frag: the camera's path and where the craft stand (see there).
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Position of the vertex (xyz) and its texture u (w).
in vec4 attrB; ///< Normal (xyz; its length is the shade) and texture v (w).

uniform mat4  projM;           ///< Projection matrix.
uniform float eyeOff;          ///< Stereo eye offset (0 in mono).
uniform float time;            ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float sceneTime;       ///< Seconds since this activation (starts at 0).
uniform float sceneProgress;   ///< Progress through this scene's solo time, 0..1.
uniform int   meshVertexCount; ///< Vertices of the first model.

uniform float viewP; ///< Camera: 0 down the middle, 1 high under the ceiling, 2 along the left side, 3 along the right
                     ///< one.
uniform float dirP;  ///< Which way it goes: 1 or -1 (then it looks back along the hall).

out vec2  vUV;     ///< Material texture coordinate.
out vec3  vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
out vec3  vPos;    ///< Position relative to the camera, along the world's axes.
out vec3  vLocal;  ///< Position in the model's own frame.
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

const float Rim = 400.0;  ///< The wheel's radius at the floor in metres (Tools/shipyard/interiors.py).
const float Span = 768.0; ///< Length of the modelled stretch of the hall in metres.

/**  A place in the hall: s metres along the floor, x across it, h above it.
 *
 * @param s  Along the hall. (in)
 * @param x  Across it. (in)
 * @param h  Above the floor. (in)
 *
 * @return
 *   The position; the wheel's axis runs through the origin along z.
 **/
vec3 place( float s, float x, float h )
{
    float a = s / Rim;
    return vec3( -( Rim - h ) * cos( a ), ( Rim - h ) * sin( a ), -x );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= meshVertexCount;
    vec3  w = sky ? attrA.xyz : attrA.xyz * ( 2.0 * Rim ), n = attrB.xyz;
    float s = atan( w.y, -w.x ) * Rim, h = Rim - length( w.xy ), x = -w.z;

    // The file keeps the traffic 300 m beside its lanes, one carrier to every 64 m of hall.  Each goes along as a
    // whole; one that has left at one end comes in at the other, both out of sight behind the bend of the floor.
    if ( !sky && x > 150.0 )
    {
        w.z += 300.0;
        x -= 300.0;
        float mid = ( floor( s / 64.0 ) + 0.5 ) * 64.0;
        float to = s - mid + mod( mid - sign( x ) * 5.5 * sceneTime, Span );
        float a = ( to - s ) / Rim, c = cos( a ), q = sin( a );
        w.xy = vec2( w.x * c + w.y * q, w.y * c - w.x * q );
        n.xy = vec2( n.x * c + n.y * q, n.y * c - n.x * q );
        s = to;
    }

    // The camera glides along the hall at a steady pace, a little faster than a walk and always level with the floor
    // under it: ahead of it the floor climbs until the ceiling hides it.
    float t = sceneProgress * 300.0 + 0.4 * sceneTime;
    float at = dirP >= 0.0 ? 24.0 + t : Span - 24.0 - t;
    float high = 5.2, across = 0.0, turn = 0.0, tip = -0.02;
    if ( viewP > 2.5 )
    {
        across = 24.0;
        turn = 0.62;
        high = 6.5;
    }
    else if ( viewP > 1.5 )
    {
        across = -16.0;
        turn = -0.62;
        high = 7.6;
    }
    else if ( viewP > 0.5 )
    {
        high = 21.0;
        tip = -0.20;
    }
    across += 1.6 * sin( 0.05 * time );
    high += 0.3 * sin( 0.037 * time + 1.0 );
    turn += 0.10 * sin( 0.031 * time );
    float a = at / Rim;
    vec3  eye = place( at, across, high ), up = vec3( cos( a ), -sin( a ), 0.0 );
    vec3  ahead = vec3( sin( a ), cos( a ), 0.0 ) * ( dirP >= 0.0 ? 1.0 : -1.0 ), out_ = vec3( 0.0, 0.0, -1.0 );
    vec3  look = normalize( ahead * cos( turn ) + out_ * sin( turn ) + up * tip );
    gl_Position = project( sky ? eye + w : w, eye, look, up );
    if ( sky )
        gl_Position.z = gl_Position.w * 0.999999;

    vUV = vec2( attrA.w, attrB.w );
    vNormal = n;
    vPos = sky ? w : w - eye;
    vLocal = sky ? w : vec3( s, x, h );
    vPart = sky ? 0.0 : 1.0;
}
