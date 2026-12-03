#version 330 core
/*****************************************************************************\
 *                              MosaicWave.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage companion to MosaicWave.frag -- see that file's header for this scene's description.
 *
 *  @author René Weller
 */
// MosaicWave.vert — a huge curved mosaic wall (100 x 30 tiles) showing the
// current image; flip waves sweep across it with the bar, kicks pop the
// tile under the wave.  Tiles flip around their vertical axis — the back
// side shows a hue-shifted variant.  attrA.xy = tile corner, attrA.w = tile.

in vec4 attrA; ///< Vertex attribute A (meaning per geometry kind, see the stage's header; e.g. position or u/v and an
               ///< index).
in vec4 attrB; ///< Vertex attribute B (meaning per geometry kind; e.g. normal or per-element seeds).

uniform mat4  projM;  ///< Projection matrix.
uniform float eyeOff; ///< Stereo eye offset (0 in mono).
uniform float time;   ///< Seconds since this activation, plus a rolled start (see sceneTime).

uniform float audioBarPhase; ///< Position within the current bar, 0..1.
uniform float audioKick;     ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell;    ///< Slow loudness envelope, 0..1 (seconds).

out vec2  vUV;    ///< Texture coordinate 0..1 over the screen (from the vertex stage).
out float vFlip;  ///< Flip (from the vertex stage).
out float vLight; ///< Light (from the vertex stage).

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float idx = attrA.w;
    float cx = mod( idx, 100.0 );    // column 0..99
    float cy = floor( idx / 100.0 ); // row    0..29

    // Wall: 120-degree arc of radius 34 around the camera.
    float ang = ( cx / 100.0 - 0.5 ) * 2.09; // +-60 deg
    float y = ( cy - 14.5 ) * 1.55;
    float R = 34.0;

    // Flip wave: travels across the columns once per bar (+ a slow drift so
    // quiet passages still shimmer).
    float wave_pos = fract( audioBarPhase + time * 0.02 );
    float dist = abs( cx / 100.0 - wave_pos );
    dist = min( dist, 1.0 - dist );
    // (03.12.2026: the frame follows the slow swell, V7d)
    float flip = 3.14159265 * exp( -dist * 9.0 )
                 * ( 0.55 + 0.45 * audioSwell + 0.6 * audioSwell );

    vec2 corner = ( attrA.xy - 0.5 ) * 1.45; // tile 1.45 x 1.45

    // Tile frame on the cylinder wall, flipped around its vertical axis.
    vec3 centre = vec3( sin( ang ) * R, y, cos( ang ) * R );
    vec3 tangent = vec3( cos( ang ), 0.0, -sin( ang ) ); // along the wall
    vec3 normal = -normalize( vec3( centre.x, 0.0, centre.z ) );
    vec3 right = tangent * cos( flip ) + normal * sin( flip );
    vec3 up = vec3( 0.0, 1.0, 0.0 );

    vec3 vp = centre + right * corner.x + up * corner.y;

    vp.x -= eyeOff;
    gl_Position = projM * vec4( vp.x, vp.y, -vp.z, 1.0 );
    gl_Position.x += eyeOff * 0.05 * gl_Position.w;

    // Tile shows its cell of the image spread over the whole wall.
    vUV = vec2( cx / 100.0 + attrA.x / 100.0, cy / 30.0 + attrA.y / 30.0 );
    vFlip = cos( flip );                     // <0 while showing the back
    vLight = 1.0 + 0.9 * exp( -dist * 9.0 ); // the wave carries light
}
