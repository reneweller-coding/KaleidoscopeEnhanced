#version 330 core
/*****************************************************************************\
 *                              WindHarvest.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of WindHarvest.frag: the camera's path, where the turbines stand and how far each rotor has turned (see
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
uniform int   meshInstances;    ///< Number of turbines.

uniform float viewP; ///< Which of the scene's camera places (see the file description of the .frag).
uniform float windP; ///< Where the wind comes from, radians: 0 the rotors look away from the camera, pi at it.
uniform float seaP;  ///< 0 a sea of fog, 1 open water.

out vec2          vUV;     ///< Material texture coordinate.
centroid out vec3 vNormal; ///< Surface normal, where the triangle covers the pixel: beyond its edge it points anywhere.
out vec3          vPos;    ///< Position relative to the camera, along the world's axes.
out vec3          vLocal;  ///< Position in the model's own frame, metres.
flat out int      vPart;   ///< 0 the sky, 1 a tower with its nacelle, 2 a rotor.
flat out int      vId;     ///< The turbine's number.
flat out vec3     vEye;    ///< The camera's place.

/// The builder's sizes (Tools/workshop/machines.py): the longest side of each model and the middle of its box.
const float TOWER_SIZE = 169.6429;
const vec3  TOWER_MID = vec3( -0.7134, 60.8214, -2.4 );  ///< Middle of the tower's box, x mirrored as in the file.
const float ROTOR_SIZE = 129.9538;                       ///< Longest side of the rotor.
const vec3  ROTOR_MID = vec3( -0.009, 18.7206, 1.3023 ); ///< Middle of the rotor's box, measured from the hub.
const float HUB = 140.0;                                 ///< Height of the hub over the tower's foot.
const float REACH = 6.2;                                 ///< The hub's distance before the tower's axis.
const float TILT = 0.070;                                ///< The shaft's tilt, radians.
const float DEEP = 12.0;                                 ///< Below this height the fog hides a tower, metres.

const int  COLS = 8;                             ///< Turbines in a row.
const vec2 GRID = vec2( 260.0, 330.0 );          ///< Distance of the turbines across and along, metres.
const vec2 FIRST = vec2( -3.5, -0.6 );           ///< Place of the first one, in steps of the grid.
const vec3 SCATTER = vec3( 44.0, 22.0, 120.0 );  ///< How far they stand from it, and how the ground rises and falls.
const vec4 SPIN = vec4( 0.25, 2.6, 0.92, 0.16 ); ///< A rotor's pace (rad/s), the music's share, and their spread.
const vec2 DICE = vec2( 3.7, 61.3 );             ///< Where chance starts: for the places, for the rotors.

/**  Projects a world position through a camera that looks from an eye towards a target.
 *
 * @param w     The position (world). (in)
 * @param eye   The camera's place. (in)
 * @param look  The direction it looks in (unit). (in)
 * @param up    Which way is up for it. (in)
 *
 * @return
 *   The clip-space position.  Its depth is that of a projection without a far plane: the farm runs on for more than
 *   the engine's 220 units, and what lies behind stays behind.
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
    clip.z = clip.w - 4.0; // the near plane lies at 2 m: far away the depth still tells a blade's two sides apart
    return clip;
}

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

/**  Where a turbine stands: the foot of its tower (the same function in the .frag).
 *
 * @param i  Its number. (in)
 *
 * @return
 *   The place, metres.
 **/
vec3 foot( int i )
{
    vec3 h = dice( float( i ) + DICE.x ) - 0.5;
    vec2 g = ( vec2( float( i % COLS ), float( i / COLS ) ) + FIRST ) * GRID;
    return vec3( g.x, 0.0, g.y ) + SCATTER * h * vec3( 1.0, seaP > 0.5 ? 0.0 : 1.0, 1.0 ); // the sea is level
}

/**  How far a rotor has turned (the same function in the .frag).
 *
 * @param i  The turbine's number. (in)
 *
 * @return
 *   The angle, radians.
 **/
