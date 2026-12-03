#version 330 core
/*****************************************************************************\
 *                              MinkowskiQuestionMarkWarp.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MINKOWSKI QUESTION MARK WARP: Minkowski's question mark function, the Stern-Brocot sequence of fractions as a
 *  continuous map: the photo is rearranged in one direction so that all the fractions land at simple places; there
 *  are plateaus and knots at every rational, and the picture breaks up into curtains whose widths are those of
 *  continued fractions.
 *
 *  The depth follows the spectral spread (finer curtains fading in), the map drifts with the drive of the music.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSpread     -> the depth (finer curtains fading in)
 *    audioAdvance    -> the map drifts (integrated)
 *
 *  Knobs: slopeP (how far the photo is carried), hueP.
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

uniform float slopeP; ///< Slope knob: how far the photo is carried, 0..1.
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

/**  Minkowski's question mark function ?(x), a number of Stern-Brocot steps deep.
 *
 * @param x  The coordinate, 0..1. (in)
 * @param D  The depth, real (the last step blended in). (in)
 *
 * @return
 *   ?(x), 0..1.
 **/
float questionMark( float x, float D )
{
    vec2  lo = vec2( 0.0, 1.0 ), hi = vec2( 1.0, 1.0 );
    float rl = 0.0, rh = 1.0;
    float res = 0.5;
    for ( int i = 0; i < 11; ++i )
    {
        float act = clamp( D - float( i ), 0.0, 1.0 );
        vec2  mid = lo + hi;
        float xm = mid.x / mid.y;
        float rm = 0.5 * ( rl + rh );
        float nl = x < xm ? rl : rm, nh = x < xm ? rm : rh;
        if ( x < xm )
            hi = mid;
        else
            lo = mid;
        rl = mix( rl, nl, act );
        rh = mix( rh, nh, act );
    }
    return 0.5 * ( rl + rh );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float asp = resolution.x / resolution.y;
    float X = p.x / asp + 0.5 + 0.02 * audioAdvance + 0.005 * sceneTime;
    X = clamp( 1.0 - abs( fract( X * 0.5 ) * 2.0 - 1.0 ), 0.0001, 0.9999 );
    float D = 5.0 + 6.0 * clamp( audioSpread, 0.0, 1.0 );
    float q = questionMark( X, D );
    float k = 0.6 + 1.2 * clamp( slopeP, 0.0, 1.0 );
    vec2  uv = vec2( ( q - 0.5 ) * k * asp * 0.8 + 0.5, p.y * 0.8 + 0.5 );
    finish( imgLod( uv, 0.9 ) * 1.08 );
}
