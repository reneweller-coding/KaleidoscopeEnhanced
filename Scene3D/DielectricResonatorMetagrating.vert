#version 330 core
/*****************************************************************************\
 *                              DielectricResonatorMetagrating.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage companion to DielectricResonatorMetagrating.frag -- see that file's header for this scene's
 *  description.
 *
 *  @author René Weller
 */

in vec4 attrA; ///< xy = Quad local UV [0,1], z = 0, w = Quad index
in vec4 attrB; ///< 4 seeds in [0,1)

out vec2  vUV;           ///< Texture coordinate 0..1 over the screen (from the vertex stage).
out vec3  vNormal;       ///< Surface normal (from the vertex stage).
out vec3  vCol;          ///< Colour (from the vertex stage).
out float vMieResonance; ///< Mie resonance (from the vertex stage).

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

uniform float gratingPitchP; ///< Grating pitch knob, 0.1..0.3.
uniform float pillarHeightP; ///< Pillar height knob, 0.1..0.4.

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
    // Remap quad UV [0,1] to centered [-1,1] domain
    vec2 local_uv = attrA.xy * 2.0 - 1.0;
    vUV = attrA.xy;
    float q_index = attrA.w;

    float t = time * 0.35 + audioAdvance * 0.3;

    // 16x16 2D array of high-index silicon dielectric resonant nanopillars
    float nx = 16.0;
    float ix = mod( q_index, nx );
    float iy = floor( q_index / nx );

    float pitch = ( gratingPitchP > 0.001 ? gratingPitchP : 0.18 );
    vec2  pillar_center = vec2( ( ix - 7.5 ) * pitch, ( iy - 7.5 ) * pitch );

    // Dielectric Mie electric/magnetic dipole resonance: height modulation
    float mie_phase = pillar_center.x * 4.0 + pillar_center.y * 3.0 - t * 2.5;
    float mie_res = sin( mie_phase ) * 0.5 + 0.5;
    vMieResonance = mie_res;

    float h_scale = ( pillarHeightP > 0.001 ? pillarHeightP : 0.25 ) * ( 0.8 + 0.4 * audioSwell );
    float pillar_z = ( mie_res * 0.6 ) * h_scale;

    // Quad face size
    float quad_size = pitch * 0.42;
    vec3  world_pos = vec3( pillar_center + local_uv * quad_size, pillar_z );
    world_pos.x *= 2.3; // the grating recorded as a narrow tower in 80% black

    vNormal = normalize( vec3( 0.0, 0.0, 1.0 ) );
    vCol = imgPalette( fract( q_index * 0.0039 + mie_res * 0.3 + audioCentroid ) );

    // Camera Transform (V3)
    vec3 vp = world_pos;
    vp.z += 3.6;
    vp.x -= eyeOff;

    // Isometric camera tilt
    float tilt = 0.65;
    float c = cos( tilt ), s = sin( tilt );
    vp = vec3( vp.x, vp.y * c - vp.z * s, vp.y * s + vp.z * c );

    gl_Position = projM * vec4( vp.x, vp.y, -vp.z, 1.0 );
    gl_Position.x += eyeOff * 0.045 * gl_Position.w;
}
