#version 330 core
/*****************************************************************************\
 *                              StarAperture.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of StarAperture.frag: the camera's path, the dome that creeps after the sky, its two doors, and the
 *  telescope on its two axles (see there).
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Position of the vertex (xyz) and its texture u (w).
in vec4 attrB; ///< Normal (xyz) and texture v (w).

uniform mat4  projM;            ///< Projection matrix.
uniform float eyeOff;           ///< Stereo eye offset (0 in mono).
uniform float sceneTime;        ///< Seconds since this activation (starts at 0).
uniform int   meshVertexCount;  ///< Vertices of the first model.
uniform int   mesh2VertexCount; ///< First vertex of the sky shell (the second model's run ends here).

uniform float viewP; ///< Which of the scene's camera places (see the file description of the .frag).

out vec2      vUV;     ///< Material texture coordinate.
out vec3      vNormal; ///< Surface normal.
out vec3      vPos;    ///< Position relative to the camera, along the world's axes.
out vec3      vOwn;    ///< Position in the part's own frame; the telescope's tube lies along z.
flat out int  vPart;   ///< 0 the sky, 1 the hall, 2 the dome and its doors, 3 the fork, 4 the tube.
flat out vec3 vEye;    ///< The camera's place.
flat out vec3 vPose;   ///< The dome's turn, the telescope's height (radians), how far the doors are open.

/// The builder's sizes (Tools/workshop/vault.py): the longest side of each model and the middle of its box.
const float HALL_SIZE = 228.9096;
const vec3  HALL_MID = vec3( 0.0, 114.3417, 0.0 );    ///< Middle of the hall's box, x mirrored as in the file.
const float SCOPE_SIZE = 104.4700;                    ///< Longest side of the telescope's file.
const vec3  SCOPE_MID = vec3( 0.0, 52.2350, 1.3500 ); ///< Middle of its box, x mirrored.
const vec3  STOREY = vec3( 100.0, 200.0, 100.0 );     ///< The storeys of the dome, of its doors, of the tube.
const float AXLE = 9.2;                               ///< Height of the telescope's axle.
const float AWAY = 4.55;                              ///< So far each door slides.

/**  Turns a vector about the upright axis.
 *
 * @param v  The vector. (in)
 * @param a  The angle, radians. (in)
 *
 * @return
 *   The turned vector.
 **/
vec3 spin( vec3 v, float a )
{
    float c = cos( a ), s = sin( a );
    return vec3( v.x * c + v.z * s, v.y, v.z * c - v.x * s );
}

/**  Lifts a vector: what points along z points up by an angle.
 *
 * @param v  The vector. (in)
 * @param a  The angle, radians. (in)
 *
 * @return
 *   The turned vector.
 **/
vec3 lift( vec3 v, float a )
{
    float c = cos( a ), s = sin( a );
    return vec3( v.x, v.y * c + v.z * s, v.z * c - v.y * s );
}

/**  Projects a world position through a camera that looks from an eye along a direction.
 *
 * @param w     The position (world). (in)
 * @param eye   The camera's place. (in)
 * @param look  The direction it looks in (unit). (in)
 *
 * @return
 *   The clip-space position, its depth without a far plane.
 *
 * The world is left-handed: x to the right, y up, z away from the camera.
 **/
vec4 project( vec3 w, vec3 eye, vec3 look )
{
    vec3 right = normalize( cross( vec3( 0.0, 1.0, 0.0 ), look ) );
    vec3 top = cross( look, right );
    vec3 d = w - eye;
    vec3 vp = vec3( dot( right, d ), dot( top, d ), dot( look, d ) );
    vp.x -= eyeOff;
    vec4 clip = projM * vec4( vp.x, vp.y, -vp.z, 1.0 );
    clip.x += eyeOff * 0.045 * clip.w;
    clip.z = clip.w - 0.24;
    return clip;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount, scope = !sky && gl_VertexID >= meshVertexCount;
    float t = sceneTime;
    vec3  pose = vec3( 0.22 * sin( 0.045 * t + 0.4 ), 0.90 + 0.20 * sin( 0.038 * t ), smoothstep( -2.0, 15.0, t ) );
    vec3  eye, aim;
    if ( viewP < 0.5 ) // from the gallery, behind the telescope
    {
        float a = 3.45 + 0.30 * sin( 0.030 * t );
        eye = vec3( 16.2 * sin( a ), 8.7 + 0.5 * sin( 0.041 * t ), 16.2 * cos( a ) );
        aim = vec3( 0.0, 12.6, 3.0 );
    }
    else if ( viewP < 1.5 ) // from the floor, up along it
    {
        float a = 2.35 + 0.022 * t;
        eye = vec3( 9.4 * sin( a ), 1.7, 9.4 * cos( a ) );
        aim = vec3( 0.0, 13.0, 3.0 );
    }
    else if ( viewP < 2.5 ) // before the mirror
    {
        vec3  along = spin( lift( vec3( 0.0, 0.0, 1.0 ), pose.y ), pose.x ),
              side = spin( vec3( 1.0, 0.0, 0.0 ), pose.x );
        float a = 0.6 + 0.050 * t;
        eye = vec3( 0.0, AXLE, 0.0 ) + along * 15.0 + 3.1 * ( side * cos( a ) + cross( along, side ) * sin( a ) );
        aim = vec3( 0.0, AXLE, 0.0 ) - along * 2.0;
    }
    else // from the side
    {
        float a = 2.05 + 0.20 * sin( 0.028 * t );
        eye = vec3( 17.0 * sin( a ), 2.6 + 0.6 * sin( 0.037 * t ), 17.0 * cos( a ) );
        aim = vec3( 0.0, 10.6, 3.5 );
    }
    vec3 look = normalize( aim - eye );

    vec3 w, n = attrB.xyz, own = vec3( 0.0 );
    int  part = 1;
    if ( sky )
    {
        part = 0;
        w = eye + attrA.xyz;
        n = vec3( 0.0 );
    }
    else if ( scope )
    {
        w = attrA.xyz * SCOPE_SIZE + SCOPE_MID;
        part = 3;
        own = w;
        if ( w.y > 0.5 * STOREY.z )
        {
            part = 4;
            w.y -= STOREY.z;
            own = w;
            w = lift( w, pose.y ) + vec3( 0.0, AXLE, 0.0 );
            n = lift( n, pose.y );
        }
        w = spin( w, pose.x );
        n = spin( n, pose.x );
    }
    else
    {
        w = attrA.xyz * HALL_SIZE + HALL_MID;
        own = w;
        if ( w.y > 0.5 * STOREY.x )
        {
            part = 2;
            if ( w.y > 0.5 * ( STOREY.x + STOREY.y ) )
            {
                w.y -= STOREY.y;
                w.x += sign( w.x ) * AWAY * pose.z;
            }
            else
                w.y -= STOREY.x;
            own = w;
            w = spin( w, pose.x );
            n = spin( n, pose.x );
        }
    }
    gl_Position = project( w, eye, look );
    if ( sky )
        gl_Position.z = gl_Position.w * 0.999999;

    vUV = vec2( attrA.w, attrB.w );
    vNormal = n;
    vPos = w - eye;
    vOwn = own;
    vPart = part;
    vEye = eye;
    vPose = pose;
}
