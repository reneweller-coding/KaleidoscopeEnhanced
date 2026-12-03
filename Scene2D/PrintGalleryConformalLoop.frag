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
 *  In log-polar coordinates the plane is sheared so that one turn of the angle moves one period of the log radius,
 *  and the photo is read at the wrapped place.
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
    float r = length( p ) + 1e-4;
    float th = atan( p.y, p.x );
    float L = log( 3.0 + 5.0 * clamp( sizeP, 0.0, 1.0 ) );
    float turns = 1.0 + 1.5 * clamp( audioSpread, 0.0, 1.0 );
    float k = L * turns / 6.2831853;
    float u = log( r );
    float up = u - k * th - 0.012 * audioAdvance - 0.02 * sceneTime;
    float um = mod( up, L ) - L;
    float r2 = exp( um + k * th ) * 1.0;
    vec2  z2 = r2 * vec2( cos( th ), sin( th ) );
    vec2  uvz = z2 * 0.85 + 0.5;
    uvz = abs( fract( uvz * 0.5 ) * 2.0 - 1.0 );
    vec3  c = imgLod( uvz, 0.6 + 0.0 );
    float seam = 1.0
                 - smoothstep( 0.0, 0.04, abs( fract( up / L ) - 0.0 ) * 0.0 + 0.5 - abs( fract( up / L ) - 0.5 ) )
                       * 0.0;
    float edge = smoothstep( 0.0, 0.02, min( fract( up / L ), 1.0 - fract( up / L ) ) );
    finish( c * ( 0.65 + 0.35 * edge ) * 1.1 * smoothstep( 0.0, 0.03, r ) );
}
