#version 330 core
/*****************************************************************************\
 *                              PenTileDiamondLattice.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PEN TILE DIAMOND LATTICE: an organic light-emitting display with staggered pixels: red and blue share diamonds
 *  in a checkerboard, green sits in small dots between them; the scale glides from the picture to the pixel
 *  structure and back, and the two lattices (diamonds and dots) slide into each other.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the lattices slide (integrated)
 *    audioSwell   -> the brightness of the sub pixels against the black
 *
 *  Knobs: sizeP (the biggest pixel), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;      ///< Seconds since this scene was activated.
uniform float sceneAdvance;   ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float sizeP; ///< Size knob, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

/**  Mirror-repeat in the shader (the engine's textures mirror, the editor's repeat -- doing it here makes both
 * identical).
 *
 * @param uv  The coordinate, any range. (in)
 *
 * @return
 *   The coordinate mirror-repeated into 0..1.
 *
 * Identity inside [0,1].
 **/
vec2 mirrorUV( vec2 uv )
{
    return 1.0 - abs( fract( uv * 0.5 ) * 2.0 - 1.0 );
}
/**  The photo at a mip level: lod 0 is full detail, ~4 a soft field, ~7 broad masses.
 *
 * @param uv   Coordinate in the photo (mirror-repeated outside 0..1). (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The cross-faded photo colour (RGB).
 **/
vec3 imgLod( vec2 uv, float lod )
{
    uv = mirrorUV( uv );
    return ( interpolation * textureLod( tex0, uv, lod ) + ( 1.0 - interpolation ) * textureLod( tex1, uv, lod ) ).rgb;
}
/**  2D rotation matrix.
 *
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The rotation matrix.
 **/
mat2 rot2( float a )
{
    float c = cos( a ), s = sin( a );
    return mat2( c, -s, s, c );
}
/**  House finish: loudness brightness and the soft highlight roll-off.
 *
 * @param col  The scene's colour; written to fragColor after the finish. (in)
 **/
void finish( vec3 col )
{
    col *= 0.9 + 0.2 * audioLevel;
    vec3 t = max( col, 0.0 );
    t /= 1.0 + 0.35 * max( t.r, max( t.g, t.b ) );
    fragColor = vec4( clamp( t, 0.0, 1.0 ), 1.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  fc = gl_FragCoord.xy - 0.5 * resolution;
    float big = 14.0 + 20.0 * clamp( sizeP, 0.0, 1.0 );
    float pb = exp( mix( log( 5.0 ), log( big ), 0.5 + 0.5 * sin( 0.05 * sceneTime + 0.03 * audioAdvance ) ) );
    float P = pb * resolution.y / 270.0;
    vec2 r = rot2( 0.7853982 ) * ( fc + P * 0.6 * vec2( sin( 0.02 * audioAdvance ), cos( 0.017 * audioAdvance ) ) ) / P;
    vec2  ci = floor( r );
    vec2  f = fract( r ) - 0.5;
    float chk = mod( ci.x + ci.y, 2.0 );
    float dia = 1.0 - smoothstep( 0.30, 0.42, abs( f.x ) + abs( f.y ) );
    vec2  gf = fract( r + 0.5 ) - 0.5;
    float gdot = 1.0 - smoothstep( 0.12, 0.2, length( gf ) );
    vec2  cp = rot2( -0.7853982 ) * ( ( ci + 0.5 ) * P );
    vec2  gp = rot2( -0.7853982 ) * ( ( floor( r + 0.5 ) ) * P );
    vec3  ca = imgLod( cp / resolution.y * 0.8 + 0.5, log2( pb ) - 0.5 );
    vec3  cg = imgLod( gp / resolution.y * 0.8 + 0.5, log2( pb ) - 0.5 );
    float gain = 1.5 + 0.5 * clamp( audioSwell, 0.0, 1.0 );
    vec3  col = vec3( 0.0 );
    col += ( chk < 0.5 ? vec3( 1.0, 0.12, 0.05 ) * ca.r : vec3( 0.1, 0.2, 1.0 ) * ca.b ) * dia;
    col += vec3( 0.1, 1.0, 0.2 ) * cg.g * gdot;
    col += 0.16 * imgLod( fc / resolution.y * 0.8 + 0.5, log2( pb ) );
    finish( col * gain );
}
