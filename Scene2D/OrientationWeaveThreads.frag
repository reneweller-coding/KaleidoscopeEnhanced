#version 330 core
/*****************************************************************************\
 *                              OrientationWeaveThreads.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ORIENTATION WEAVE THREADS: the direction field of the photo as a fabric: at every point of a lattice two threads
 *  cross, one along the photo's edge there and one across it, going over and under in turn, the threads shaded
 *  round and carrying the photo's colour at the crossing; the fabric follows the lines of the photo, so the picture
 *  is the photo woven.
 *
 *  A twist runs along the threads with the drive of the music, and the width of the threads follows the spectral
 *  spread.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSpread     -> the width of the threads
 *    audioAdvance    -> the twist runs along the threads (integrated)
 *
 *  Knobs: sizeP (the size of the crossings), hueP.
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
uniform float audioSpread;    ///< Spectral spread, 0..1.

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
/**  Luminance of a colour (Rec. 601 weights).
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The luminance.
 **/
float luma( vec3 c )
{
    return dot( c, vec3( 0.299, 0.587, 0.114 ) );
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float s = 0.1 - 0.05 * clamp( sizeP, 0.0, 1.0 );
    vec2  cell = floor( p / s );
    vec2  f = fract( p / s ) - 0.5;
    vec2  cp = ( cell + 0.5 ) * s;
    vec2  cuv = cp * 0.8 + 0.5;
    float e = 0.012;
    vec2  gr = vec2( luma( imgLod( cuv + vec2( e, 0.0 ), 3.0 ) ) - luma( imgLod( cuv - vec2( e, 0.0 ), 3.0 ) ),
                     luma( imgLod( cuv + vec2( 0.0, e ), 3.0 ) ) - luma( imgLod( cuv - vec2( 0.0, e ), 3.0 ) ) );
    float th = atan( gr.y, gr.x ) + 1.5707963;
    vec2  u = rot2( -th ) * f;
    float w = 0.12 + 0.12 * clamp( audioSpread, 0.0, 1.0 );
    float t_a = smoothstep( w, w - 0.05, abs( u.y ) );
    float t_b = smoothstep( w, w - 0.05, abs( u.x ) );
    float in_cell = smoothstep( 0.62, 0.5, length( f ) );
    float par = mod( cell.x + cell.y, 2.0 );
    float sh_a = 0.65 + 0.5 * cos( abs( u.y ) / w * 1.5707963 ) + 0.12 * sin( 14.0 * u.x - 0.3 * audioAdvance );
    float sh_b = 0.65 + 0.5 * cos( abs( u.x ) / w * 1.5707963 ) + 0.12 * sin( 14.0 * u.y + 0.3 * audioAdvance );
    vec3  c = imgLod( cuv, 1.5 );
    vec3  c_a = c * sh_a, c_b = c * sh_b * 0.92;
    vec3  col = vec3( 0.03 ) + 0.1 * imgLod( p * 0.8 + 0.5, 4.0 );
    float top_a = par < 0.5 ? 1.0 : 0.0;
    col = mix( col, top_a > 0.5 ? c_b : c_a, ( top_a > 0.5 ? t_b : t_a ) * in_cell );
    col = mix( col, top_a > 0.5 ? c_a : c_b, ( top_a > 0.5 ? t_a : t_b ) * in_cell * ( 1.0 - 0.0 ) );
    finish( col * 1.15 );
}
