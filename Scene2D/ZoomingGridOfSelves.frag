#version 330 core
/*****************************************************************************\
 *                              ZoomingGridOfSelves.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ZOOMING GRID OF SELVES: a grid of copies of the photo that themselves contain a grid; the picture zooms
 *  endlessly into the middle of a cell and shows the same grid again and again, with a turn at each stage.
 *
 *  Neighbouring scales (each three times finer, turned by a step) are cross-faded as the zoom runs, so the picture
 *  never ends.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the turn per stage follows the key (integrated)
 *    audioAdvance     -> the zoom runs (integrated)
 *
 *  Knobs: sizeP (the number of cells per stage), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;        ///< Seconds since this scene was activated.
uniform float sceneAdvance;     ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;     ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                ///< backwards).
uniform float audioLevel;       ///< Overall loudness, 0..1.
uniform float audioValence;     ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue;   ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).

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

/**  One stage of the zooming grid: copies of the photo on a grid that is G^n times finer, turned by n steps.
 *
 * @param p        The point. (in)
 * @param n        The stage number. (in)
 * @param G        The cells per stage. (in)
 * @param stepAng  The turn per stage. (in)
 *
 * @return
 *   The colour.
 **/
vec3 stage( vec2 p, float n, float G, float stepAng )
{
    vec2  q = rot2( n * stepAng ) * p * pow( G, n );
    vec2  cell = floor( q * 0.5 + 0.5 );
    vec2  f = fract( q * 0.5 + 0.5 ) - 0.5;
    vec3  c = imgLod( f * 0.88 + 0.5, 0.6 + 0.3 * log2( max( pow( G, n ), 1.0 ) ) * 0.0 );
    float edge = smoothstep( 0.0, 0.03, 0.5 - max( abs( f.x ), abs( f.y ) ) );
    return c * ( 0.6 + 0.4 * edge );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float G = 3.0 + 1.5 * clamp( sizeP, 0.0, 1.0 );
    float stepAng = 0.2 + 0.15 * sin( 0.04 * audioHarmAdvance + 0.02 * sceneTime );
    float zt = 0.03 * audioAdvance + 0.04 * sceneTime;
    float lz = fract( zt );
    float zz = pow( G, lz );
    float w = smoothstep( 0.0, 1.0, lz );
    vec2  pp = p * 1.0;
    // The picture turns with the zoom: by one step over one stage, so that the coarser grid -- a step ahead --
    // stands at the wrap exactly where the finer one begins.  Until 03.12.2026 the finer grid was not turned at all
    // and the coarser one by the whole step: at every wrap the picture turned back by the step in one frame (the
    // review bench with the scene alone for 78 s: a jump of 16 times its neighbourhood every 24 s).
    vec3 a = stage( rot2( -lz * stepAng ) * pp * zz, 0.0, G, stepAng );
    vec3 b = stage( rot2( ( 1.0 - lz ) * stepAng ) * pp * ( zz / G ), 0.0, G, stepAng );
    finish( mix( a, b, w ) * 1.15 );
}
