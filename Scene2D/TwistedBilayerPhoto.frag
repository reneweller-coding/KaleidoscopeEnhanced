#version 330 core
/*****************************************************************************\
 *                              TwistedBilayerPhoto.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TWISTED BILAYER PHOTO: two layers of the photo as hexagonal lattices of dots in its own colours, turned slightly
 *  against each other: a superlattice of large moire cells appears in which the dots of the two layers coincide,
 *  and the picture swims in them as under a magnifying glass.
 *
 *  The twist creeps through the magic angle of 1.1 degrees and beyond.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the twist angle breathes with it, through the magic angle and past it
 *    audioPhase      -> the lattices drift (integrated)
 *
 *  Knobs: cellP (the dots' spacing), dotP (the dots' size), hueP.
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

uniform float cellP; ///< Cell size knob, 0..1.
uniform float dotP;  ///< Dot knob: the dots' size, 0..1.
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
/**  Centred coordinates: y in -0.5..0.5, x scaled by the aspect.
 *
 * @return
 *   The pixel's centred coordinate (y in -0.5..0.5, x scaled by the aspect).
 **/
vec2 screenP()
{
    return ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( resolution.x / resolution.y, 1.0 );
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

/**  The colour of the hexagonal lattice dot nearest to a place, and the dot's coverage.
 *
 * @param q    The place, in lattice units. (in)
 * @param rad  The dot's radius, in lattice units. (in)
 * @param cov  The dot's coverage at the place, 0..1. (out)
 *
 * @return
 *   The lattice point (in lattice units).
 **/
vec2 hexDot( vec2 q, float rad, out float cov )
{
    vec2 r = vec2( 1.0, 1.7320508 );
    vec2 h = r * 0.5;
    vec2 a = mod( q, r ) - h;
    vec2 b = mod( q - h, r ) - h;
    vec2 gv = dot( a, a ) < dot( b, b ) ? a : b;
    cov = smoothstep( rad, rad * 0.7, length( gv ) );
    return q - gv;
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float t = sceneTime * 0.1 + 0.5 * audioPhase;
    float N = 14.0 + 22.0 * ( 1.0 - clamp( cellP, 0.0, 1.0 ) );
    float th = 0.0192 * ( 0.4 + 2.2 * ( 0.5 + 0.5 * sin( 0.5 * ( sceneTime * 0.3 + 3.0 * audioSwell ) ) ) );
    float dot_r = 0.28 + 0.2 * clamp( dotP, 0.0, 1.0 );
    vec2  qa = p * N + 0.2 * t;
    vec2  qb = rot2( th * 3.0 ) * p * N - 0.2 * t;
    float ca, cb;
    vec2  pa = hexDot( qa, dot_r, ca );
    vec2  pb = hexDot( qb, dot_r, cb );
    vec3  col_a = imgLod( pa / N * 0.8 + 0.5, 2.5 );
    vec3  col_b = imgLod( rot2( -th * 3.0 ) * ( ( pb + 0.0 ) / N ) * 0.8 + 0.5, 2.5 );
    vec3  base = imgLod( p * 0.8 + 0.5, 0.8 );
    vec3  col = base * 0.28 + col_a * ca * 0.85 + col_b * cb * 0.85;
    finish( col * 1.05 );
}
