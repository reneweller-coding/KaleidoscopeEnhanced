#version 330 core
/*****************************************************************************\
 *                              ChandelierCrystalDrops.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CHANDELIER CRYSTAL DROPS: rows of crystal drops hanging in a chandelier: every drop bends the photo into a beam,
 *  turns it over and scatters points of light; the rows sway and the drops catch the picture behind them, one after
 *  another, while between them it shows dimmed.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase      -> the swaying of the rows (integrated)
 *    audioSwell      -> the drops' brightness and size
 *
 *  Knobs: dropsP (how many drops per row), hueP.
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

uniform float dropsP; ///< Drops knob: how many drops per row, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    float t = 0.15 * sceneTime + 1.2 * audioPhase;
    float N = 8.0 + 10.0 * clamp( dropsP, 0.0, 1.0 );
    vec3  col = imgLod( uv, 2.5 ) * 0.55;
    vec3  glint = vec3( 0.0 );
    for ( int row = 0; row < 4; ++row )
    {
        float fr = float( row );
        float ry = 0.35 - 0.2 * fr;
        float sway = 0.04 * sin( t * ( 0.8 + 0.2 * fr ) + fr );
        float xq = ( p.x + sway ) * N * 0.7 + 0.5 * fr;
        float i = floor( xq );
        float fx = fract( xq ) - 0.5;
        float len = 0.12 + 0.05 * hash21( vec2( i, fr ) );
        vec2  d = vec2( fx / ( N * 0.7 ) * 1.0, p.y - ( ry - len * 0.5 ) );
        float rx = 0.018 * ( 0.7 + 0.6 * clamp( audioSwell, 0.0, 1.0 ) );
        float shape = smoothstep( 1.0, 0.8, length( vec2( d.x / rx, d.y / ( len * 0.5 ) ) ) );
        if ( shape > 0.0 )
        {
            vec2 l = vec2( d.x / rx, d.y / ( len * 0.5 ) );
            vec2 uv2 = vec2( 0.5 ) - vec2( l.x * 0.2, -l.y * 0.3 ) - ( p * 0.8 + 0.5 - 0.5 ) * 0.5 * 0.0
                       + ( uv - 0.5 ) * 0.5;
            col = mix( col, imgLod( uv2, 0.8 ) * 1.4, shape );
            // the selection fades into the next one over the interval instead of switching in a frame (the jump
            // screening of 02.12.2026)
            float gsel = t * 3.0;
            glint += shape
                     * mix( smoothstep( 0.7, 0.9, hash21( vec2( i * 3.1, fr + floor( gsel ) ) ) ),
                            smoothstep( 0.7, 0.9, hash21( vec2( i * 3.1, fr + floor( gsel ) + 1.0 ) ) ),
                            smoothstep( 0.0, 1.0, fract( gsel ) ) )
                     * 0.4;
        }
    }
    finish( col + glint );
}
