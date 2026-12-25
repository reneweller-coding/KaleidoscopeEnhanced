#version 330 core
/*****************************************************************************\
 *                              KelpSanctum.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of KelpSanctum.frag: the camera's path, the three shoals on their way between the plants, and the swell
 *  that moves the kelp (see there).
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Position of the vertex (xyz) and its texture u (w).
in vec4 attrB; ///< Normal (xyz) and texture v (w).

uniform mat4  projM;            ///< Projection matrix.
uniform float eyeOff;           ///< Stereo eye offset (0 in mono).
uniform float sceneTime;        ///< Seconds since this activation (starts at 0).
uniform float sceneAdvance;     ///< The music's advance since this activation (never jumps, never runs backwards).
uniform float audioBarPhase;    ///< Position in the bar, 0..1 (a clock that never jumps).
uniform float audioAmbient;     ///< How calm the music is, 0..1 (1: a drone).
uniform int   meshInstances;    ///< Number of plants, and of thirds of a row of fish.
uniform int   meshVertexCount;  ///< Vertices of the first model.
uniform int   mesh2VertexCount; ///< First vertex of the sky shell (the second model's run ends here).

uniform float viewP; ///< Which of the scene's camera places (see the file description of the .frag).

out vec2       vUV;     ///< Material texture coordinate.
out vec3       vNormal; ///< Surface normal.
out vec3       vPos;    ///< Position relative to the camera, along the world's axes.
flat out int   vPart;   ///< 0 the water, 1 a fish, 2 a plant.
flat out float vId;     ///< A fish: how far back in its shoal, 0..1; a plant: its number.
flat out vec3  vEye;    ///< The camera's place.

/// The builder's sizes (Tools/workshop/kelp.py): the longest side of each model and the middle of its box.
const float ROW_SIZE = 18.6311;
const vec3  ROW_MID = vec3( -9.2000, 0.0150, 0.0 );       ///< Middle of the fishes' box, x mirrored as in the file.
const float KELP_SIZE = 36.1909;                          ///< Longest side of the plant.
const vec3  KELP_MID = vec3( -0.1118, 18.0201, -0.0110 ); ///< Middle of its box, x mirrored.
const float SLOT = 0.8;                                   ///< How far the fish stand apart in their file.
const int   ROW = 24;                                     ///< So many are in it.
const float SHOAL = 720.0;                                ///< Fish in a shoal.
const float FISH = 0.46;                                  ///< A fish's length, metres.
const float TURN = 6.2831853;                             ///< A full turn.
/// Where the plants stand: clear of the shoals' way and of the camera's.
const vec2 PLANT[90] = vec2[90](
    vec2( 45.7, -0.2 ), vec2( -14.0, -7.6 ), vec2( -26.4, 34.6 ), vec2( 0.6, 34.6 ), vec2( 15.8, -27.4 ),
    vec2( 9.0, -44.4 ), vec2( 20.3, -1.1 ), vec2( -40.1, -21.9 ), vec2( -20.6, 39.0 ), vec2( 17.9, 41.8 ),
    vec2( -35.4, -26.0 ), vec2( -36.8, 10.2 ), vec2( 30.7, 27.3 ), vec2( 5.8, 45.3 ), vec2( 27.3, 24.1 ),
    vec2( 13.0, -23.4 ), vec2( 36.4, 19.9 ), vec2( -20.5, 34.5 ), vec2( -23.4, -32.0 ), vec2( -7.9, -34.2 ),
    vec2( 45.0, 7.9 ), vec2( -11.3, 30.4 ), vec2( -4.2, 12.8 ), vec2( -19.8, 26.7 ), vec2( 12.3, -37.0 ),
    vec2( -20.8, -23.1 ), vec2( 43.6, -11.5 ), vec2( 23.2, -33.9 ), vec2( -31.8, 33.4 ), vec2( 19.8, 5.0 ),
    vec2( 18.2, 34.5 ), vec2( 36.3, -14.4 ), vec2( 21.5, 38.2 ), vec2( -39.2, -13.9 ), vec2( 42.7, 16.0 ),
    vec2( 10.1, -40.7 ), vec2( -26.6, 21.9 ), vec2( -25.1, 4.1 ), vec2( -44.7, 0.3 ), vec2( 14.0, 37.4 ),
    vec2( -38.2, 6.7 ), vec2( 0.2, -32.7 ), vec2( -20.6, 0.3 ), vec2( 10.0, 44.3 ), vec2( 11.2, 17.6 ),
    vec2( 31.7, 32.1 ), vec2( -28.2, -10.0 ), vec2( 1.8, 42.7 ), vec2( 4.1, -43.2 ), vec2( 41.3, -7.0 ),
    vec2( 14.8, 20.8 ), vec2( -21.0, 22.8 ), vec2( -30.7, 3.8 ), vec2( 32.0, -13.5 ), vec2( 0.7, 38.8 ),
    vec2( -13.0, -24.2 ), vec2( 8.9, 36.9 ), vec2( 19.1, -5.6 ), vec2( 18.4, 17.3 ), vec2( 2.5, -35.6 ),
    vec2( -3.5, 29.0 ), vec2( 7.1, 18.9 ), vec2( -39.3, 23.6 ), vec2( 38.1, 15.4 ), vec2( 18.2, -10.3 ),
    vec2( 4.1, -30.7 ), vec2( 20.2, -14.7 ), vec2( -28.2, -30.2 ), vec2( 20.6, -40.0 ), vec2( 30.4, 16.5 ),
    vec2( -3.5, 16.9 ), vec2( -13.9, -36.2 ), vec2( -38.8, -0.6 ), vec2( -22.4, 11.4 ), vec2( 46.5, 3.8 ),
    vec2( -15.9, 36.6 ), vec2( -33.5, 19.7 ), vec2( -37.9, 20.1 ), vec2( -38.9, -7.2 ), vec2( 0.2, -25.9 ),
    vec2( -4.6, -18.4 ), vec2( 23.0, -29.1 ), vec2( -33.8, -7.5 ), vec2( -19.4, 30.5 ), vec2( -16.3, -29.6 ),
    vec2( 0.2, 17.7 ), vec2( -8.3, 39.9 ), vec2( -15.1, 22.1 ), vec2( 14.9, -32.7 ), vec2( 7.2, -37.7 ) );

/**  The way the shoals swim: a closed loop between the plants (the same function in the .frag).
 *
 * @param u  How far along it, radians. (in)
 *
 * @return
 *   The place.
 **/
