#version 330 core
/*****************************************************************************\
 *                              DendriticSnowflakeIceCrystalHabit.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage companion to DendriticSnowflakeIceCrystalHabit.frag -- see that file's header for this scene's
 *  description.
 *
 *  @author René Weller
 */

in vec4 attrA; ///< xy = Quad UV [0,1], z = 0, w = Quad index
in vec4 attrB; ///< 4 seeds in [0,1)

out vec2  vUV;      ///< Texture coordinate 0..1 over the screen (from the vertex stage).
out vec3  vNormal;  ///< Surface normal (from the vertex stage).
out vec3  vCol;     ///< Colour (from the vertex stage).
out float vIceGlow; ///< Ice glow (from the vertex stage).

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

uniform float flakeScaleP;     ///< Flake scale knob, 0.8..2.2.
uniform float dendriteBranchP; ///< Dendrite branch knob, 3..8.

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

out float vGrow; ///< Grow (from the vertex stage).

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    // Remap quad UV [0,1] to centered [-1,1] domain
    vec2 uv = attrA.xy * 2.0 - 1.0;
    vUV = attrA.xy;

    float t = time * 0.35 + audioAdvance * 0.3;

    // Hexagonal 6-fold dendritic snowflake crystal morphology (Nakaya diagram)
    float r = length( uv );
    float theta = atan( uv.y, uv.x );

    // 6-fold symmetry folding
    float hex_theta = mod( theta + 0.52359877, 1.0471975 ) - 0.52359877;
    vec2  hex_pos = vec2( cos( hex_theta ), sin( hex_theta ) ) * r;

    // Dendritic side branches along 60-degree crystallographic axes
    float n_branch = ( dendriteBranchP > 0.01 ? dendriteBranchP : 5.0 );
    float branch = abs( sin( hex_pos.x * n_branch * 6.2831853 + hex_pos.y * 12.0 ) );

    float f_scale = ( flakeScaleP > 0.01 ? flakeScaleP : 1.3 ) * ( 0.85 + 0.35 * audioSwell );

    // Faceted prism thickness
    // (03.12.2026: the frame follows the slow swell, V7d)
    float z_thick = ( 0.15 - 0.08 * r + 0.04 * branch ) * ( 1.0 + 0.2 * audioSwell );

    vec3 world_pos = vec3( uv.x * 3.9, uv.y * 3.9, z_thick ) * f_scale;

    // Crystal facet normal
    vNormal = normalize( vec3( cos( theta ) * 0.3, sin( theta ) * 0.3, 1.0 ) );

    // Ice crystal diamond glint on kick
    float glint = pow( branch, 4.0 ) * ( 1.0 + 3.5 * audioKick );
    vIceGlow = glint;

    vCol = imgPalette( fract( r * 0.35 + 0.07 ) );
    // Growth breathing for the frag's silhouette carve.
    vGrow = 0.62 + 0.38 * sin( t * 0.45 + audioSwell * 0.6 );

    // Camera Transform (V3)
    vec3 vp = world_pos;

    // In-plane spin plus a gentle tilt wobble.  The old full Y-rotation
    // turned the flat quad edge-on twice a cycle, blanking half the frame.
    float c = cos( t * 0.22 ), s = sin( t * 0.22 );
    vp.xy = vec2( vp.x * c - vp.y * s, vp.x * s + vp.y * c );
    float tl = 0.22 * sin( t * 0.35 );
    float ct = cos( tl ), st = sin( tl );
    vp = vec3( vp.x, vp.y * ct - vp.z * st, vp.y * st + vp.z * ct );
    vp.z += 4.5;
    vp.x -= eyeOff;

    gl_Position = projM * vec4( vp.x, vp.y, -vp.z, 1.0 );
    gl_Position.x += eyeOff * 0.045 * gl_Position.w;
}
