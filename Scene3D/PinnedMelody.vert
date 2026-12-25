#version 330 core
/*****************************************************************************\
 *                              PinnedMelody.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of PinnedMelody.frag: the camera's path, the turning of the barrel and its pinion, and the comb's teeth
 *  that the pins lift and let go (see there).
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
flat out int  vPart;   ///< 0 the case, 1 the barrel, 2 the works, 3 a tooth, 4 the pinion.
flat out vec3 vEye;    ///< The camera's place.

/// The builder's sizes (Tools/workshop/tune.py): the longest side of each model, and the middle of the works' box.
const float BARREL_SIZE = 62.4000;
const float WORKS_SIZE = 121.8997;                  ///< Longest side of the works' file.
const vec3  WORKS_MID = vec3( 0.0, 44.5498, -8.0 ); ///< Middle of its box.
const vec2  STOREY = vec2( 60.0, 100.0 );           ///< The storeys of the teeth and of the pinion.
const vec4  PINION = vec4( 25.9, 0.0, 13.75, 4.8 ); ///< Where the pinion stands; the wheel's teeth over its own.
const float TURN = 6.2831853;                       ///< A full turn.
const float TEETH = 48.0;                           ///< The comb's teeth, one unit apart.
const float STEPS = 96.0;                           ///< Steps of the tune round the barrel.
const float OFF = 0.060;                            ///< So far over the horizontal a pin lets go of its tooth, radians.
const vec3  COMB = vec3( -10.30, -19.5, -6.0 ); ///< Where the teeth end, where the shortest begins, the longest more.
/// The tune (Tools/workshop/tune.py, score()): for every tooth the steps that have a pin, as bits, twenty-four a
/// number.
const int TUNE[192] = int[192]( 0, 0, 0, 0, 0, 0, 266240, 0,
                                0, 65, 0, 65, 0, 0, 0, 0,
                                0, 266240, 0, 266240, 0, 0, 0, 0,
                                266240, 0, 2097152, 0, 0, 512, 0, 512,
                                0, 0, 65536, 0, 65, 2097168, 65, 2097168,
                                0, 0, 1064960, 0, 2097152, 65796, 0, 65601,
                                0, 0, 0, 0, 65536, 266240, 4259840, 4259840,
                                512, 0, 512, 0, 4259840, 1040, 8519680, 260,
                                16, 2080, 32784, 520, 0, 1064968, 0, 266753,
                                266305, 2129985, 799760, 533520, 0, 2101248, 262144, 262144,
                                532480, 4259970, 0, 2080, 262144, 64, 0, 8,
                                1065220, 8519680, 9584705, 2129920, 2130440, 35628, 2130050, 3166338,
                                2101761, 262665, 2101312, 64, 1040, 565248, 260, 4792320,
                                0, 262144, 0, 0, 13314080, 1048576, 520, 1170,
                                32776, 0, 513, 8519680, 0, 5058568, 0, 9617408,
                                9584770, 33938, 4795570, 2925, 68, 1049092, 8, 0,
                                8, 11980800, 2396673, 0, 1, 65600, 4096, 0,
                                1174, 8389193, 2340, 0, 64, 4194305, 65541, 0,
                                8388608, 0, 0, 4096, 2925, 8388608, 4608, 8388608,
                                1048576, 0, 294976, 4456448, 12582912, 0, 4, 0,
                                576, 0, 8454144, 1052672, 2396160, 0, 8, 4,
                                1048576, 0, 4194304, 14979073, 4460544, 0, 8650752, 1310720,
                                512, 0, 585, 66120, 65536, 0, 0, 0,
                                4096, 0, 4194304, 4, 32768, 0, 1048576, 72 );

/**  How far the barrel has turned, counted in steps of the tune (the same function in the .frag).
 *
 * @return
 *   The steps since a tooth's first pin let go of it.
 **/
float steps()
{
    return 24.0 + 1.5 * sceneTime + 14.0 * sceneAdvance;
}

/**  Is there a pin (the same function in the .frag)?
 *
 * @param j  The tooth, 0 the lowest. (in)
 * @param s  The step, any whole number. (in)
 *
 * @return
 *   1 a pin, 0 none.
 **/
float pin( int j, float s )
{
    int k = int( mod( s, STEPS ) + 0.5 );
    return float( ( TUNE[4 * j + k / 24] >> ( k % 24 ) ) & 1 );
}

