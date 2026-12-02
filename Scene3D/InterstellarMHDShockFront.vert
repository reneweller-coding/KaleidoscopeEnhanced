#version 330 core
/*****************************************************************************\
 *                              InterstellarMHDShockFront.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage companion to InterstellarMHDShockFront.frag -- see that file's header for this scene's description.
 *
 *  @author René Weller
 */

in vec4 attrA; ///< xy = UV [0,1], z = 0, w = cell index
in vec4 attrB; ///< 4 seeds in [0,1)

out vec2  vUV;     ///< Texture coordinate 0..1 over the screen (from the vertex stage).
out vec3  vNormal; ///< Surface normal (from the vertex stage).
out vec3  vCol;    ///< Colour (from the vertex stage).
out float vShock;  ///< Shock (from the vertex stage).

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

uniform float shockCurvP; ///< Shock curv knob, 0.2..0.8.
uniform float mhdWaveP;   ///< Mhd wave knob, 4..16.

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
    vec2 uv = attrA.xy * 2.0 - 1.0;
    vUV = attrA.xy;

    float t = time * 0.35 + audioAdvance * 0.3;

    // Parabolic bow shock surface: z = a * (x^2 + y^2)
    float curv = ( shockCurvP > 0.01 ? shockCurvP : 0.45 );
    float r2 = dot( uv, uv );
    float z_bow = -r2 * curv * 2.5;

    // Magnetohydrodynamic Kelvin-Helmholtz ripples
    float mhd_freq = ( mhdWaveP > 0.01 ? mhdWaveP : 8.0 );
    float ripple = sin( uv.x * mhd_freq + t * 2.5 ) * cos( uv.y * mhd_freq - t * 2.0 ) * 0.12;
    ripple *= ( 1.0 + 0.5 * audioSwell );

    vec3 world_pos = vec3( uv.x * 2.8, uv.y * 2.8, z_bow + ripple );

    // Surface normal
    vec3 n = normalize( vec3( uv.x * curv * 5.0, uv.y * curv * 5.0, 1.0 ) );
    vNormal = n;

    // Shock compression intensity
    float shock_intensity = exp( -abs( r2 - 0.45 ) * 6.0 ) * ( 1.0 + 2.0 * audioKick );
    vShock = shock_intensity;

    vCol = imgPalette( fract( r2 * 0.3 + uv.x * 0.2 + audioCentroid ) );

    // Camera Transform (V3)
    vec3 vp = world_pos;
    vp.z += 4.5;
    vp.x -= eyeOff;

    // Slight tilt
    float tilt = 0.35;
    float c = cos( tilt ), s = sin( tilt );
    vp = vec3( vp.x, vp.y * c - vp.z * s, vp.y * s + vp.z * c );

    gl_Position = projM * vec4( vp.x, vp.y, -vp.z, 1.0 );
    gl_Position.x += eyeOff * 0.045 * gl_Position.w;
}
