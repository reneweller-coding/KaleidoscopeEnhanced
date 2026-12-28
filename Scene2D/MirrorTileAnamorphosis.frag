#version 330 core
/*****************************************************************************\
 *                              MirrorTileAnamorphosis.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MIRROR TILE ANAMORPHOSIS: a field of curved mirror tiles -- cylinder, cone and sphere in turn: the photo is
 *  unfolded differently from every viewpoint; where the mirrors stand right (the curvature passes the value that
 *  undoes the distortion) the picture snaps together, tile by tile in a wave, and then falls apart again.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the curvature of the mirrors
 *    audioHarmAdvance -> the wave in which the tiles come right moves with the harmony (continuous)
 *
 *  Knobs: cellsP (how many tiles), hueP.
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
uniform float audioChromaHue;   ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                                ///< 0..1 level.
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).

uniform float cellsP; ///< Cells knob: how many tiles, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    float N = 1.6 + 2.0 * clamp( cellsP, 0.0, 1.0 );
    vec2  q = p * N;
    vec2  cell = floor( q );
    vec2  f = fract( q ) - 0.5;
    float kind = mod( cell.x + 2.0 * cell.y, 3.0 );
    float cur = 0.15
                + 0.85
                      * ( 0.5
                          + 0.5
                                * sin( 0.4 * audioHarmAdvance - 0.9 * cell.x - 0.7 * cell.y
                                       + 2.0 * clamp( audioSwell, 0.0, 1.0 ) ) );
    float right = exp( -pow( ( cur - 0.5 ) / 0.12, 2.0 ) );
    vec2  base = ( cell + 0.5 ) / N * 0.8 + 0.5;
    vec2  d = f * 2.0;
    vec2  refl;
    if ( kind < 0.5 )
        refl = vec2( d.x * ( 1.0 + 1.4 * cur ), d.y * 0.4 );
    else if ( kind < 1.5 )
    {
        float r = length( d );
        refl = d / max( r, 0.05 ) * r * r * ( 1.0 + 1.6 * cur );
    }
    else
        refl = d * ( 1.0 + 1.2 * cur ) / ( 1.0 + 0.8 * dot( d, d ) );
    vec2 ideal = d * 0.55;
    vec2 uv = base + mix( refl, ideal, right ) * 0.5 / N * 3.0;
    vec3 col = imgLod( uv, 0.5 ) * ( 0.7 + 0.45 * ( 1.0 - dot( d, d ) * 0.25 ) );
    col *= 1.0 - 0.2 * smoothstep( 0.42, 0.5, max( abs( f.x ), abs( f.y ) ) );
    finish( col * ( 1.0 + 0.1 * right ) );
}
