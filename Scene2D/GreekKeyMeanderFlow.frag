#version 330 core
/*****************************************************************************\
 *                              GreekKeyMeanderFlow.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  GREEK KEY MEANDER FLOW: the meander: a right-angled band that follows itself and never ends; the photo flows
 *  along the band, and the band runs through the picture with a changing winding.
 *
 *  Bands of meander lie one over another in alternating mirror images; inside the key the photo runs in the band's
 *  direction, outside it is dimmed, and the cell size breathes slowly.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance     -> the flow along the band (integrated)
 *    audioHarmAdvance -> the winding (the cell size breathes with the harmony) (integrated)
 *
 *  Knobs: sizeP (the size of the keys), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;        ///< Seconds since this scene was activated.
uniform float sceneAdvance;     ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;     ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                ///< backwards).
uniform float audioLevel;       ///< Overall loudness, 0..1.
uniform float audioValence;     ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue;   ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).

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
/**  Distance from a point to a line segment.
 *
 * @param p  The point. (in)
 * @param a  One end of the segment. (in)
 * @param b  The other end. (in)
 *
 * @return
 *   The distance.
 **/
float sdSeg( vec2 p, vec2 a, vec2 b )
{
    vec2  pa = p - a, ba = b - a;
    float h = clamp( dot( pa, ba ) / dot( ba, ba ), 0.0, 1.0 );
    return length( pa - ba * h );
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

/**  The distance of a point in the unit cell to the line of the Greek key.
 *
 * @param f  The point in the unit cell. (in)
 *
 * @return
 *   The distance.
 **/
float keyd( vec2 f )
{
    vec2  P0 = vec2( 0.0, 0.15 );
    vec2  P1 = vec2( 0.0, 0.92 );
    vec2  P2 = vec2( 0.82, 0.92 );
    vec2  P3 = vec2( 0.82, 0.32 );
    vec2  P4 = vec2( 0.3, 0.32 );
    vec2  P5 = vec2( 0.3, 0.7 );
    vec2  P6 = vec2( 0.56, 0.7 );
    float d = sdSeg( f, P0, P1 );
    d = min( d, sdSeg( f, P1, P2 ) );
    d = min( d, sdSeg( f, P2, P3 ) );
    d = min( d, sdSeg( f, P3, P4 ) );
    d = min( d, sdSeg( f, P4, P5 ) );
    d = min( d, sdSeg( f, P5, P6 ) );
    d = min( d, sdSeg( f, vec2( 0.0, 0.15 ), vec2( 1.0, 0.15 ) ) );
    return d;
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float S = ( 0.2 + 0.15 * clamp( sizeP, 0.0, 1.0 ) )
              * ( 1.0 + 0.15 * sin( 0.04 * audioHarmAdvance + 0.02 * sceneTime ) );
    vec2  q = p / S;
    float row = floor( q.y );
    vec2  f = vec2( fract( q.x ), fract( q.y ) );
    float flip = mod( row, 2.0 );
    if ( flip > 0.5 )
        f = vec2( 1.0 - f.x, 1.0 - f.y );
    float d = keyd( f );
    float wd = 0.05;
    float line = 1.0 - smoothstep( wd * 0.7, wd, d );
    float glow = exp( -d * 12.0 ) * 0.4;
    float flow = 0.02 * audioAdvance + 0.03 * sceneTime;
    vec2  pf = p + vec2( flow * ( flip > 0.5 ? -1.0 : 1.0 ), 0.0 );
    vec3  c = imgLod( pf * 0.85 + 0.5, 0.5 );
    vec3  bg = imgLod( p * 0.85 + 0.5, 2.5 ) * 0.2;
    vec3  col = bg + c * line * 1.3 + c * glow * 0.7;
    finish( col );
}
