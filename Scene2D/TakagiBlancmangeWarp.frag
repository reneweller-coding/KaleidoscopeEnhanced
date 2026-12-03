#version 330 core
/*****************************************************************************\
 *                              TakagiBlancmangeWarp.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TAKAGI BLANCMANGE WARP: the photo is displaced along the Takagi curve (the blancmange, continuous and
 *  differentiable nowhere): the edges run like coasts without a scale, new and jagged however far one looks in; the
 *  photo is shifted in x by the curve of y and in y by the curve of x, so the picture is a coast of ever finer
 *  bays.
 *
 *  The depth of the roughness follows the spectral spread (finer bays fading in), the amplitude the swell.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the amplitude of the displacement
 *    audioSpread     -> the depth of the roughness (finer bays fading in)
 *    audioAdvance    -> the curve drifts (integrated)
 *
 *  Knobs: scaleP (the size of the curve), hueP.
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
uniform float audioSpread;    ///< Spectral spread, 0..1.

uniform float scaleP; ///< Scale knob.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  The Takagi function (blancmange) of a coordinate, a number of levels deep, the last one faded in.
 *
 * @param x  The coordinate. (in)
 * @param D  The depth, real. (in)
 *
 * @return
 *   The curve's value (about 0..0.67).
 **/
float takagi( float x, float D )
{
    float s = 0.0, w = 1.0;
    for ( int i = 0; i < 9; ++i )
    {
        float act = clamp( D - float( i ), 0.0, 1.0 );
        float v = abs( fract( x * w + 0.5 ) - 0.5 );
        s += act * v / w;
        w *= 2.0;
    }
    return s;
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float sc = 1.0 + 3.0 * clamp( scaleP, 0.0, 1.0 );
    float D = 3.0 + 5.0 * clamp( audioSpread, 0.0, 1.0 );
    float t = 0.02 * audioAdvance + 0.005 * sceneTime;
    float A = ( 0.12 + 0.25 * clamp( audioSwell, 0.0, 1.0 ) );
    float dx = takagi( p.y * sc + t, D ) - 0.33;
    float dy = takagi( p.x * sc * 0.8 - t, D ) - 0.33;
    vec2  uv = ( p + A * vec2( dx, dy ) ) * 0.8 + 0.5;
    finish( imgLod( uv, 0.7 ) * 1.08 );
}