float spun( int i )
{
    vec3 h = dice( float( i ) + DICE.y );
    return 6.2831853 * h.x + ( SPIN.z + SPIN.w * h.y ) * ( SPIN.x * sceneTime + SPIN.y * sceneAdvance );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount, blades = !sky && gl_VertexID >= meshVertexCount;
    int   id = gl_InstanceID;
    float t = sceneTime;
    vec3  up = vec3( 0.0, 1.0, 0.0 ), at = foot( id );
    vec3  ax = vec3( sin( windP ), 0.0, cos( windP ) ), side = vec3( ax.z, 0.0, -ax.x ); // from where the wind blows

    // the camera
    vec3 eye, look;
    if ( viewP < 0.5 ) // along the lane between two columns
    {
        eye = vec3( -8.0 + 7.0 * sin( 0.041 * t ), 121.0 + 5.0 * sin( 0.029 * t + 0.7 ), -20.0 + 4.4 * t );
        look = vec3( sin( 0.10 + 0.05 * sin( 0.033 * t ) ), -0.030, 1.0 );
    }
    else if ( viewP < 1.5 ) // over the farm
    {
        eye = vec3( -420.0 + 3.2 * t, 268.0 + 62.0 * exp( -t / 170.0 ), -330.0 + 2.2 * t ); // never down to the blades
        look = vec3( 0.42 - 0.0006 * t, -0.235, 1.0 );
    }
    else if ( viewP < 2.5 ) // low over the fog, up at the blades
    {
        float b = 0.27 + 0.0032 * t, far = 76.0 + 26.0 * exp( -t / 40.0 );
        vec3  hub = foot( 12 ) + up * HUB;
        eye = hub - vec3( far * sin( b ), 64.0 - 0.05 * t, far * cos( b ) );
        look = vec3( sin( b + 0.09 ), 0.430, cos( b + 0.09 ) );
    }
    else // on a nacelle's back, through its blades
    {
        vec3 hub = foot( 11 ) + up * HUB + ax * REACH;
        eye = hub - ax * ( 20.5 + 0.10 * t ) + up * ( 6.6 + 0.055 * t ) + side * ( 2.6 + 0.02 * t );
        look = ax - 0.150 * up - side * 0.055;
    }
    look = normalize( look );

    vec3 w, n, local;
    if ( blades )
    {
        local = attrA.xyz * ROTOR_SIZE + ROTOR_MID;
        float a = spun( id ), c = cos( a ), s = sin( a );
        vec3  q = vec3( local.x * c - local.y * s, local.x * s + local.y * c, local.z );
        vec3  m = vec3( attrB.x * c - attrB.y * s, attrB.x * s + attrB.y * c, attrB.z );
        vec3  shaft = ax * cos( TILT ) + up * sin( TILT ), rise = up * cos( TILT ) - ax * sin( TILT );
        w = at + up * HUB + ax * REACH + side * q.x + rise * q.y + shaft * q.z;
        n = side * m.x + rise * m.y + shaft * m.z;
    }
    else
    {
        local = attrA.xyz * TOWER_SIZE + TOWER_MID;
        if ( seaP < 0.5 && local.y < DEEP )
            local = vec3( 0.0, DEEP, 0.0 ); // the foundation lies under the fog: its triangles shrink to nothing
        // far away what stands on the roof sinks into it: rails and cooler are smaller than a pixel there
        local.y = mix( local.y, min( local.y, HUB + 2.3 ), smoothstep( 600.0, 900.0, length( at - eye ) ) );
        w = at + side * local.x + up * local.y + ax * local.z;
        n = side * attrB.x + up * attrB.y + ax * attrB.z;
    }
    if ( sky )
    {
        w = eye + attrA.xyz * ( id == meshInstances - 1 ? 1.0 : 0.0 ); // one sky for all, the last to be drawn
        n = vec3( 0.0 );
        local = vec3( 0.0 );
    }
    gl_Position = project( w, eye, look, up );
    if ( sky )
        gl_Position.z = gl_Position.w * 0.999999;

    vUV = vec2( attrA.w, attrB.w );
    vNormal = n;
    vPos = w - eye;
    vLocal = local;
    vPart = sky ? 0 : blades ? 2
                             : 1;
    vId = id;
    vEye = eye;
}
