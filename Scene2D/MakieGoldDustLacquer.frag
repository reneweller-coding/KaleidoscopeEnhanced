#version 330 core
/*****************************************************************************\
 *                              MakieGoldDustLacquer.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MAKI-E GOLD DUST LACQUER: maki-e: gold dust on lacquer, sprinkled in layers and lacquered over; the photo
 *  appears as dust whose density is its brightness, and the depth of the lacquer lets the dust clouds blur away in
 *  the dark.
 *
 *  Three layers lie at different depths: the nearest is sharp and bright, the deeper ones are blurred and dim.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the depth of the lacquer (how far the deep layers are blurred)
 *    audioAdvance -> the dust drifts slowly (integrated)
 *
 *  Knobs: sizeP (the grain of the dust), hueP.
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
/**  Pseudo-random 2D vector (each 0..1) from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   Two pseudo-random numbers 0..1.
 **/
vec2 hash22( vec2 p )
{
    vec3 p3 = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.xx + p3.yz ) * p3.zy );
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

/**  One layer of gold dust: round grains on a jittered net, density from the photo, blurred by the layer's depth.
 *
 * @param fc     The pixel coordinate. (in)
 * @param px     The pixel scale (render height / 270). (in)
 * @param G      The grain size per 270 lines. (in)
 * @param blur   The blur (mip level) of the layer. (in)
 * @param seed   The layer's seed. (in)
 * @param drift  The drift of the layer. (in)
 * @param tint   The gold tint. (in)
 *
 * @return
 *   The layer's colour.
 **/
vec3 dustLayer( vec2 fc, float px, float G, float blur, float seed, vec2 drift, vec3 tint )
{
    vec2  g = ( fc + drift ) / ( G * px );
    vec2  ci = floor( g );
    vec2  f = fract( g ) - 0.5;
    float hh = hash21( ci + seed );
    vec2  jit = ( hash22( ci + seed + 3.0 ) - 0.5 ) * 0.5;
    float d = length( f - jit );
    vec2  pc = ( ci + 0.5 ) * G * px - drift;
    vec3  c = imgLod( ( pc - 0.5 * resolution ) / resolution.y * 0.85 + 0.5, 1.0 + blur );
    float l = luma( c );
    float on = smoothstep( hh - 0.05, hh + 0.05, l * l * l * 1.15 );
    float rr = 0.2 + 0.2 * hash21( ci + seed + 9.0 );
    float disc = 1.0 - smoothstep( rr * ( 1.0 + 0.3 * blur ), rr * ( 1.0 + 0.3 * blur ) + 0.12 + 0.2 * blur, d );
    return tint * mix( vec3( 1.0 ), c * 1.4, 0.3 ) * on * disc;
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  fc = gl_FragCoord.xy;
    float px = resolution.y / 270.0;
    float G = 2.2 + 2.0 * clamp( sizeP, 0.0, 1.0 );
    float depth = 0.5 + 0.5 * clamp( audioSwell, 0.0, 1.0 );
    vec2  dr = vec2( 0.3, 0.1 ) * ( 0.04 * audioAdvance + 0.05 * sceneTime ) * px;
    vec3  gold = vec3( 1.0, 0.8, 0.4 );
    vec3  col = vec3( 0.025, 0.012, 0.01 );
    vec2  uv = ( fc - 0.5 * resolution ) / resolution.y;
    col += vec3( 0.06, 0.02, 0.01 ) * smoothstep( 0.7, 0.0, length( uv + vec2( 0.2, -0.2 ) ) );
    col += dustLayer( fc, px, G * 1.6, 2.0 * depth, 31.0, dr * 0.4, gold * 0.35 );
    col += dustLayer( fc, px, G * 1.3, 1.0 * depth, 17.0, dr * 0.7, gold * 0.6 );
    col += dustLayer( fc, px, G, 0.0, 5.0, dr, gold * 1.3 );
    finish( col );
}
