#version 330 core
/*****************************************************************************\
 *                              DenimTwillDiagonalFade.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  DENIM TWILL DIAGONAL FADE: denim twill: blue warp and white weft in twill, washed out at the folds; the photo
 *  sets the degree of fading, and the diagonals run on.
 *
 *  Fine diagonal threads (warp indigo, weft pale) with the twill step, and fold lines (ridged noise) where the dye
 *  is worn off down to the white; the fading follows the photo's brightness.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the amount of fading
 *    audioAdvance -> the diagonals and the folds run (integrated)
 *
 *  Knobs: sizeP (the thread width), hueP.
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

/**  Pseudo-random number 0..1 from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash21( vec2 p )
{
    vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.x + p3.y ) * p3.z );
}
/**  Smooth 2D value noise, 0..1.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The noise value, 0..1.
 **/
float valueNoise2( vec2 p )
{
    vec2 i = floor( p ), f = fract( p );
    f = f * f * ( 3.0 - 2.0 * f );
    return mix( mix( hash21( i ), hash21( i + vec2( 1.0, 0.0 ) ), f.x ),
                mix( hash21( i + vec2( 0.0, 1.0 ) ), hash21( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}
/**  Fractal noise: octaves of value noise.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The fractal noise value, about 0..1.
 **/
float fbm( vec2 p )
{
    float v = 0.0, a = 0.5;
    for ( int i = 0; i < 5; ++i )
    {
        v += a * valueNoise2( p );
        p = mat2( 1.6, 1.2, -1.2, 1.6 ) * p + 2.3;
        a *= 0.5;
    }
    return v;
}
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
    vec2  fc = gl_FragCoord.xy;
    float px = resolution.y / 270.0;
    float T = ( 2.0 + 2.5 * clamp( sizeP, 0.0, 1.0 ) ) * px;
    float t = 0.02 * audioAdvance + 0.03 * sceneTime;
    vec2  g = ( fc + vec2( 0.0, 0.0 ) ) / T;
    vec2  ci = floor( g );
    vec2  f = fract( g ) - 0.5;
    float tw = mod( ci.x + ci.y, 3.0 ) < 1.0 ? 1.0 : 0.0;
    float thr = tw > 0.5 ? ( 0.6 + 0.4 * cos( f.y * 3.1416 ) ) : ( 0.6 + 0.4 * cos( f.x * 3.1416 ) );
    vec3  c = imgLod( p * 0.85 + 0.5, 1.0 );
    float fold = 1.0 - abs( fbm( p * 3.0 + vec2( t, 0.0 ) ) - 0.5 ) * 2.0;
    float fold2 = 1.0 - abs( fbm( p * 8.0 + vec2( 4.0, -t ) ) - 0.5 ) * 2.0;
    float fade = clamp( pow( fold, 5.0 ) * 0.9 + pow( fold2, 6.0 ) * 0.4 + 0.3 * ( luma( c ) - 0.4 ), 0.0, 1.0 )
                 * ( 0.4 + 0.8 * clamp( audioSwell, 0.0, 1.0 ) );
    vec3  indigo = vec3( 0.1, 0.18, 0.4 ) * ( 0.8 + 0.4 * valueNoise2( fc / px * 0.8 ) );
    vec3  white = vec3( 0.88, 0.9, 0.92 );
    vec3  warp = mix( indigo, white, fade * 0.9 );
    vec3  weft = mix( white * 0.9, white, 0.3 ) * ( 0.85 + 0.2 * valueNoise2( fc / px * 1.3 + 3.0 ) );
    vec3  col = ( tw > 0.5 ? warp : weft ) * thr;
    col = mix( col, col * ( 0.7 + 0.5 * c ), 0.35 );
    finish( col * 1.2 );
}
