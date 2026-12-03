#version 330 core
/*****************************************************************************\
 *                              PenroseStairLoopTiles.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PENROSE STAIR LOOP TILES: Penrose stairs: an impossible staircase that returns into itself; the photo lies on
 *  the steps, which lead endlessly upwards in a square, repeated in tiles.
 *
 *  Each tile holds a square ring of steps whose treads are bright and whose risers are dark; the brightness round
 *  the ring cycles four times, so that the ring seems to climb all the way round.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the steps run round the ring (integrated)
 *    audioSpread  -> the number of steps (smoothed)
 *
 *  Knobs: sizeP (the size of the tiles), hueP.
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
    float S = 0.5 + 0.35 * clamp( sizeP, 0.0, 1.0 );
    vec2  q = p / S;
    vec2  ci = floor( q + 0.5 );
    vec2  f = ( q - ci );
    float cheb = max( abs( f.x ), abs( f.y ) );
    float a = atan( f.y, f.x );
    float nst = 16.0 + 16.0 * clamp( audioSpread, 0.0, 1.0 );
    float run = 0.01 * audioAdvance + 0.02 * sceneTime;
    float u = a / 6.2831853 * nst + run * nst * 0.0 - run * 4.0;
    float k = floor( u );
    float fr = fract( u );
    float ring = smoothstep( 0.17, 0.2, cheb ) * ( 1.0 - smoothstep( 0.43, 0.46, cheb ) );
    float tread = smoothstep( 0.0, 0.05, fr ) * ( 1.0 - smoothstep( 0.62, 0.66, fr ) );
    float side = floor( mod( ( a + 3.1415927 + 0.785398 ) / 1.5707963, 4.0 ) );
    float rise = 0.55 + 0.45 * mod( k, 2.0 ) * 0.0;
    float cycle = 0.5 + 0.5 * cos( a * 1.0 - 0.0 );
    float b = 0.55 + 0.45 * ( 0.5 + 0.5 * cos( 4.0 * 0.0 + ( u / nst ) * 6.2831853 * 1.0 * 0.0 + a ) );
    float shade = tread > 0.5 ? 1.1 : 0.5;
    vec2  pc = ( ci * S ) + f * S;
    vec3  c = imgLod( pc * 0.85 + 0.5, 0.8 );
    c = mix( vec3( luma( c ) ), c, 1.3 );
    float ramp = 0.6 + 0.5 * fract( a / 6.2831853 * 4.0 + 0.5 - run * 2.0 );
    vec3  col = c * ( tread * 1.15 + ( 1.0 - tread ) * 0.45 ) * ramp;
    vec3  bg = imgLod( p * 0.85 + 0.5, 2.0 ) * 0.18;
    float inner = smoothstep( 0.17, 0.14, cheb );
    finish( mix( bg, col * 1.2, ring ) );
}
