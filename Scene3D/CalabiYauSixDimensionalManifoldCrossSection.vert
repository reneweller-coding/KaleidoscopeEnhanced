#version 330 core
/*****************************************************************************\
 *                              CalabiYauSixDimensionalManifoldCrossSection.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage companion to CalabiYauSixDimensionalManifoldCrossSection.frag -- see that file's header for this
 *  scene's description.
 *
 *  @author René Weller
 */

in vec4 attrA; ///< xy = Cell UV [0,1], z = 0, w = Cell index
in vec4 attrB; ///< 4 seeds in [0,1)

out vec2  vUV;          ///< Texture coordinate 0..1 over the screen (from the vertex stage).
out vec3  vNormal;      ///< Surface normal (from the vertex stage).
out vec3  vCol;         ///< Colour (from the vertex stage).
out float vCalabiPhase; ///< Calabi phase (from the vertex stage).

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

uniform float calabiScaleP; ///< Calabi scale knob, 0.8..2.2.
uniform float foldDegreeP;  ///< Fold degree knob, 3..8.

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

    // Calabi-Yau 6D compactification manifold 2D cross-section projection
    // Complex curve: z1^n + z2^n = 1 projected to R^3
    float u = uv.x * 3.14159265;
    float v = uv.y * 3.14159265;

    float n = ( foldDegreeP > 0.01 ? foldDegreeP : 5.0 ); // Quintic 3-fold
    float phase = u * n + t * 0.8 + audioPhase * 0.3;
    vCalabiPhase = phase;

    float r1 = cos( u );
    float r2 = sin( u );

    float c_scale = ( calabiScaleP > 0.01 ? calabiScaleP : 1.3 ) * ( 0.85 + 0.35 * audioSwell );

    // Toric and spheroidal complex folds.  The two halves of the sheet (u below and above zero) keep their sides in
    // depth: with r2 cos( phase / 2 ) they changed sides whenever the cosine passed zero, the one sheet through the
    // other almost flat on, and a third of the figure was another sheet -- brighter by half -- within a frame (15
    // times its neighbourhood on the calm recheck of the catalogue bench, 03.12.2026).
    vec3 world_pos = vec3(
                         r1 * cos( v ) + 0.3 * cos( phase ) * sin( v ),
                         r1 * sin( v ) - 0.3 * cos( phase ) * cos( v ),
                         r2 * ( 0.65 + 0.35 * cos( phase * 0.5 ) ) + 0.25 * sin( v * 3.0 ) )
                     * ( c_scale * 1.5 );

    // Normal estimation
    vNormal = normalize( vec3( cos( u ) * cos( v ), cos( u ) * sin( v ), sin( u ) ) );

    vCol = imgPalette( fract( phase * 0.159 + v * 0.2 + audioCentroid ) );

    // Camera Transform (V3)
    vec3 vp = world_pos;

    // 3D rotation
    float c = cos( t * 0.15 ), s = sin( t * 0.15 );
    vp = vec3( vp.x * c - vp.z * s, vp.y, vp.x * s + vp.z * c );
    vp.z += 4.5;
    vp.x -= eyeOff;

    gl_Position = projM * vec4( vp.x, vp.y, -vp.z, 1.0 );
    gl_Position.x += eyeOff * 0.045 * gl_Position.w;
}
