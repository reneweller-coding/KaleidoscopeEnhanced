#version 330 core
/*****************************************************************************\
 *                              AiryPixelResolution.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  AIRY PIXEL RESOLUTION: the photo as a grid of Airy discs: every cell shows the colour of the photo at its centre
 *  as a bright disc with diffraction rings.
 *
 *  The aperture opens and closes: with a small aperture the picture is a carpet of broad overlapping discs, with a
 *  large one it clears up into sharp points.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the aperture
 *    audioAdvance    -> the grid drifts slowly (integrated)
 *
 *  Knobs: cellP (the grid's size), hueP.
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

/**  The Airy pattern (2 J1(x) / x)^2.
 *
 * @param x  The argument. (in)
 *
 * @return
 *   The intensity, 1 at the centre.
 **/
float airyDisc( float x )
{
    x = abs( x );
    if ( x < 2.0 )
    {
        float y = x * x;
        float j = 0.5 - y / 16.0 + y * y / 384.0;
        return 4.0 * j * j;
    }
    float j1 = sqrt( 2.0 / ( 3.14159265 * x ) ) * cos( x - 2.3561945 );
    return 4.0 * j1 * j1 / ( x * x );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float t = sceneTime * 0.05 + 0.6 * audioAdvance;
    float N = 16.0 + 24.0 * ( 1.0 - clamp( cellP, 0.0, 1.0 ) );
    vec2  q = p * N + vec2( 0.3 * sin( t ), 0.2 * cos( t * 1.3 ) );
    vec2  g = floor( q );
    float k = 2.0 + 9.0 * clamp( audioSwell, 0.0, 1.0 );
    vec3  sum = vec3( 0.0 );
    float ws = 0.0;
    for ( int j = -1; j <= 1; ++j )
    {
        for ( int i = -1; i <= 1; ++i )
        {
            vec2  c = g + vec2( float( i ), float( j ) ) + 0.5;
            float w = airyDisc( k * length( q - c ) );
            vec3  pc = imgLod( ( c - vec2( 0.3 * sin( t ), 0.2 * cos( t * 1.3 ) ) ) / N * 0.8 + 0.5, 1.5 );
            sum += pc * w;
            ws += w;
        }
    }
    vec3 col = sum / max( ws, 0.05 ) * clamp( ws * 1.4, 0.1, 1.1 );
    finish( col );
}
