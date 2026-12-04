#version 330 core
/*****************************************************************************\
 *                              FullereneC60BuckyballCrystalLattice.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage companion to FullereneC60BuckyballCrystalLattice.frag -- see that file's header for this scene's
 *  description.
 *
 *  @author René Weller
 */

in vec4 attrA; ///< xyz = cube corner (-0.5..0.5), w = cube index
in vec4 attrB; ///< 4 seeds in [0,1)

out vec3  vNormal;     ///< Surface normal (from the vertex stage).
out vec3  vCol;        ///< Colour (from the vertex stage).
out float vBuckyPulse; ///< Bucky pulse (from the vertex stage).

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
uniform float audioBassSlow;  ///< The low band over about a second, 0..1: geometry may follow it (rule V7d).

uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float latticePitchP; ///< Lattice pitch knob, 0.5..1.5.
uniform float buckySizeP;    ///< Bucky size knob, 0.04..0.14.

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
    vec3  corner = attrA.xyz;
    float c_index = attrA.w;

    float t = time * 0.35 + audioAdvance * 0.3;

    // FCC Fullerite C60 crystal lattice: arranged on a 3D grid with truncated icosahedron shells
    float pitch = ( latticePitchP > 0.01 ? latticePitchP : 0.85 );

    // Each cube is ONE CARBON ATOM: 60 atoms per C60 cage (spherical
    // Fibonacci points -- a close visual stand-in for the truncated
    // icosahedron), cages on a face-centred 4x4x5 crystal.  The old build
    // spread lone 0.08-unit cubes over a 12x12x34 grid: recorded as a
    // sparse dust of white boxes with no molecule in sight.
    float ball_idx = floor( c_index / 60.0 ); // 0..81
    float atom_idx = mod( c_index, 60.0 );

    float bx = mod( ball_idx, 4.0 );
    float by = mod( floor( ball_idx / 4.0 ), 4.0 );
    float bz = floor( ball_idx / 16.0 ); // 0..5
    vec3  center_pos = ( vec3( bx, by, bz ) - vec3( 1.5, 1.5, 2.5 ) ) * ( 2.05 * pitch )
                       + vec3( 0.5 * pitch * mod( bz, 2.0 ) ); // fcc-like stagger

    float r = length( center_pos );

    // Spherical Fibonacci direction for this atom.
    float ga = 2.39996323;
    float zf = 1.0 - 2.0 * ( atom_idx + 0.5 ) / 60.0;
    float rf = sqrt( max( 0.0, 1.0 - zf * zf ) );
    float th = atom_idx * ga;
    vec3  atom_dir = vec3( rf * cos( th ), rf * sin( th ), zf );

    float cage_r = ( buckySizeP > 0.01 ? ( 0.45 + 2.0 * buckySizeP ) : 0.62 )
                   * ( 1.0 + 0.06 * audioSwell );

    // C60 cage vibration pulse (breathing mode), travelling through the
    // crystal as a wave.
    // (03.12.2026: the drums' light at 40 %, the catalogue bench counted it as flicker or a jump)
    // (04.12.2026: 1.2 still flickered -- 16 frames on the catalogue bench; the kick's share at 40 %)
    // (and since 04.12.2026 a Gaussian four times as wide, without the cusp of exp(-16 |x|): the wave passed a cube
    // within two frames, which grew by half and lit up in them -- the big cubes near the eye blinked, 16 tile
    // frames on the bench with the event piece)
    float wave = fract( r * 0.8 - t * 2.0 ) - 0.5;
    float bump = exp( -wave * wave * 40.0 );
    float pulse = bump * ( 1.0 + 0.4 * audioKick );
    vBuckyPulse = pulse;

    // the cage's breathing on the slow bass; its light (vBuckyPulse) keeps the kick (03.12.2026, rule V7d: the shape on
    // the slow signal, the light on the fast one)
    float pulse_s = bump * ( 1.0 + 1.2 * audioBassSlow );
    float b_size = 0.065 * ( 1.0 + 0.25 * pulse_s );
    vec3  world_pos = center_pos + atom_dir * cage_r * ( 1.0 + 0.05 * pulse_s )
                      + corner * b_size;
    vNormal = normalize( corner );

    vCol = imgPalette( fract( 0.10 + ball_idx * 0.037 + atom_dir.z * 0.08 ) );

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
