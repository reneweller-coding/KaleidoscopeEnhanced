#version 330 core
/*****************************************************************************\
 *                              DevilStaircasePhotoWarp.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  DEVIL STAIRCASE PHOTO WARP: Cantor's devil's staircase as a coordinate: the photo stays unchanged over countless
 *  gaps and only moves on the dust, continuous and yet a staircase of plateaus; across the picture the photo hangs
 *  in vertical curtains, flat in x on every plateau and sliding in y, the steps small and numberless.
 *
 *  The number of levels of the staircase follows the spectral spread (the finer steps come in smoothly), the
 *  staircase drifts slowly with the drive of the music.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSpread     -> the depth of the staircase (finer steps fading in)
 *    audioAdvance    -> the staircase drifts (integrated)
 *
 *  Knobs: slopeP (how far the photo is carried by the staircase), hueP.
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

uniform float slopeP; ///< Slope knob: how far the photo is carried by the staircase, 0..1.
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

/**  Cantor's function on 0..1 evaluated to a whole number of levels, the rest of the way linear (continuous).
 *
 * @param x  The coordinate, 0..1. (in)
 * @param n  The number of levels, 0..9. (in)
 *
 * @return
 *   The staircase value, 0..1.
 **/
float cantorF( float x, int n )
{
    float c = 0.0, w = 0.5;
    for ( int i = 0; i < 9; ++i )
    {
        if ( i >= n )
            break;
        if ( x < 1.0 / 3.0 )
            x *= 3.0;
        else if ( x < 2.0 / 3.0 )
            return c + w;
        else
        {
            c += w;
            x = 3.0 * x - 2.0;
        }
        w *= 0.5;
    }
    return c + 2.0 * w * x;
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float asp = resolution.x / resolution.y;
    float X = p.x / asp + 0.5 + 0.02 * audioAdvance + 0.005 * sceneTime;
    X = 1.0 - abs( fract( X * 0.5 ) * 2.0 - 1.0 );
    float D = 3.0 + 5.0 * clamp( audioSpread, 0.0, 1.0 );
    int   n0 = int( floor( D ) );
    float cx = mix( cantorF( X, n0 ), cantorF( X, n0 + 1 ), fract( D ) );
    float k = 0.5 + 1.1 * clamp( slopeP, 0.0, 1.0 );
    vec2  uv = vec2( ( cx - 0.5 ) * k * asp * 0.8 + 0.5, p.y * 0.8 + 0.5 );
    float step0 = abs( cantorF( X + 0.002, n0 + 1 ) - cantorF( X - 0.002, n0 + 1 ) );
    finish( imgLod( uv, 0.7 + 1.0 * clamp( step0 * 30.0, 0.0, 2.0 ) ) * 1.08 );
}
