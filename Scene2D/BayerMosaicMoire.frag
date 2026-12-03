#version 330 core
/*****************************************************************************\
 *                              BayerMosaicMoire.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  BAYER MOSAIC MOIRE: the photo through the colour-filter grid of a sensor and a deliberately naive demosaic:
 *  where the picture has detail near the grid's frequency the well-known false colours and zipper patterns appear,
 *  here as a maze that shifts as the photo slides through the grid frequency.
 *
 *  Each sensor pixel keeps one colour channel; the other two are averaged from the neighbours that have them.
 *
 *  Audio Reactivity (structure, not only light):
 *    sceneAdvance -> the photo's slow zoom through the grid frequency: the music carries it (integrated)
 *    audioSwell   -> the strength of the false colours
 *
 *  Knobs: sizeP (the sensor pixel size), hueP.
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

/**  The value a sensor pixel keeps: one colour channel of the photo, chosen by its place in the Bayer grid.
 *
 * @param ij   The sensor cell. (in)
 * @param uvc  The photo coordinate of the cell's centre. (in)
 *
 * @return
 *   The kept channel.
 **/
float bayerVal( ivec2 ij, vec2 uvc )
{
    vec3 c = imgLod( uvc, 0.0 );
    bool ex = ( ij.x & 1 ) == 0;
    bool ey = ( ij.y & 1 ) == 0;
    return ( ex && ey ) ? c.r : ( ( !ex && !ey ) ? c.b : c.g );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  fc = gl_FragCoord.xy;
    float s = ( 2.2 + 2.2 * clamp( sizeP, 0.0, 1.0 ) ) * resolution.y / 270.0;
    float z = 0.8 + 0.35 * sin( 0.025 * sceneTime + 0.6 * sceneAdvance );
    vec2  p = screenP();
    ivec2 ij0 = ivec2( floor( fc / s ) );
    vec3  acc = vec3( 0.0 );
    vec3  cnt = vec3( 0.0 );
    for ( int dy = -1; dy <= 1; ++dy )
        for ( int dx = -1; dx <= 1; ++dx )
        {
            ivec2 ij = ij0 + ivec2( dx, dy );
            vec2  pc = ( ( vec2( ij ) + 0.5 ) * s - 0.5 * resolution ) / resolution.y;
            float v = bayerVal( ij, pc * z + 0.5 );
            bool  ex = ( ij.x & 1 ) == 0;
            bool  ey = ( ij.y & 1 ) == 0;
            if ( ex && ey )
            {
                acc.r += v;
                cnt.r += 1.0;
            }
            else if ( !ex && !ey )
            {
                acc.b += v;
                cnt.b += 1.0;
            }
            else
            {
                acc.g += v;
                cnt.g += 1.0;
            }
        }
    vec3 col = acc / max( cnt, vec3( 1.0 ) );
    vec3 ref = imgLod( ( fc - 0.5 * resolution ) / resolution.y * z + 0.5, 0.8 );
    col = mix( ref, col, 0.45 + 0.55 * clamp( audioSwell, 0.0, 1.0 ) );
    finish( col * 1.15 );
}
