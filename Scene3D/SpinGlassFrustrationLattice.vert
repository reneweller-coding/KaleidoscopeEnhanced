#version 330 core
/*****************************************************************************\
 *                              SpinGlassFrustrationLattice.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage companion to SpinGlassFrustrationLattice.frag -- see that file's header for this scene's
 *  description.
 *
 *  @author René Weller
 */

in vec4 attrA; ///< xyz = base coord, w = point index
in vec4 attrB; ///< 4 hash seeds in [0,1)

out vec3  vCol;         ///< Colour (from the vertex stage).
out float vFrustration; ///< Frustration (from the vertex stage).
out float vPointSize;   ///< Point size (from the vertex stage).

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

uniform float kagomePitchP; ///< Kagome pitch knob, 0.015..0.031.
uniform float pointSizeP;   ///< Point size knob, 12..16.
uniform float pointGainP;   ///< Point gain knob, 0.8..1.8.
uniform vec2  resolution;   ///< Size of the render target in pixels (point sprites scale with it).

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

float PointScale = 1.0; ///< The render height over 1080 (set first thing in main()).

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    // Sized for 1080p and scaled to the render size (17.10.2026): in pixels alone, the sprites covered 2.25 times
    // the picture at 720p -- where the adaptive resolution goes when the GPU is busy -- and ran into a flat sheet.
    PointScale = resolution.y > 0.0 ? resolution.y / 1080.0 : 1.0;
    float p_index = attrA.w;
    vec4  seeds = attrB;

    float t = time * 0.35 + audioAdvance * 0.3;

    // Geometrically frustrated 3D Kagome / Pyrochlore spin-glass lattice
    float nx = 240.0;
    float ix = mod( p_index, nx );
    float iy = floor( p_index / nx );

    float spacing = ( kagomePitchP > 0.001 ? kagomePitchP : 0.024 );

    // Triangles sharing vertices: Kagome lattice topology
    float tri_mod = mod( ix + iy, 3.0 );
    vec2  kagome_p = vec2(
        ( ix - nx * 0.5 ) * spacing * 1.7320508 + tri_mod * 0.01,
        ( iy - 125.0 ) * spacing * 1.5 );

    // Frustrated spin orientations undergoing thermal Glauber dynamics
    float spin_state = sin( p_index * 37.19 + t * 1.5 ) * cos( p_index * 13.45 - t * 1.2 );
    float frustration = abs( sin( spin_state * 3.14159265 + audioPhase ) );
    vFrustration = frustration;

    // Spin ice 3D depth layer
    float z_coord = ( seeds.z - 0.5 ) * 1.4 + spin_state * 0.15;

    vec3 world_pos = vec3( kagome_p, z_coord );

    vCol = imgPalette( fract( p_index * 0.0001 + frustration * 0.35 + audioCentroid ) );

    // Camera Transform (V3)
    vec3 vp = world_pos;
    vp.z += 4.5;
    vp.x -= eyeOff;

    // Perspective tilt
    float tilt = 0.55;
    float c = cos( tilt ), s = sin( tilt );
    vp = vec3( vp.x, vp.y * c - vp.z * s, vp.y * s + vp.z * c );

    gl_Position = projM * vec4( vp.x, vp.y, -vp.z, 1.0 );
    gl_Position.x += eyeOff * 0.045 * gl_Position.w;

    // Point Sprite size (V8c: cap 10-18px)
    float base_size = ( pointSizeP > 1.0 ? pointSizeP : 12.0 );
    // Fewer, bigger: at full density every site was sub-pixel and the
    // lattice integrated into grey noise.  Two sites in three are
    // dropped; the survivors carry the picture.
    if ( mod( p_index, 3.0 ) > 0.5 )
    {
        gl_Position = vec4( 0.0, 0.0, -3.0, 1.0 );
    }
    gl_PointSize = ( clamp( base_size * ( 3.2 / max( gl_Position.w * 0.25, 0.5 ) ), 5.0, 40.0 ) ) * PointScale;
    vPointSize = gl_PointSize;
}
