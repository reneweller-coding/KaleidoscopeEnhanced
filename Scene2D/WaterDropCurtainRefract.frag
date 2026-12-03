#version 330 core
/*****************************************************************************\
 *                              WaterDropCurtainRefract.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  WATER DROP CURTAIN REFRACT: a curtain of drops running down a pane: each drop bends the photo upside down and
 *  draws a trail of clear glass behind it; the rest of the pane is a misted ground that shows the photo only
 *  blurred, and the trails free it to sharp sight.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSpread     -> the number of drops
 *    audioAdvance    -> the fall (integrated)
 *    audioSwell      -> the drops' size
 *
 *  Knobs: dropsP (the base number of drops), hueP.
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
uniform float audioSpread;    ///< Spectral spread, 0..1.

uniform float dropsP; ///< Drops knob: the base number of drops, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

// ---- shared building blocks (texture pool, noise, shapes) ----
/**  Pseudo-random number 0..1 from a float.
 *
 * @param n  The input value. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash11( float n )
{
    return fract( sin( n * 127.1 ) * 43758.5453 );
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
    vec2  uv = p * 0.8 + 0.5;
    float run = 0.03 * sceneTime + 0.5 * audioAdvance;
    float nd = 8.0 + 10.0 * clamp( dropsP, 0.0, 1.0 ) + 8.0 * clamp( audioSpread, 0.0, 1.0 );
    float clear = 0.0;
    vec2  bend = vec2( 0.0 );
    float in_drop = 0.0;
    for ( int k = 0; k < 26; ++k )
    {
        float fk = float( k );
        float w = clamp( nd - fk, 0.0, 1.0 );
        float x0 = ( hash11( fk * 3.7 ) - 0.5 ) * 1.7;
        float sp = 0.4 + 0.6 * hash11( fk * 5.3 );
        float y0 = 0.6 - fract( run * sp + hash11( fk * 9.1 ) ) * 1.4;
        float rad = ( 0.018 + 0.02 * hash11( fk * 1.7 ) ) * ( 0.7 + 0.8 * clamp( audioSwell, 0.0, 1.0 ) );
        vec2  d = p - vec2( x0 + 0.02 * sin( 6.0 * y0 + fk ), y0 );
        float r = length( vec2( d.x, d.y * 0.8 ) );
        float trail = smoothstep( rad * 0.9, rad * 0.5, abs( d.x ) ) * smoothstep( 0.0, 0.05, d.y )
                      * smoothstep( 0.55, 0.0, d.y );
        clear = max( clear, w * trail );
        if ( r < rad * 1.2 )
        {
            bend -= w * d * 2.0 * smoothstep( rad * 1.2, rad * 0.6, r );
            in_drop = max( in_drop, w * smoothstep( rad * 1.2, rad * 0.9, r ) );
        }
    }
    float lod = 0.4 + 3.2 * ( 1.0 - clamp( clear, 0.0, 1.0 ) );
    vec3  col = imgLod( uv + bend * 0.8 * 0.8, mix( lod, 0.5, in_drop ) );
    col = mix( col * 0.92, col * 1.05, clear );
    col += 0.1 * in_drop;
    finish( col );
}
