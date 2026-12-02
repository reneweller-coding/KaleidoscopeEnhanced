#version 330 core
/*****************************************************************************\
 *                              GrapheneGyroidTriplyPeriodicMinimalSurface.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage companion to GrapheneGyroidTriplyPeriodicMinimalSurface.frag -- see that file's header for this
 *  scene's description.
 *
 *  @author René Weller
 */

in vec4 attrA; ///< xy = Cell UV [0,1], z = 0, w = Cell index
in vec4 attrB; ///< 4 seeds in [0,1)

out vec2  vUV;          ///< Texture coordinate 0..1 over the screen (from the vertex stage).
out vec3  vNormal;      ///< Surface normal (from the vertex stage).
out vec3  vCol;         ///< Colour (from the vertex stage).
out float vGyroidAngle; ///< Gyroid angle (from the vertex stage).

uniform mat4  projM;  ///< Projection matrix.
uniform float eyeOff; ///< Stereo eye offset (0 in mono).
uniform float time;   ///< Seconds since this activation, plus a rolled start (see sceneTime).

uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioCentroid;  ///< Spectral centroid (brightness of the sound), 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float gyroidPitchP; ///< Gyroid pitch knob, 2..6.
uniform float gyroidAmpP;   ///< Gyroid amp knob, 0.4..1.8.

/**  The photo at a coordinate: the cross-fade of tex0 and tex1.
 *
 * @param uv  Coordinate in the photo, 0..1. (in)
 *
 * @return
 *   The cross-faded photo colour (RGB).
 **/
vec3 img( vec2 uv )
{
    return ( interpolation * texture( tex0, uv ) + ( 1.0 - interpolation ) * texture( tex1, uv ) ).rgb;
}

/**  The house palette: a colour of the photo on an arc that turns with the music's hue.
 *
 * @param t  Position on the palette arc, 0..1 for one turn. (in)
 *
 * @return
 *   The palette colour (RGB).
 **/
vec3 imgPalette( float t )
{
    float ang = audioChromaHue + audioAdvance * 0.04 + t * 6.2831853;
    float rad = 0.16 + 0.08 * sin( audioAdvance * 0.013 );
    // the photo at a coarse mip (~64 texels): the point drifts with the key, and at full detail every fine line it
    // crossed flashed the palette for a few frames (the jump screening of 02.12.2026)
    vec2  puv = clamp( vec2( 0.5 ) + rad * vec2( cos( ang ), sin( ang ) ), 0.0, 1.0 );
    vec3 col = ( interpolation * textureLod( tex0, puv, 4.0 ) + ( 1.0 - interpolation ) * textureLod( tex1, puv, 4.0 ) )
                   .rgb;
    float g = dot( col, vec3( 0.333 ) );
    return mix( vec3( g ), col, 0.55 + 0.45 * audioValence );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    // Remap grid UV [0,1] to centered [-1,1] domain
    vec2 uv = attrA.xy * 2.0 - 1.0;
    vUV = attrA.xy;

    float t = time * 0.35 + audioAdvance * 0.3;

    // Triply Periodic Minimal Surface (TPMS) Gyroid nodal approximation:
    // f(x,y,z) = sin(x)*cos(y) + sin(y)*cos(z) + sin(z)*cos(x) = 0
    float k_pitch = ( gyroidPitchP > 0.01 ? gyroidPitchP : 3.5 );
    vec2  p = uv * 3.14159265 * k_pitch;

    float z_g = sin( p.x ) * cos( p.y + t ) + cos( p.x - t ) * sin( p.y );
    float g_amp = ( gyroidAmpP > 0.01 ? gyroidAmpP : 0.6 ) * ( 0.85 + 0.35 * audioSwell );

    vGyroidAngle = z_g;

    vec3 world_pos = vec3( uv.x * 2.5, uv.y * 2.5, z_g * g_amp );

    // Gradient normal of gyroid
    float d_zdx = cos( p.x ) * cos( p.y + t ) - sin( p.x - t ) * sin( p.y );
    float d_zdy = -sin( p.x ) * sin( p.y + t ) + cos( p.x - t ) * cos( p.y );
    vNormal = normalize( vec3( -d_zdx * g_amp, -d_zdy * g_amp, 1.0 ) );

    vCol = imgPalette( fract( z_g * 0.3 + length( uv ) * 0.2 + audioCentroid ) );

    // Camera Transform (V3)
    // Tilt FIRST, then push away.  The old order rotated the already-pushed
    // plate about the CAMERA, which dropped the plate's centre by D*sin(tilt)
    // and left it sitting in the lower half of the frame with black above.
    // Tilting about the plate's own centre keeps it on the view axis, and at
    // this distance it then fills the frame (reported: "bildschirmfuellender").
    vec3  vp = world_pos;
    float tilt = 0.55;
    float c = cos( tilt ), s = sin( tilt );
    vp = vec3( vp.x, vp.y * c - vp.z * s, vp.y * s + vp.z * c );
    vp.z += 4.0;
    vp.x -= eyeOff;

    gl_Position = projM * vec4( vp.x, vp.y, -vp.z, 1.0 );
    gl_Position.x += eyeOff * 0.045 * gl_Position.w;
}
