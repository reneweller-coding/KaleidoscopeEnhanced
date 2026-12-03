#version 330 core
/*****************************************************************************\
 *                              BullseyeMirrorRings.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  BULLSEYE MIRROR RINGS: concentric rings in which every second one inverts the photo on a circle (turned inside
 *  out radially): the middle is the plain photo, and the rings change between the mirror image and the plain image,
 *  so that the picture reads from the centre outward as photo, reflection, photo again; the rings run outward with
 *  the drive of the music and their number follows the spectral spread.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSpread     -> the number of rings
 *    audioAdvance    -> the rings run outward (integrated)
 *
 *  Knobs: zoomP (the zoom into the photo), hueP.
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

uniform float zoomP; ///< Zoom knob, 0..1.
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
    float r = length( p ) + 0.0005, a = atan( p.y, p.x );
    float N = ( 3.5 + 5.0 ) * ( 0.6 + 0.8 * clamp( audioSpread, 0.0, 1.0 ) );
    float s = r * N - 0.03 * audioAdvance - 0.01 * sceneTime;
    float k = floor( s );
    float f = fract( s );
    float rk = ( k + 0.0 + 0.03 * audioAdvance + 0.01 * sceneTime ) / N;
    float rr = mod( k, 2.0 ) < 0.5 ? r : ( 2.0 * ( k + 0.5 + 0.03 * audioAdvance + 0.01 * sceneTime ) / N - r );
    vec2  q = abs( rr ) * vec2( cos( a ), sin( a ) ) * ( 0.7 + 0.9 * clamp( zoomP, 0.0, 1.0 ) );
    vec3  c = imgLod( q * 0.8 + 0.5, 0.7 );
    float joint = smoothstep( 0.0, 0.05, f ) * smoothstep( 1.0, 0.95, f );
    finish( c * ( 0.7 + 0.3 * joint ) * 1.08 );
}
