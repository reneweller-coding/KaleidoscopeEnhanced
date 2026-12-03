#version 330 core
/*****************************************************************************\
 *                              TerdragonCurveFoldCarpet.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TERDRAGON CURVE FOLD CARPET: the terdragon curve: a fractal of threefold folding that fills a surface with
 *  hexagons; the photo lies in the folds, and the number of levels wanders.
 *
 *  The plane is folded by a threefold mirror, turned by thirty degrees and magnified by the square root of three,
 *  again and again; the photo is read at the folded place, and two neighbouring depths are cross-faded.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSpread  -> the number of folding levels glides (smoothed)
 *    audioAdvance -> the carpet turns slowly (integrated)
 *
 *  Knobs: sizeP (the zoom), hueP.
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

/**  The plane folded by a threefold mirror.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The folded point.
 **/
vec2 fold3( vec2 p )
{
    float a = atan( p.y, p.x );
    float w = 2.0943951;
    float af = abs( mod( a + 0.5 * w, w ) - 0.5 * w );
    return length( p ) * vec2( cos( af ), sin( af ) );
}
/**  The photo read after n folds, turns and magnifications by the square root of three.
 *
 * @param p    The point. (in)
 * @param n    The number of folds. (in)
 * @param rot  The turn. (in)
 *
 * @return
 *   The colour.
 **/
vec3 terd( vec2 p, int n, float rot )
{
    vec2  q = rot2( rot ) * p;
    float sc = 1.0;
    for ( int i = 0; i < 8; ++i )
    {
        if ( i >= n )
            break;
        q = fold3( q );
        q = rot2( 0.5235988 ) * ( q * 1.7320508 ) - vec2( 0.5, 0.0 );
        sc *= 1.7320508;
    }
    return imgLod( q * 0.35 + 0.5, 0.6 + 0.0 );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP() * ( 0.8 + 1.0 * ( 1.0 - clamp( sizeP, 0.0, 1.0 ) ) );
    float nf = 2.0 + 4.0 * ( 0.5 + 0.5 * sin( 0.04 * sceneTime ) ) * ( 0.5 + 0.5 * clamp( audioSpread, 0.0, 1.0 ) )
               + 1.0 * clamp( audioSpread, 0.0, 1.0 );
    int   n0 = int( floor( nf ) );
    float f = smoothstep( 0.0, 1.0, fract( nf ) );
    float rot = 0.015 * audioAdvance + 0.02 * sceneTime;
    vec3  a = terd( p, n0, rot );
    vec3  b = terd( p, n0 + 1, rot );
    finish( mix( a, b, f ) * 1.1 );
}
