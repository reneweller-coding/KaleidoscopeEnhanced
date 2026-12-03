#version 330 core
/*****************************************************************************\
 *                              TruchetFlowLineArcs.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TRUCHET FLOW LINE ARCS: flow lines from Truchet arcs: quarter circles in tiles that join up to flowing lines;
 *  the photo sets the orientation, and the lines run along the tiles.
 *
 *  Every tile has two quarter arcs; which diagonal they join is chosen by the photo's brightness at the tile
 *  against a slowly moving threshold, with a soft change between the two, and light pulses run along the arcs.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSpread  -> the size of the tiles (smoothed)
 *    audioAdvance -> the pulses run along the lines and the threshold moves (integrated)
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

/**  The distance to the two quarter arcs of a Truchet tile (orientation o).
 *
 * @param f  The point in the tile. (in)
 * @param o  The tile's orientation 0 or 1. (in)
 *
 * @return
 *   The distance.
 **/
float arcD( vec2 f, float o )
{
    vec2  g = o < 0.5 ? f : vec2( 1.0 - f.x, f.y );
    float d1 = abs( length( g ) - 0.5 );
    float d2 = abs( length( g - vec2( 1.0 ) ) - 0.5 );
    return min( d1, d2 );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float S = ( 0.08 + 0.07 * clamp( sizeP, 0.0, 1.0 ) ) * ( 1.0 + 0.25 * clamp( audioSpread, 0.0, 1.0 ) );
    vec2  g = p / S;
    vec2  ci = floor( g );
    vec2  f = fract( g );
    float thr = 0.5 + 0.2 * sin( 0.03 * audioAdvance + 0.04 * sceneTime );
    float l = luma( imgLod( ( ci + 0.5 ) * S * 0.85 + 0.5, 2.0 ) ) + 0.18 * ( hash21( ci ) - 0.5 );
    float o = smoothstep( thr - 0.06, thr + 0.06, l );
    float d_a = arcD( f, 0.0 );
    float d_b = arcD( f, 1.0 );
    float w = 0.07;
    float line_a = 1.0 - smoothstep( w * 0.6, w, d_a );
    float line_b = 1.0 - smoothstep( w * 0.6, w, d_b );
    float line = mix( line_a, line_b, o );
    vec3  c = imgLod( p * 0.85 + 0.5, 0.8 );
    c = mix( vec3( luma( c ) ), c, 1.4 );
    float run = sin( 6.2831853
                     * ( 3.0 * ( f.x + f.y ) * 0.0 + atan( f.y - 0.5, f.x - 0.5 ) * 1.0 / 6.2831853 * 3.0
                         - 0.05 * audioAdvance * 3.0 - 0.1 * sceneTime ) );
    vec3  bg = imgLod( p * 0.85 + 0.5, 2.0 ) * 0.15;
    vec3  col = bg + c * line * ( 1.2 + 0.4 * run );
    finish( col );
}
