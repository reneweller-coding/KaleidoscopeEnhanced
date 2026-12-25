#version 330 core
/*****************************************************************************\
 *                              BrassHeavens.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of BrassHeavens.frag: the camera's path, and the turning of the orrery's wheels, pinions and hoops (see
 *  there).
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Position of the vertex (xyz) and its texture u (w).
in vec4 attrB; ///< Normal (xyz) and texture v (w).

uniform mat4  projM;            ///< Projection matrix.
uniform float eyeOff;           ///< Stereo eye offset (0 in mono).
uniform float sceneTime;        ///< Seconds since this activation (starts at 0).
uniform float sceneAdvance;     ///< The music's advance since this activation (never jumps, never runs backwards).
uniform int   meshVertexCount;  ///< Vertices of the first model.
uniform int   mesh2VertexCount; ///< First vertex of the sky shell (the second model's run ends here).

uniform float viewP; ///< Which of the scene's camera places (see the file description of the .frag).

out vec2      vUV;     ///< Material texture coordinate.
out vec3      vNormal; ///< Surface normal.
out vec3      vPos;    ///< Position relative to the camera, along the world's axes.
flat out int  vPart;   ///< 0 the vault, 1 a wheel with its planet, 2 the frame, 3 the hoops, 4 a pinion.
flat out int  vId;     ///< The wheel's number.
flat out vec3 vEye;    ///< The camera's place.

/// The builder's sizes (Tools/workshop/heavens.py): the longest side of each model and the middle of its box.
const float WHEELS_SIZE = 77.4597;
const vec3  WHEELS_MID = vec3( 0.0, 39.8098, 3.9225 );  ///< Middle of the wheels' box, x mirrored as in the file.
const float FRAME_SIZE = 79.3940;                       ///< Longest side of the frame's file.
const vec3  FRAME_MID = vec3( -21.0970, 23.2800, 0.0 ); ///< Middle of its box, x mirrored.
const vec2  STOREY = vec2( 10.0, 8.0 );                 ///< Height of a wheel's storey, how high it stands in it.
const float HOOPS = 40.0;                                                             ///< The storey of the hoops.
const vec2  PINIONS = vec2( 30.0, 4.0 ); ///< Where the row of pinions begins, how far they stand.
const float PIN = 14.0;                                                               ///< A pinion's teeth.
const float TURN = 6.2831853;                                                         ///< A full turn.
const float ORBIT[8] = float[8]( 2.3, 3.3, 4.5, 5.9, 7.9, 10.1, 12.2, 14.0 );         ///< The planets' distances.
const float PACE[8] = float[8]( 0.36, 0.27, 0.21, 0.16, 0.10, 0.075, 0.055, 0.043 );  ///< How fast each goes round.
const float START[8] = float[8]( 0.6, 2.9, 4.8, 1.7, 5.6, 3.5, 0.2, 2.2 );            ///< Where each sets out, radians.
const float TEETH[8] = float[8]( 132.0, 120.0, 108.0, 96.0, 84.0, 72.0, 60.0, 48.0 ); ///< The wheels' teeth.
const vec2  WHEEL = vec2( -6.75, 0.42 ); ///< Height of the lowest wheel, and of each over the one below it.
const float FLOOR = -8.0;                                                             ///< Height of the table.

/**  How far a wheel has turned (the same function in the .frag).
 *
 * @param k  The wheel: that of planet k. (in)
 *
 * @return
 *   The angle, radians; the planet stands over it, seen from the axis.
 **/
float gone( int k )
{
    return START[k] + PACE[k] * ( 0.45 * sceneTime + 3.0 * sceneAdvance );
}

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

