#version 330 core
/*****************************************************************************\
 *                              SpectrumCity.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage companion to SpectrumCity.frag -- see that file's header for this scene's description.
 *
 *  @author René Weller
 */
// SpectrumCity.vert — place the city and rebuild each face's normal from the
// face index the generator packed in (box faces are axis-aligned, so an index
// is exact and leaves two floats free for the window pattern).

in vec4 attrA; ///< xyz = world position, w = u along the facade
in vec4 attrB; ///< x = face index, y = height above ground, z = lot hash, w = band energy

out vec3  vWorld;  ///< World position (from the vertex stage).
out vec3  vNormal; ///< Surface normal (from the vertex stage).
out float vFaceU;  ///< Face u (from the vertex stage).
out float vUp;     ///< Up (from the vertex stage).
// (flat since 04.12.2026: interpolated, the lot hash came out a hair different on every pixel, and the window hash
// of it -- times 43758 -- turned each window into noise that changed every frame: 69 frames of a blinking tile on
// the bench with the event piece)
flat out float vLot;    ///< Lot (from the vertex stage, one value per building).
flat out float vEnergy; ///< Energy (from the vertex stage, one value per building).
out float      vDist;   ///< Distance (from the vertex stage).

uniform mat4  projM;        ///< Projection matrix.
uniform float eyeOff;       ///< Stereo eye offset (0 in mono).
uniform float audioAdvance; ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                            ///< backwards).
uniform float audioLevel;   ///< Overall loudness, 0..1.
uniform float audioSwell;   ///< Slow loudness envelope, 0..1 (seconds).

uniform float camHP; ///< Camera height knob, 0..1.

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec3 p = attrA.xyz;

    int  f = int( attrB.x + 0.5 );
    vec3 n = vec3( 0.0, 1.0, 0.0 );
    if ( f == 0 )
        n = vec3( 1.0, 0.0, 0.0 );
    else if ( f == 1 )
        n = vec3( -1.0, 0.0, 0.0 );
    else if ( f == 2 )
        n = vec3( 0.0, 0.0, 1.0 );
    else if ( f == 3 )
        n = vec3( 0.0, 0.0, -1.0 );

    // A slow lateral drift down the avenue instead of a fixed viewpoint.
    float sway = 9.0 * sin( audioAdvance * 0.05 );

    vec3 vp = vec3( p.x - sway - eyeOff,
                    p.y - camHP - 3.0 * clamp( audioSwell, 0.0, 1.0 ), // the eye rises with the swell (on the
                                                                       // level the camera followed the loudness)
                    p.z );

    vWorld = p;
    vNormal = n;
    vFaceU = attrA.w;
    vUp = attrB.y;
    vLot = attrB.z;
    vEnergy = attrB.w;
    vDist = p.z;

    gl_Position = projM * vec4( vp.x, vp.y, -vp.z, 1.0 );
    gl_Position.x += eyeOff * 0.045 * gl_Position.w;
}
