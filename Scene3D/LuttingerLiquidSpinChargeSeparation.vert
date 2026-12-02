#version 330 core
/*****************************************************************************\
 *                              LuttingerLiquidSpinChargeSeparation.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage companion to LuttingerLiquidSpinChargeSeparation.frag -- see that file's header for this scene's
 *  description.
 *
 *  @author René Weller
 */

in vec4 attrA; ///< x = t [0,1], y = side (-1/+1), z = 0, w = ribbon index
in vec4 attrB; ///< 4 seeds in [0,1)

out vec2  vUV;       ///< Texture coordinate 0..1 over the screen (from the vertex stage).
out float vSide;     ///< Which side of a strip (from the vertex stage).
out float vRibbonID; ///< Ribbon ID (from the vertex stage).
out vec3  vCol;      ///< Colour (from the vertex stage).
out float vHolon;    ///< Holon (from the vertex stage).
out float vSpinon;   ///< Spinon (from the vertex stage).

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

uniform float ribbonWidthP; ///< Ribbon width knob, 0.02..0.1.
uniform float speedRatioP;  ///< Speed ratio knob, 1.2..3.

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
    float t_coord = attrA.x;
    float side = attrA.y;
    float r_index = attrA.w;

    vSide = side;
    vRibbonID = r_index;
    vUV = vec2( t_coord, side * 0.5 + 0.5 );

    float t = time * 0.4 + audioAdvance * 0.35;

    // 1D Quantum wire trajectory along spiral cylinder
    float phi = t_coord * 6.2831853 * 3.0;
    float wire_radius = 1.3 + 0.4 * sin( r_index * 0.6 + audioPhase );

    // Spinon velocity vs Holon velocity (Spin-charge separation: v_holon != v_spinon)
    float ratio = ( speedRatioP > 0.01 ? speedRatioP : 1.8 );
    float holon_phase = sin( t_coord * 16.0 - t * 3.0 * ratio + r_index * 0.3 );
    float spinon_phase = sin( t_coord * 16.0 - t * 3.0 + r_index * 0.3 );

    vHolon = holon_phase * 0.5 + 0.5;
    vSpinon = spinon_phase * 0.5 + 0.5;

    // Spatial displacement of quantum wire from collective wave modes
    float z_pos = ( t_coord * 5.0 - 2.5 ) + holon_phase * 0.15;
    float r_mod = wire_radius + spinon_phase * 0.18;

    vec3 center_pos = vec3(
        cos( phi + r_index * 0.5 ) * r_mod,
        sin( phi + r_index * 0.5 ) * r_mod,
        z_pos );

    vec3 tangent = normalize( vec3( -sin( phi ), cos( phi ), 0.35 ) );
    vec3 binormal = normalize( cross( tangent, vec3( 0.0, 0.0, 1.0 ) ) );

    float width = ( ribbonWidthP > 0.001 ? ribbonWidthP : 0.05 ) * ( 1.0 + 0.3 * audioSwell );
    vec3  world_pos = center_pos + binormal * ( side * width );

    // Color mapping: Holon mode (charge) vs Spinon mode (spin)
    vec3 col_holon = imgPalette( fract( vHolon * 0.5 + audioCentroid ) );
    vec3 col_spinon = imgPalette( fract( vSpinon * 0.5 + 0.5 + audioCentroid ) );
    vCol = mix( col_holon, col_spinon, 0.5 );

    // Camera Transform (V3)
    vec3 vp = world_pos;

    // Smooth 3D rotation
    float c = cos( t * 0.15 ), s = sin( t * 0.15 );
    vp = vec3( vp.x * c - vp.z * s, vp.y, vp.x * s + vp.z * c );
    vp.z += 4.8;
    vp.x -= eyeOff;

    gl_Position = projM * vec4( vp.x, vp.y, -vp.z, 1.0 );
    gl_Position.x += eyeOff * 0.045 * gl_Position.w;
}
