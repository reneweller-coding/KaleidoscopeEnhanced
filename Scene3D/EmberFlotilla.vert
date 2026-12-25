#version 330 core
/*****************************************************************************\
 *                              EmberFlotilla.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of EmberFlotilla.frag: the camera's path, where the balloons float and where the rocks stand (see
 *  there).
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
uniform int   meshInstances;    ///< Number of balloons.

uniform float viewP; ///< Which of the scene's camera places (see the file description of the .frag).

out vec2          vUV;     ///< Material texture coordinate.
centroid out vec3 vNormal; ///< Surface normal, where the triangle covers the pixel: beyond its edge it points anywhere.
out vec3          vPos;    ///< Position relative to the camera, along the world's axes.
out vec3          vLocal;  ///< Position in the model's own frame, metres.
flat out int      vPart;   ///< 0 the sky, 1 a balloon, 2 a rock.
flat out int      vId;     ///< The balloon's or the rock's number.
flat out vec3     vEye;    ///< The camera's place.

/// The builder's sizes (Tools/workshop/aloft.py): the longest side of each model and the middle of its box.
const float BALLOON_SIZE = 26.9944;
const vec3  BALLOON_MID = vec3( 0.0, 8.1228, 0.0 );       ///< Middle of the balloon's box.
const float ROCK_SIZE = 145.9208;                         ///< Longest side of the rock.
const vec3  ROCK_MID = vec3( -0.3157, 69.5775, -0.9140 ); ///< Middle of the rock's box, x mirrored as in the file.
const int   COLS = 6;                                     ///< Balloons in a row.
const vec2  GRID = vec2( 125.0, 165.0 );                  ///< Distance of the balloons across and along, metres.
const vec3  SCATTER = vec3( 60.0, 0.0, 110.0 );           ///< How far they float from it, metres.
const vec3  SWAY = vec3( 3.0, 5.0, 3.0 );                 ///< How far each drifts to and fro, metres.
const float DICE = 17.3;                                  ///< Where chance starts.
const float SINK = -14.0;                                 ///< How deep the rocks' feet lie, metres.
const int   ROCKS = 11;                                   ///< So many towers of rock stand in the fog.
/// The rocks: place across and along, metres; size; a turn, radians.
const vec4 STONE[ROCKS] = vec4[ROCKS]( vec4( -265.0, 300.0, 1.18, 0.4 ), vec4( 255.0, 175.0, 0.92, 2.1 ),
                                       vec4( 430.0, 560.0, 1.45, 4.0 ), vec4( -470.0, 700.0, 1.55, 1.3 ),
                                       vec4( 130.0, 860.0, 1.00, 5.2 ), vec4( -140.0, 1120.0, 1.30, 2.9 ),
                                       vec4( 330.0, 1250.0, 1.60, 0.9 ), vec4( -560.0, 1400.0, 1.90, 3.6 ),
                                       vec4( 40.0, 1650.0, 1.50, 1.8 ), vec4( -480.0, 60.0, 1.05, 5.6 ),
                                       vec4( 620.0, 1000.0, 1.75, 2.5 ) );

/**  Three pseudo-random numbers 0..1 from one.
 *
 * @param n  The number. (in)
 *
 * @return
 *   The three.
 **/
vec3 dice( float n )
{
    vec3 p = fract( vec3( n ) * vec3( 0.1031, 0.1030, 0.0973 ) );
    p += dot( p, p.yzx + 33.33 );
    return fract( ( p.xxy + p.yzz ) * p.zyx );
}

/**  Where a balloon floats: the middle of its mouth (the same function in the .frag).
 *
 * @param i  Its number. (in)
 *
 * @return
 *   The place, metres.
 *
 * Six columns and eight rows, scattered; the lane in the middle stays free for the camera.
 **/
vec3 berth( int i )
{
    vec3 h = dice( float( i ) + DICE ), s = sin( sceneTime * ( 0.05 + 0.05 * h ) + 6.2831853 * h.zxy );
    vec2 g = ( vec2( float( i % COLS ), float( i / COLS ) ) - vec2( 2.5, 0.0 ) ) * GRID;
    return vec3( g.x, 78.0 + 135.0 * h.y * h.y, g.y ) + SCATTER * ( h - 0.5 ) * vec3( 1.0, 0.0, 1.0 )
           + SWAY * s;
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
    clip.z = clip.w - 2.0;
    return clip;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount, stone = !sky && gl_VertexID >= meshVertexCount;
    int   id = gl_InstanceID;
    float t = sceneTime;

    vec3 eye, look;
    if ( viewP < 0.5 ) // through the flotilla
    {
        eye = vec3( 7.0 * sin( 0.043 * t ), 121.0 + 9.0 * sin( 0.037 * t + 0.5 ), -95.0 + 5.0 * t );
        look = vec3( 0.13 * sin( 0.030 * t + 0.6 ), -0.035, 1.0 );
    }
    else if ( viewP < 1.5 ) // over it, down to the fog
    {
        eye = vec3( -250.0 + 2.6 * t, 292.0 - 0.15 * t, -190.0 + 3.0 * t );
        look = vec3( 0.36 - 0.0008 * t, -0.32, 1.0 );
    }
    else if ( viewP < 2.5 ) // under one of them, round it
    {
        float a = 0.5 + 0.055 * t;
        vec3  c = berth( 8 );
        eye = c + vec3( -19.0 * sin( a ), -13.5 + 2.5 * sin( 0.05 * t ), -19.0 * cos( a ) );
        look = c + vec3( 0.0, 5.5, 0.0 ) - eye;
    }
    else // low over the fog, between the rocks
    {
        eye = vec3( -95.0 + 8.0 * sin( 0.040 * t ), 84.0 + 3.0 * sin( 0.05 * t ), -140.0 + 4.0 * t );
        look = vec3( 0.21 - 0.0004 * t, 0.10, 1.0 );
    }
    look = normalize( look );

    vec3 w, n = attrB.xyz, local;
    if ( stone )
    {
        local = attrA.xyz * ROCK_SIZE + ROCK_MID;
        vec4  s = STONE[min( id, ROCKS - 1 )];
        float c = cos( s.w ), q = sin( s.w );
        w = vec3( local.x * c + local.z * q, local.y, local.z * c - local.x * q ) * s.z + vec3( s.x, SINK, s.y );
        n = vec3( n.x * c + n.z * q, n.y, n.z * c - n.x * q );
        if ( id >= ROCKS )
            w = eye;
    }
    else
    {
        local = attrA.xyz * BALLOON_SIZE + BALLOON_MID;
        float a = 6.2831853 * dice( float( id ) + 5.1 ).x + 0.02 * t, c = cos( a ), q = sin( a );
        w = vec3( local.x * c + local.z * q, local.y, local.z * c - local.x * q ) + berth( id );
        n = vec3( n.x * c + n.z * q, n.y, n.z * c - n.x * q );
    }
    if ( sky )
    {
        w = eye + attrA.xyz * ( id == meshInstances - 1 ? 1.0 : 0.0 ); // one sky for all, the last to be drawn
        n = vec3( 0.0 );
        local = vec3( 0.0 );
    }
    gl_Position = project( w, eye, look );
    if ( sky )
        gl_Position.z = gl_Position.w * 0.999999;

    vUV = vec2( attrA.w, attrB.w );
    vNormal = n;
    vPos = w - eye;
    vLocal = local;
    vPart = sky ? 0 : stone ? 2
                            : 1;
    vId = id;
    vEye = eye;
}
