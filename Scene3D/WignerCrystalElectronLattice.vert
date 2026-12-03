#version 330 core
/*****************************************************************************\
 *                              WignerCrystalElectronLattice.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage companion to WignerCrystalElectronLattice.frag -- see that file's header for this scene's
 *  description.
 *
 *  @author René Weller
 */

in vec4 attrA; ///< w = point index
in vec4 attrB; ///< 4 seeds in [0,1)

out vec3  vCol;       ///< Colour (from the vertex stage).
out float vPhononAmp; ///< Phonon amp (from the vertex stage).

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

uniform float crystalScaleP; ///< Crystal scale knob, 0.06..0.22.
uniform float jitterP;       ///< Jitter knob, 0.005..0.04.
uniform vec2  resolution;    ///< Size of the render target in pixels (point sprites scale with it).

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
    float t = time * 0.4 + audioAdvance * 0.35;

    // Triangular 2D/3D electron lattice arrangement
    float p_idx = attrA.w;
    vec3  seed = attrB.xyz;

    // Triangular grid indices
    float row = floor( sqrt( p_idx ) );
    float col_idx = p_idx - row * row;

    float scale = ( crystalScaleP > 0.01 ? crystalScaleP : 0.12 );
    float x = ( col_idx - row * 0.5 ) * scale * 1.7320508;
    float y = ( row - 100.0 ) * scale * 1.5;

    // Phonon acoustic wave displacement
    float phonon_freq = 4.0;
    float phonon_wave = sin( length( vec2( x, y ) ) * phonon_freq - t * 3.0 + audioPhase );
    vPhononAmp = phonon_wave * 0.5 + 0.5;

    // Quantum zero-point jitter
    float jit_str = ( jitterP > 0.001 ? jitterP : 0.02 ) * ( 1.0 + 1.0 * audioSwell );
    vec3  jitter = ( seed - 0.5 ) * jit_str;

    float z = phonon_wave * 0.25 * ( 1.0 + 0.5 * audioSwell );
    vec3  world_pos = vec3( x * 0.15, y * 0.15, z ) + jitter;

    vCol = imgPalette( fract( vPhononAmp * 0.4 + seed.x * 0.2 + audioCentroid ) );

    // Controlled Point Size (Rule V8c: Cap 10-16 px for 60k points)
    // sprite sweep 2026-08-22: measured luma 0.049, area x2.9
    gl_PointSize = ( clamp( 18.6 + audioSwell * 1.0, 4.0, 27.0 ) ) * PointScale;

    // Camera Transform (V3). Tilt FIRST, about the lattice centre -- the
    // old tilt-after-dolly shifted the structure down by 4.8*sin(0.55)
    // (~2.5 units), cropping it to the bottom corner of the frame.
    vec3  vp = world_pos;
    float tilt = 0.55;
    float c = cos( tilt ), s = sin( tilt );
    vp = vec3( vp.x, vp.y * c - vp.z * s, vp.y * s + vp.z * c );
    vp.z += 5.4;
    vp.x -= eyeOff;

    gl_Position = projM * vec4( vp.x, vp.y, -vp.z, 1.0 );
    gl_Position.x += eyeOff * 0.045 * gl_Position.w;
}