vec3 way( float u )
{
    return vec3( 15.0 * sin( u ) + 4.0 * sin( 2.0 * u ), 15.0 + 5.0 * sin( u + 1.0 ) + 1.5 * sin( 3.0 * u ),
                 13.0 * cos( u ) - 4.0 * cos( 2.0 * u ) );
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

/**  The turn that runs through a shoal on every beat, from its head to its tail.
 *
 * @param s  How far along the shoal, -1 the tail .. 1 the head. (in)
 *
 * @return
 *   How far a fish there leans over, 0..1.
 *
 * Two clocks side by side: the beat, and over a drone, whose bar stands still, seven seconds.
 **/
float lean( float s )
{
    vec2 p = fract( vec2( 4.0 * audioBarPhase, sceneTime / 7.0 ) ), e = ( vec2( s ) - 1.7 + 3.4 * p ) / 0.24;
    vec2 on = exp( -e * e );
    return mix( on.x, on.y, clamp( audioAmbient, 0.0, 1.0 ) );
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
    bool  sky = gl_VertexID >= mesh2VertexCount, plant = !sky && gl_VertexID >= meshVertexCount;
    float t = sceneTime, at = 0.10 * t;
    vec3  eye, aim;
    if ( viewP < 0.5 ) // beside a shoal, inside its loop
    {
        eye = way( at + 0.55 ) * vec3( 0.60, 0.90, 0.60 );
        aim = way( at - 0.05 );
    }
    else if ( viewP < 1.5 ) // from the bottom up to the light
    {
        eye = vec3( 3.0 * sin( 0.05 * t ), 3.4, 3.0 * cos( 0.05 * t ) );
        aim = way( at + 0.2 ) * vec3( 0.75, 1.0, 0.75 ) + vec3( 0.0, 5.0, 0.0 );
    }
    else if ( viewP < 2.5 ) // before a shoal that follows
    {
        eye = way( at + 0.98 ) + vec3( 0.0, 0.9, 0.0 );
        aim = way( at + 0.20 );
    }
    else // from outside, the whole loop
    {
        eye = vec3( 23.0 * sin( 0.4 + 0.021 * t ), 13.0 + 2.0 * sin( 0.04 * t ), 23.0 * cos( 0.4 + 0.021 * t ) );
        aim = vec3( 0.0, 17.0, 0.0 );
    }
    vec3 look = normalize( aim - eye );

    vec3  w, n = attrB.xyz;
    int   part = 1;
    float id = 0.0;
    if ( sky )
    {
        part = 0;
        // one water for all, the last to be drawn
        w = eye + attrA.xyz * ( gl_InstanceID == meshInstances - 1 ? 1.0 : 0.0 );
        n = vec3( 0.0 );
    }
    else if ( plant )
    {
        part = 2;
        id = float( gl_InstanceID );
        float a = 2.4 * id;
        vec3  q = attrA.xyz * KELP_SIZE + KELP_MID;
        float h = q.y / 36.0, out_ = length( q.xz );
        // the blades flutter, the more the longer; the stem gives way to the swell, the more the higher
        q += vec3( sin( 0.9 * t + 1.3 * q.y + 2.0 * q.x + a ), 0.6 * sin( 1.1 * t + 0.9 * q.y + 3.0 * out_ + a ),
                   cos( 0.8 * t + 1.1 * q.y + 2.0 * q.z + a ) )
             * 0.16 * out_;
        q = spin( q, a );
        n = spin( n, a );
        q.xz += h * h
                * ( vec2( 2.4, 1.0 ) * sin( 0.31 * t - 0.05 * PLANT[gl_InstanceID % 90].x + 0.2 * sin( a ) )
                    + vec2( 0.5, -0.4 ) * sin( 0.55 * t + 5.0 * h + a ) );
        w = q * vec3( 1.0, 0.92 + 0.10 * fract( 0.618 * id ), 1.0 ) + vec3( PLANT[gl_InstanceID % 90], 0.0 ).xzy;
    }
    else
    {
        vec3  q = attrA.xyz * ROW_SIZE + ROW_MID;
        int   slot = clamp( int( floor( -q.x / SLOT + 0.5 ) ), 0, ROW - 1 );
        float k = float( ( gl_InstanceID / 3 ) * ROW + slot ), own = fract( 0.7548777 * k );
        q.x += SLOT * float( slot );
        // its place in the shoal: evenly strewn through a long drop, which turns slowly about its own line
        float s = 2.0 * fract( 0.6180340 * k + 0.31 ) - 1.0,
              wide = sqrt( max( 1.0 - s * s, 0.0 ) ) * ( 1.0 + 0.35 * s );
        float a = 2.399963 * k + 0.16 * t + 0.35 * sceneAdvance + 1.2 * s;
        float r = sqrt( own ) * wide * ( 1.0 + 0.16 * sin( 0.21 * t + 3.0 * s ) );
        vec2  off = vec2( 1.9 * cos( a ), 2.6 * sin( a ) ) * r;
        off += 0.12 * vec2( sin( 0.7 * t + 9.0 * own ), cos( 0.6 * t + 17.0 * own ) );
        float u = at + 2.0943951 * float( gl_InstanceID % 3 ) + 0.60 * s + 0.012 * sin( 0.5 * t + 23.0 * own );
        vec3  c = way( u ), f = normalize( way( u + 0.01 ) - way( u - 0.01 ) );
        vec3  right = normalize( cross( vec3( 0.0, 1.0, 0.0 ), f ) ), top = cross( f, right );
        // it swims: a wave runs down its body, and on the beat it leans over, so that its flank catches the light
        float beat = 9.0 * t * ( 0.85 + 0.3 * own ) + 16.0 * sceneAdvance + 40.0 * own, back = 0.5 - q.z;
        float bend = 0.016 + 0.085 * back * back;
        q.x += bend * sin( 5.5 * back - beat );
        n.z += n.x * ( 5.5 * bend * cos( 5.5 * back - beat ) + 0.17 * back * sin( 5.5 * back - beat ) );
        float roll = 0.25 * sin( 0.45 * t + 31.0 * own ) + 1.15 * lean( s ), cr = cos( roll ), sr = sin( roll );
        q.xy = vec2( q.x * cr + q.y * sr, q.y * cr - q.x * sr );
        n.xy = vec2( n.x * cr + n.y * sr, n.y * cr - n.x * sr );
        q *= FISH * ( 0.86 + 0.28 * fract( 5.3 * own ) );
        w = c + right * ( off.x + q.x ) + top * ( off.y + q.y ) + f * q.z;
        n = right * n.x + top * n.y + f * n.z;
        id = 0.5 - 0.5 * s;
    }
    gl_Position = project( w, eye, look );
    if ( sky )
        gl_Position.z = gl_Position.w * 0.999999;

    vUV = vec2( attrA.w, attrB.w );
    vNormal = n;
    vPos = w - eye;
    vPart = part;
    vId = id;
    vEye = eye;
}
