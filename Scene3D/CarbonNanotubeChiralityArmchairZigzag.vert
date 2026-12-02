#version 330 core
/*****************************************************************************\
 *                              CarbonNanotubeChiralityArmchairZigzag.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage companion to CarbonNanotubeChiralityArmchairZigzag.frag -- see that file's header for this scene's
 *  description.
 *
 *  @author René Weller
 */

in vec4 attrA; ///< x = t [0,1], y = side (-1/+1), z = 0, w = ribbon index
in vec4 attrB; ///< 4 seeds in [0,1)

out vec2  vUV;           ///< Texture coordinate 0..1 over the screen (from the vertex stage).
out float vSide;         ///< Which side of a strip (from the vertex stage).
out float vRibbonID;     ///< Ribbon ID (from the vertex stage).
out vec3  vCol;          ///< Colour (from the vertex stage).
out float vConductPulse; ///< Conduct pulse (from the vertex stage).

uniform mat4  projM;      ///< Projection matrix.
uniform float eyeOff;     ///< Stereo eye offset (0 in mono).
uniform float time;       ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform vec2  resolution; ///< Size of the render target in pixels.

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

uniform float tubeRadiusP;  ///< Tube radius knob, 0.4..1.2.
uniform float chiralAngleP; ///< Chiral angle knob, 0.2..0.9.
uniform float ribbonWidthP; ///< Ribbon width knob, 0.02..0.1.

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

    float t = time * 0.35 + audioAdvance * 0.3;

    // Single-walled carbon nanotubes (SWCNT) -- a crossing NETWORK of them.
    // Nanotubes never grow alone: they form aligned bundles and buckypaper
    // mats.  The 20 ribbons are therefore split into 7 tubes of 3 helical
    // strands each; every tube is longer than the frame is wide and the tubes
    // are laid out on a FRUSTUM ladder (y scaled by the tube's own depth), so
    // the mat crosses the whole picture instead of sitting as one lone pipe.
    float chiral_angle = ( chiralAngleP > 0.01 ? chiralAngleP : 0.52359877 ); // 30 deg default
    float n_strands = 3.0;
    float tube_i = floor( r_index / n_strands ); // 0..6
    float strand_offset = mod( r_index, n_strands ) * ( 6.2831853 / n_strands );

    // Per-TUBE constants (attrB is per-ribbon, so the strands of one tube must
    // derive their shared numbers from the tube index alone).
    float h1 = fract( sin( tube_i * 12.9898 + 4.13 ) * 43758.5453 );
    float h2 = fract( sin( tube_i * 78.2330 + 1.77 ) * 43758.5453 );
    float h3 = fract( sin( tube_i * 39.4250 + 9.31 ) * 43758.5453 );

    const float TanY = 0.5206; // 55 deg vertical FOV
    float       aspect = ( resolution.y > 0.5 ) ? resolution.x / resolution.y : 1.7778;

    float dz = 5.0 + h3 * 2.6; // depth ladder
    float half_h = dz * TanY;
    float half_w = half_h * aspect;

    // Tube centre: one rung per tube up the frame, gently drifting
    float cy_n = ( ( tube_i + 0.5 ) / 7.0 ) * 2.0 - 1.0; // -0.857..0.857
    vec3  cell_c = vec3( ( h1 - 0.5 ) * 0.70 * half_w + 0.10 * half_w * sin( t * 0.40 + tube_i * 1.7 ),
                         cy_n * 1.02 * half_h + 0.07 * half_h * cos( t * 0.33 + tube_i * 2.3 ),
                         dz );

    // Tube axis: mostly in the picture plane, slowly scissoring, slightly
    // tilted into depth so the mat reads as three-dimensional.
    float ang = ( h2 - 0.5 ) * 1.10 + 0.13 * sin( t * 0.23 + tube_i * 1.9 );
    float tilt = ( h3 - 0.5 ) * 0.50;
    vec3  A = normalize( vec3( cos( ang ), sin( ang ), tilt ) );
    vec3  U = normalize( cross( A, vec3( 0.0, 0.0, 1.0 ) ) );
    vec3  V = cross( A, U );

    float tube_r = half_h * 0.155 * clamp( ( tubeRadiusP > 0.01 ? tubeRadiusP : 0.75 ) / 0.75, 0.6, 1.5 );
    float tube_l = 2.7 * half_w; // longer than the frame
    float s_axis = ( t_coord - 0.5 ) * tube_l;

    // Helical winding at the chiral angle theta_c (0 = zigzag, 30 deg = armchair)
    float phi = s_axis * tan( chiral_angle ) * 2.2 + strand_offset + t * 1.5;

    // Hexagonal sp2 carbon bond corrugation ripples
    float hex_ripples = sin( s_axis * 9.0 ) * cos( phi * 6.0 ) * 0.045 * tube_r;
    float current_r = tube_r + hex_ripples;

    vec3 center_local = vec3( cos( phi ) * current_r, sin( phi ) * current_r, s_axis );

    vec3 tangent = normalize( vec3( -sin( phi ) * tan( chiral_angle ) * 2.2 * tube_r,
                                    cos( phi ) * tan( chiral_angle ) * 2.2 * tube_r, 1.0 ) );
    vec3 binormal = normalize( cross( tangent, vec3( cos( phi ), sin( phi ), 0.0 ) ) );

    // The quad is ~2.6x the sp2 wall: the fragment stage paints the inner
    // third as the wall and the rest as its metallic sheen, which is screen
    // coverage for free (no extra geometry).
    float width = ( ribbonWidthP > 0.001 ? ribbonWidthP : 0.045 )
                  * clamp( tube_r / 0.75, 0.35, 1.6 ) * 2.6 * ( 1.0 + 0.3 * audioSwell );
    vec3  local = center_local + binormal * ( side * width );

    // Ballistic pi-electron conduction pulse along nanotube axis
    float pulse = exp( -abs( fract( t_coord * 4.0 - t * 3.0 + r_index * 0.125 ) - 0.5 ) * 16.0 )
                  * ( 1.0 + 3.0 * audioKick );
    vConductPulse = pulse;

    vCol = imgPalette( fract( r_index * 0.125 + t_coord * 0.3 + audioCentroid ) );

    // Camera Transform (V3)
    vec3 vp = cell_c + U * local.x + V * local.y + A * local.z;
    vp.z = max( vp.z, 0.9 );
    vp.x -= eyeOff;

    gl_Position = projM * vec4( vp.x, vp.y, -vp.z, 1.0 );
    gl_Position.x += eyeOff * 0.045 * gl_Position.w;
}
