#version 330 core
/*****************************************************************************\
 *                              MagnetotacticBacteriaChains.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage companion to MagnetotacticBacteriaChains.frag -- see that file's header for this scene's
 *  description.
 *
 *  The 4900 cubes make 306 chains of 16, but the old layout put chain n at
 *  z = (n - 8) * 0.35: chain 300 sat 100 units down the view axis, so all but
 *  the first couple of dozen chains were sub-pixel specks strung out into the
 *  far dark, and the whole frame carried one small clump (luma 0.017).  The
 *  chains are now laid out on a jittered 22 x 14 lattice in FRUSTUM coordinates
 *  -- lateral slot, chain length, helix radius and crystal size all scale with
 *  depth -- so a chain 30 units back subtends the same angle as one at 4, and
 *  the culture fills the whole cell.
 *
 *  Filling the cell is not the same as having a picture in it.  Every crystal
 *  used to come out at nearly the same level, so the culture measured as an even
 *  dark mush (contrast 0.037).  Each chain now carries its own vChainLit -- how
 *  deep in the medium it swims times how strongly that cell mineralised -- which
 *  spans about 9x from the darkest chain to the brightest, at the ~1-tile scale
 *  a chain occupies on screen.
 *
 *  @author René Weller
 */

in vec4 attrA; ///< xyz = cube corner (-0.5..0.5), w = cube index
in vec4 attrB; ///< 4 seeds in [0,1)

out vec3  vNormal;   ///< Surface normal (from the vertex stage).
out vec3  vCol;      ///< Colour (from the vertex stage).
out float vChainID;  ///< Chain ID (from the vertex stage).
out vec3  vLocalPos; ///< Object-space position (from the vertex stage).
out float vChainLit; ///< Chain lit (from the vertex stage).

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

uniform float magnetosomeSizeP; ///< Magnetosome size knob, 0.03..0.12.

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

/**  Pseudo-random number 0..1 from two values.
 *
 * @param a  First value. (in)
 * @param b  Second value. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hsh( float a, float b )
{
    return fract( sin( a * 91.73 + b * 47.31 ) * 43758.5453 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec3  corner = attrA.xyz;
    float c_index = attrA.w;
    vLocalPos = corner;

    // The scene projection: 55 deg vertical FOV (see Scene3DShader::draw).
    const float TanY = 0.5206;
    float       aspect = ( resolution.y > 0.5 ) ? resolution.x / resolution.y : 1.7778;

    float t = time * 0.4 + audioAdvance * 0.35;

    // Divide cubes into chains of magnetosome crystals
    const float cubes_per_chain = 16.0;
    float       chain_idx = floor( c_index / cubes_per_chain ); // 0..306
    float       magnetosome_idx = mod( c_index, cubes_per_chain );
    vChainID = chain_idx;

    float h1 = hsh( chain_idx, 1.7 );
    float h2 = hsh( chain_idx, 4.3 );
    float h3 = hsh( chain_idx, 8.9 );
    float h4 = hsh( chain_idx, 15.1 );

    // ---- FRUSTUM PLACEMENT ------------------------------------------
    float dz = 3.6 + h3 * h3 * 26.0;
    float half_h = dz * TanY;
    float half_w = half_h * aspect;

    float gx = mod( chain_idx, 22.0 );
    float gy = floor( chain_idx / 22.0 ); // 0..13
    float fx = ( ( gx + 0.5 ) / 22.0 - 0.5 ) * 2.0 + ( h1 - 0.5 ) * 0.11;
    float fy = ( ( gy + 0.5 ) / 14.0 - 0.5 ) * 2.0 + ( h2 - 0.5 ) * 0.13;
    vec3  ctr = vec3( fx * half_w * 1.06, fy * half_h * 1.06, dz );

    // ---- ONE SWIMMING CHAIN ------------------------------------------
    float chain_seed = chain_idx * 0.45;
    float swim_t = t * 0.8 + chain_seed;

    // Each chain aligns with its own local geomagnetic field line, which
    // precesses slowly.  (The old GLOBAL y-rotation had to go: it swings a
    // frustum-placed field right out of the frame.)
    float a_a = h1 * 6.2831853 + t * 0.12 * ( 0.5 + h4 );
    vec3  ax = normalize( vec3( cos( a_a ), sin( a_a ), 0.30 * ( h2 - 0.5 ) ) );
    vec3  u1 = normalize( cross( ax, vec3( 0.0, 0.0, 1.0 ) ) );
    vec3  u2 = cross( ax, u1 );

    // Helical swimming path along that field line.
    float helix_r = half_h * ( 0.026 + 0.020 * sin( chain_seed * 2.0 ) + 0.014 * h4 );
    float s = ( magnetosome_idx - cubes_per_chain * 0.5 ) * half_h * 0.0175;
    float phi = swim_t * 1.5 + chain_seed + magnetosome_idx * 0.55;

    // Flagellar propulsion: the chain slides along its own axis and wraps.
    float glide = ( fract( h3 + t * 0.07 ) - 0.5 ) * half_h * 0.30;

    vec3 chain_center = ctr + ax * ( s + glide )
                        + ( u1 * cos( phi ) + u2 * sin( phi ) ) * helix_r;

    // Magnetite crystal facet size, held to a constant ANGULAR size so a far
    // crystal is still a legible cube instead of a sub-pixel speck.  The
    // 0.03..0.12 preset range is COMPRESSED to 0.80..1.60 of the base: used raw
    // it swings the crystal's screen AREA by 15x, and at its low end the cubes
    // came out under 4 px on a 1080p frame -- below that they average away
    // entirely at measuring resolution and take the scene's whole exposure with
    // them.  Compressed, the crystal never drops under about 6 px.
    float sz_p = clamp( ( magnetosomeSizeP > 0.001 ? magnetosomeSizeP : 0.065 ), 0.03, 0.12 );
    float sz_f = 0.80 + 0.80 * ( sz_p - 0.03 ) / 0.09;
    float sz = half_h * 0.0145 * sz_f * ( 1.0 + 0.3 * audioSwell );
    vec3  cube_pos = chain_center + corner * sz;

    vNormal = normalize( corner );
    vCol = imgPalette( fract( chain_idx * 0.08 + magnetosome_idx * 0.03 + audioCentroid ) );

    // ---- PER-CHAIN LEVEL ---------------------------------------------
    // Culture depth: the far lattice rows sink toward the dark of the medium.
    // Times how strongly this particular cell biomineralised, so neighbouring
    // chains at the same depth are not the same brightness either.  This is the
    // scene's light/dark separation, and a chain is about one measuring tile
    // long, which is exactly the scale the picture was missing.
    float depth_fade = clamp( 1.0 - dz / 46.0, 0.30, 1.0 );
    vChainLit = depth_fade * ( 0.45 + 0.85 * h4 );

    vec3 vp = cube_pos;
    vp.x -= eyeOff;

    gl_Position = projM * vec4( vp.x, vp.y, -vp.z, 1.0 );
    gl_Position.x += eyeOff * 0.045 * gl_Position.w;
    if ( vp.z < 0.4 )
        gl_Position = vec4( 0.0, 0.0, -3.0, 1.0 );
}