/**  Turns a vector about the X axis so that what is in front comes up.
 *
 * @param v  The vector. (in)
 * @param a  The angle, radians. (in)
 *
 * @return
 *   The turned vector.
 **/
vec3 roll( vec3 v, float a )
{
    float c = cos( a ), s = sin( a );
    return vec3( v.x, v.y * c - v.z * s, v.z * c + v.y * s );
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
    bool  sky = gl_VertexID >= mesh2VertexCount, works = !sky && gl_VertexID >= meshVertexCount;
    float t = sceneTime, now = steps();
    vec3  eye, look;
    if ( viewP < 0.5 ) // along the comb, the barrel's pins before us
    {
        eye = vec3( -15.0 * cos( 0.032 * t ) - 7.0, 8.2 + 1.0 * sin( 0.047 * t ), -25.0 + 1.2 * sin( 0.039 * t ) );
        look = vec3( 0.62, -0.36, 0.72 );
    }
    else if ( viewP < 1.5 ) // over the barrel
    {
        eye = vec3( 14.0 * sin( 0.031 * t - 0.8 ), 23.0 + 1.5 * sin( 0.043 * t ), -17.0 );
        look = vec3( 0.16 * sin( 0.029 * t ), -0.95, 0.42 );
    }
    else if ( viewP < 2.5 ) // close over the tips of the teeth
    {
        eye = vec3( -11.0 - 15.0 * cos( 0.026 * t ), 2.5 + 0.35 * sin( 0.050 * t ), -13.6 + 0.3 * sin( 0.041 * t ) );
        look = vec3( 1.0, -0.21, 0.30 );
    }
    else // the whole of it
    {
        float a = -0.72 + 0.24 * sin( 0.030 * t );
        eye = vec3( 55.0 * sin( a ), 23.0 + 4.0 * sin( 0.037 * t ), -51.0 * cos( a ) - 4.0 );
        look = vec3( 0.0, -4.0, -6.0 ) - eye;
    }
    look = normalize( look );

    vec3 w, n = attrB.xyz;
    int  part = 1;
    if ( sky )
    {
        part = 0;
        w = eye + attrA.xyz;
        n = vec3( 0.0 );
    }
    else if ( works )
    {
        w = attrA.xyz * WORKS_SIZE + WORKS_MID;
        part = 2;
        if ( w.y > STOREY.y - 20.0 ) // the pinion runs the other way, faster
        {
            part = 4;
            w.y -= STOREY.y;
            float a = -PINION.w * ( now - 24.0 ) * TURN / STEPS;
            w = roll( w, mod( a + 0.157, TURN ) ) + PINION.xyz;
            n = roll( n, mod( a + 0.157, TURN ) );
        }
        else if ( w.y > STOREY.x - 20.0 ) // a tooth: its pin lifts it and lets go, it trembles and comes to rest
        {
            part = 3;
            w.y -= STOREY.x;
            int   j = clamp( int( floor( w.x + 0.5 * TEETH ) ), 0, int( TEETH ) - 1 );
            float back = COMB.y + COMB.z * ( 1.0 - float( j ) / ( TEETH - 1.0 ) );
            float last = floor( now ), f = now - last;
            float up = pin( j, last + 1.0 ) * 10.5 * max( sin( OFF + ( f - 1.0 ) * TURN / STEPS ), 0.0 );
            up += pin( j, last ) * 10.5 * sin( OFF ) * exp( -7.0 * f ) * cos( 18.0 * f );
            float s = clamp( ( w.z - back ) / ( COMB.x - back ), 0.0, 1.0 );
            w.y += up * s * s;
            n = normalize( n - vec3( 0.0, 0.0, 1.0 ) * n.y * up * 2.0 * s / ( COMB.x - back ) );
        }
    }
    else
    {
        float a = mod( ( now - 24.0 ) * TURN / STEPS + OFF, TURN );
        w = roll( attrA.xyz * BARREL_SIZE, a );
        n = roll( n, a );
    }
    gl_Position = project( w, eye, look );
    if ( sky )
        gl_Position.z = gl_Position.w * 0.999999;

    vUV = vec2( attrA.w, attrB.w );
    vNormal = n;
    vPos = w - eye;
    vPart = part;
    vEye = eye;
}