/**  Projects a world position through a camera that looks from an eye along a direction.
 *
 * @param w     The position (world). (in)
 * @param eye   The camera's place. (in)
 * @param look  The direction it looks in (unit). (in)
 * @param up    Which way is up for it. (in)
 *
 * @return
 *   The clip-space position, its depth without a far plane.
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
    clip.z = clip.w - 0.24;
    return clip;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount, frame = !sky && gl_VertexID >= meshVertexCount;
    float t = sceneTime;
    vec3  up = vec3( 0.0, 1.0, 0.0 ), eye, aim = vec3( 0.0 );
    if ( viewP < 0.5 ) // round the machine, past its hoops
    {
        float a = 0.4 + 0.026 * t, r = 22.2 + 1.2 * sin( 0.047 * t );
        eye = vec3( r * sin( a ), 4.6 + 1.8 * sin( 0.041 * t ), r * cos( a ) );
        aim = vec3( 0.0, -1.9, 0.0 );
    }
    else if ( viewP < 1.5 ) // from above: a rose of brass
    {
        eye = vec3( 1.4 * sin( 0.050 * t ), 13.6 + 1.6 * cos( 0.045 * t ), 1.4 * cos( 0.050 * t ) );
        up = vec3( sin( 0.030 * t ), 0.0, cos( 0.030 * t ) );
        aim = vec3( 0.0, -4.0, 0.0 );
    }
    else if ( viewP < 2.5 ) // between the planets
    {
        float a = 2.0 + 0.034 * t, r = 10.6 + 1.5 * sin( 0.050 * t );
        eye = vec3( r * sin( a ), 2.7 + 0.5 * sin( 0.060 * t ), r * cos( a ) );
        aim = vec3( 3.4 * sin( a + 1.5 ), -0.9, 3.4 * cos( a + 1.5 ) );
    }
    else // down at the wheels, over the table
    {
        float a = 4.2 - 0.030 * t, r = 10.8 + 1.0 * sin( 0.052 * t );
        eye = vec3( r * sin( a ), -4.4 + 0.5 * sin( 0.045 * t ), r * cos( a ) );
        aim = vec3( 1.6 * sin( a - 1.6 ), -4.1, 1.6 * cos( a - 1.6 ) );
    }
    vec3 look = normalize( aim - eye );

    vec3 w, n = attrB.xyz;
    int  part = 1, id = 0;
    if ( sky )
    {
        part = 0;
        w = eye + attrA.xyz;
        n = vec3( 0.0 );
    }
    else if ( frame )
    {
        w = attrA.xyz * FRAME_SIZE + FRAME_MID;
        part = 2;
        if ( w.y > HOOPS - 20.0 ) // the hoops: slowly, against the planets
        {
            part = 3;
            w.y -= HOOPS;
            w = spin( w, -0.012 * t );
            n = spin( n, -0.012 * t );
        }
        else if ( -w.x > PINIONS.x - 2.0 ) // a pinion: its teeth lie between those of its wheel
        {
            part = 4;
            id = clamp( int( ( -w.x - PINIONS.x ) / PINIONS.y ), 0, 7 );
            float at = 0.4 + 0.7853982 * float( id ), r = 0.05 * ( TEETH[id] + PIN );
            float own = mod( at + 0.5 * TURN + TEETH[id] * ( at - gone( id ) ) / PIN, TURN );
            w.x += PINIONS.x + PINIONS.y * ( float( id ) + 0.5 );
            w = spin( w, own ) + r * vec3( sin( at ), 0.0, cos( at ) );
            n = spin( n, own );
        }
    }
    else
    {
        w = attrA.xyz * WHEELS_SIZE + WHEELS_MID;
        id = clamp( int( w.y / STOREY.x ), 0, 7 );
        w.y -= STOREY.x * float( id ) + STOREY.y;
        float a = mod( gone( id ), TURN );
        w = spin( w, a );
        n = spin( n, a );
    }
    gl_Position = project( w, eye, look, up );
    if ( sky )
        gl_Position.z = gl_Position.w * 0.999999;

    vUV = vec2( attrA.w, attrB.w );
    vNormal = n;
    vPos = w - eye;
    vPart = part;
    vId = id;
    vEye = eye;
}
