#version 330 core
/*****************************************************************************\
 *                              ComaFlareField.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  COMA FLARE FIELD: coma: every bright point of the photo away from the optical axis turns into a comet-shaped
 *  blur with a tail that points radially outward, and the blurs grow with the distance from the axis; the axis
 *  wanders.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioMelodyPitch -> the axis wanders with the melody (smoothed)
 *    audioSwell      -> the coma's width
 *    audioPhase      -> the axis's slow drift (integrated)
 *
 *  Knobs: reachP (the base length of the tails), hueP.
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
uniform float audioMelodyPitch; ///< Pitch of the melody, 0..1 over the tracked range.

uniform float reachP; ///< Reach knob: the base length of the tails, 0..1.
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
    vec2  uv = p * 0.8 + 0.5;
    float t = sceneTime * 0.1 + 0.8 * audioPhase;
    vec2  ax = 0.25 * vec2( sin( 0.6 * t ), cos( 0.4 * t ) )
               + 0.1 * vec2( clamp( audioMelodyPitch, 0.0, 1.0 ) - 0.5, 0.0 );
    vec2  d = p - ax;
    float r = length( d );
    vec2  dir = d / max( r, 1e-3 );
    float reach = ( 0.05 + 0.18 * clamp( reachP, 0.0, 1.0 ) ) * ( 0.5 + 1.2 * r )
                  * ( 0.6 + 0.8 * clamp( audioSwell, 0.0, 1.0 ) );
    vec3  base = imgLod( uv, 0.5 ) * 0.55;
    vec3  acc = vec3( 0.0 );
    float ws = 0.0;
    for ( int i = 0; i < 12; ++i )
    {
        float s = float( i ) / 11.0;
        float w = 1.0 - s;
        vec2  q = uv + dir * s * reach * 0.8
                  + vec2( -dir.y, dir.x ) * ( s * s ) * reach * 0.25 * sin( 1.0 + 0.0 * float( i ) );
        vec3  c = imgLod( q, 0.5 + 2.0 * s );
        float hi = smoothstep( 0.45, 0.85, luma( c ) );
        acc += c * hi * w;
        ws += w;
    }
    vec3 col = base + acc / ws * 1.1;
    finish( col );
}
