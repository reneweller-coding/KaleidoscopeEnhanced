#version 330 core
/*****************************************************************************\
 *                              PrintGalleryConformalLoop.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PRINT GALLERY CONFORMAL LOOP: Escher's print gallery: a picture that contains itself, by a conformal map that is
 *  zoom and turn at the same time; the photo winds in a spiral towards the middle, each turn smaller and continuing
 *  the picture.
 *
 *  In log-polar coordinates the plane is turned and stretched (a multiplication by a complex number) so that one
 *  turn of the angle moves whole periods of the log radius; the photo goes in and out again in every period, so it
 *  closes round the middle and continues itself without a border.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSpread  -> the number of turns of the spiral (smoothed)
 *    audioAdvance -> the picture winds inwards (integrated)
 *
 *  Knobs: sizeP (the zoom ratio of one turn), hueP.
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
uniform float audioChromaHue; ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                              ///< 0..1 level.
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSpread;    ///< Spectral spread, 0..1 (0 a single tone .. 1 the whole range).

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

/**  The photo through the gallery's map.
 *
 * @param w      The place in log-polar coordinates: log radius, angle. (in)
 * @param L      The log of the zoom from the photo's rim to its middle. (in)
 * @param turns  How many periods one turn of the angle passes (whole, or the picture does not close). (in)
 * @param wind   The way inwards. (in)
 *
 * @return
 *   The photo's colour.
 **/
vec3 gallery( vec2 w, float L, float turns, float wind )
{
    float k = L * turns / 3.14159265; // a period is 2 L: in and out again
    vec2  z = vec2( w.x + k * w.y - wind, w.y - k * w.x );
    float depth = L * abs( fract( z.x / ( 2.0 * L ) ) * 2.0 - 1.0 );
    vec2  uv = exp( -depth ) * vec2( cos( z.y ), sin( z.y ) ) * 0.85 + 0.5;
    return imgLod( abs( fract( uv * 0.5 ) * 2.0 - 1.0 ), 0.6 );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float r = length( p ) + 1e-4;
    float th = atan( p.y, p.x );
    float L = log( 3.0 + 5.0 * clamp( sizeP, 0.0, 1.0 ) );
    float wind = 0.012 * audioAdvance + 0.02 * sceneTime;
    vec2  w = vec2( log( r ), th );
    // one turn or two, the wide sound fading the second spiral in
    vec3 c = mix( gallery( w, L, 1.0, wind ), gallery( w, L, 2.0, wind ),
                  smoothstep( 0.35, 0.75, clamp( audioSpread, 0.0, 1.0 ) ) );
    finish( c * 1.1 * smoothstep( 0.0, 0.03, r ) );
}
