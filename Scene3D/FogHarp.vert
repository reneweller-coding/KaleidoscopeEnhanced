#version 330 core
/*****************************************************************************\
 *                                FogHarp.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of FogHarp.frag: the camera's path, the bays of the bridge in their row, its towers, and the cable bent
 *  into its curve (see there).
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
uniform int   meshInstances;    ///< Number of bays.

uniform float viewP; ///< Which of the scene's camera places (see the file description of the .frag).

out vec2          vUV;     ///< Material texture coordinate.
centroid out vec3 vNormal; ///< Surface normal, where the triangle covers the pixel: beyond its edge it points anywhere.
out vec3          vPos;    ///< Position relative to the camera, along the world's axes.
flat out int      vPart;   ///< 0 the sky, 1 a tower, 2 the deck, 3 the cable.
flat out vec3     vEye;    ///< The camera's place.

/// The builder's sizes (Tools/workshop/bridge.py): the longest side of each model and the height of its box's middle.
const vec2  TOWER = vec2( 178.6100, 11.3050 );
const vec2  DECK = vec2( 38.5750, 11.3125 ); ///< The same of a bay of the deck.
const float LIFT = 30.0;                     ///< How high the cable's piece lies in the bay's file, metres.
const int   TOWERS = 6;                      ///< So many towers are drawn.
const int   BACK = 5;                        ///< So many bays lie behind the camera.
const float PLANE = 14.5;                    ///< The cables hang this far off the bridge's middle, metres.
const float SPAN = 480.0;                    ///< From tower to tower, metres.
const float BAY = 24.0;                      ///< Length of a bay of the deck, metres.
const vec2  CURVE = vec2( 5.0, 84.6 );       ///< The cable over the roadway: at its lowest, how much higher it ends.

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
    bool  sky = gl_VertexID >= mesh2VertexCount, deck = !sky && gl_VertexID >= meshVertexCount;
    int   id = gl_InstanceID;
    float t = sceneTime;

    // the camera travels along the bridge, which has no end
    vec3 eye, look;
    if ( viewP < 0.5 ) // beside it, over the roadway
    {
        eye = vec3( -52.0 + 11.0 * sin( 0.045 * t ), 25.0 + 7.0 * sin( 0.037 * t + 0.6 ), 70.0 + 8.0 * t );
        look = vec3( 0.46 + 0.07 * sin( 0.031 * t ), 0.030, 1.0 );
    }
    else if ( viewP < 1.5 ) // over the roadway, between the strings
    {
        eye = vec3( 2.2 * sin( 0.050 * t ), 12.5 + 1.2 * sin( 0.043 * t ), 150.0 + 13.0 * t );
        look = vec3( 0.05 * sin( 0.037 * t + 1.0 ), 0.085, 1.0 );
    }
    else if ( viewP < 2.5 ) // high above, past the towers' heads
    {
        eye = vec3( 88.0 + 10.0 * sin( 0.040 * t ), 128.0 + 8.0 * sin( 0.033 * t ), -60.0 + 7.0 * t );
        look = vec3( -0.27, -0.27, 1.0 );
    }
    else // low over the fog, up at the harp
    {
        eye = vec3( 58.0 + 6.0 * sin( 0.042 * t ), -5.0 + 2.0 * sin( 0.05 * t ), 100.0 + 6.0 * t );
        look = vec3( -0.42 + 0.05 * sin( 0.035 * t ), 0.235, 1.0 );
    }
    look = normalize( look );

    vec3 w, n = attrB.xyz;
    int  part = deck ? 2 : 1;
    if ( deck )
    {
        w = attrA.xyz * DECK.x + vec3( 0.0, DECK.y, 0.0 );
        w.z += ( float( id - BACK ) + floor( eye.z / BAY ) + 0.5 ) * BAY;
        if ( w.y > LIFT - 2.0 ) // the cable's piece: up into the curve
        {
            float u = 2.0 * abs( fract( w.z / SPAN ) - 0.5 );
            w.y += CURVE.x + CURVE.y * u * u - LIFT;
            part = 3;
        }
    }
    else
    {
        w = attrA.xyz * TOWER.x + vec3( 0.0, TOWER.y, 0.0 );
        w.z += ( float( id ) + floor( eye.z / SPAN ) ) * SPAN;
        if ( id >= TOWERS )
            w = eye;
    }
    if ( sky )
    {
        part = 0;
        w = eye + attrA.xyz * ( id == meshInstances - 1 ? 1.0 : 0.0 ); // one sky for all, the last to be drawn
        n = vec3( 0.0 );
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
