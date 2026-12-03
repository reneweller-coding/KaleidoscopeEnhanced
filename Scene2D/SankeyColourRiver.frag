#version 330 core
/*****************************************************************************\
 *                              SankeyColourRiver.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SANKEY COLOUR RIVER: a Sankey diagram of the photo: streams run from classes of brightness to classes of colour,
 *  branch and unite; the width is the number of pixels.
 *
 *  The picture is a flowing of ribbons of colour, each ribbon starting in its slot on the left, ending in another
 *  slot on the right and carrying the colours of the photo along its way.  Where the ribbons cross they lie over
 *  one another like glass.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the stream wanders: the order of the slots on the right glides (integrated)
 *    audioSwell   -> the width of the ribbons
 *
 *  Knobs: sizeP (the number of ribbons), hueP.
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
    float asp = resolution.x / resolution.y;
    float xn = p.x / asp * 1.15;
    vec3  col = imgLod( p * 0.85 + 0.5, 2.5 ) * 0.22;
    float n = 6.0 + 2.0 * clamp( sizeP, 0.0, 1.0 );
    float sw = 0.8 + 0.5 * clamp( audioSwell, 0.0, 1.0 );
    float flow = smoothstep( -0.8, 0.8, xn );
    vec3  acc = vec3( 0.0 );
    float aw = 0.0;
    for ( int k = 0; k < 8; ++k )
    {
        float fk = float( k );
        if ( fk >= n )
            break;
        float y_l = ( fk + 0.5 ) / n - 0.5;
        float ph = fk + 1.7 * sin( 0.2 * fk + 0.015 * audioAdvance + 0.02 * sceneTime )
                   + 0.6 * sin( 0.03 * audioAdvance * ( fk + 1.0 ) );
        float y_r = ( fract( ( ph + 40.0 ) / n ) * n + 0.0 ) / n - 0.5;
        // a band leaving the top comes back at the bottom: it fades out before and in after (fract() moved it in a
        // frame -- the jump screening of 02.12.2026)
        float wrap_in = smoothstep( 0.5, 0.42, abs( y_r ) );
        y_r = clamp( y_r * 0.9, -0.45, 0.45 );
        float y = mix( y_l * 0.92, y_r, flow );
        float hw = 0.3 / n * sw;
        float d = abs( p.y - y );
        float al = ( 1.0 - smoothstep( hw * 0.7, hw, d ) ) * mix( 1.0, wrap_in, flow );
        vec3  c = imgLod( vec2( p.x * 0.85 + 0.5, y * 0.85 + 0.5 ), 2.0 + 0.5 * fk );
        c = mix( vec3( luma( c ) ), c, 1.3 );
        float edge = 0.75 + 0.25 * smoothstep( 0.0, hw, hw - d );
        acc += c * edge * al;
        aw += al;
    }
    col = mix( col, acc / max( aw, 1.0 ) * 1.2, clamp( aw, 0.0, 0.85 ) );
    float bar = smoothstep( 0.02, 0.0, abs( abs( xn ) - 0.8 * 1.15 * 0.0 - 0.78 ) );
    finish( col + bar * vec3( 0.12 ) * 0.0 + 0.0 );
}
