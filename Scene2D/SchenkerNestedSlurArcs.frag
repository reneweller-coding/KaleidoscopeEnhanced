#version 330 core
/*****************************************************************************\
 *                              SchenkerNestedSlurArcs.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SCHENKER NESTED SLUR ARCS: the layers of a Schenker analysis: arcs over arcs, each the prolongation of one note,
 *  from the surface of the melody to the fundamental structure; the picture shows nested arcs of photo strips in
 *  four layers that open and close like the skins of an onion.
 *
 *  The layers have spans of one, two, four and eight units, and the arcs are mirrored below the baseline so that
 *  the picture is filled.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell       -> the number of layers that are drawn and their thickness
 *    audioHarmAdvance -> the arcs' position slides along the baseline: a chord change carries it on (integrated)
 *    sceneAdvance     -> the slide goes on with the music between the changes (integrated)
 *    audioKick        -> the arcs light up (light only)
 *
 *  Knobs: sizeP (the smallest span), hueP.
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
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).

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
    float unit = 0.055 + 0.04 * clamp( sizeP, 0.0, 1.0 );
    float sl = 0.02 * sceneTime + 0.6 * audioHarmAdvance + 0.5 * sceneAdvance;
    vec2  q = vec2( p.x + sl * unit, abs( fract( p.y / 0.5 + 0.5 ) - 0.5 ) * 0.5 );
    vec3  col = imgLod( p * 0.85 + 0.5, 2.0 ) * 0.22;
    float sw = clamp( audioSwell, 0.0, 1.0 );
    for ( int l = 0; l < 4; ++l )
    {
        float fl = float( l );
        float span = unit * exp2( fl );
        float i = floor( q.x / span );
        float cx = ( i + 0.5 ) * span;
        float R = 0.5 * span;
        float d = abs( length( vec2( q.x - cx, q.y ) ) - R * 0.96 );
        float th = ( 0.008 + 0.006 * fl ) * ( 0.7 + 0.8 * sw );
        float on = smoothstep( 0.0, 1.0, 0.45 + 0.9 * sw + 0.4 * ( 3.0 - fl ) * 0.5 );
        float al = ( 1.0 - smoothstep( th * 0.6, th, d ) ) * on * step( q.y, R );
        vec3  c = imgLod( vec2( cx - sl * unit, 0.5 * R ) * 0.85 + 0.5, 1.2 + 0.6 * fl );
        c = mix( vec3( luma( c ) ), c, 1.4 );
        float inner = 1.0 - smoothstep( R * 0.96 - th, R * 0.96 - th * 0.5, length( vec2( q.x - cx, q.y ) ) );
        col = mix( col, c * 0.8, inner * 0.3 * on );
        col = mix( col, c * ( 1.3 + 0.45 * clamp( audioKick, 0.0, 1.0 ) ), al );
    }
    finish( col );
}
