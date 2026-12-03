#version 330 core
/*****************************************************************************\
 *                              KinetoscopePeepholeIris.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  KINETOSCOPE PEEPHOLE IRIS: the view through the eyepiece of a kinetoscope: a round cut-out shows the photo, at
 *  the edge there are veils and the rim of a lens, and the cut-out wanders on a lemniscate; up to four eyepieces
 *  interlock, each of them swelling and shrinking in its own slow rhythm.
 *
 *  Audio Reactivity (structure, not only light):
 *    sceneAdvance -> the eyepieces wander on the lemniscate: the music carries them (integrated)
 *    audioSwell   -> the common size of the eyepieces
 *    audioKick    -> the brass rims flash (light only)
 *
 *  Knobs: sizeP (the eyepieces' base size), hueP.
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
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).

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
    float t = 0.035 * sceneTime + 1.0 * sceneAdvance;
    float R = 0.24 + 0.2 * clamp( sizeP, 0.0, 1.0 ) + 0.07 * clamp( audioSwell, 0.0, 1.0 );
    float cover = 0.0;
    vec3  acc = vec3( 0.0 );
    for ( int k = 0; k < 4; ++k )
    {
        float ph = t + 1.5708 * float( k );
        float den = 1.0 + sin( ph ) * sin( ph );
        vec2  cen = vec2( 0.62 * cos( ph ) / den, 0.45 * sin( ph ) * cos( ph ) / den );
        float rk = R * ( 0.65 + 0.35 * sin( 0.17 * sceneTime + 1.9 * float( k ) ) );
        vec2  d = p - cen;
        float dl = length( d ) / rk;
        float w = 1.0 - smoothstep( 0.85, 1.0, dl );
        float rim = smoothstep( 0.82, 0.94, dl ) * ( 1.0 - smoothstep( 0.96, 1.02, dl ) );
        vec3  c = imgLod( p * 0.85 + 0.5 + 0.02 * vec2( sin( ph ), cos( ph ) ), 0.5 );
        c *= 1.0 - 0.5 * dl * dl;
        c = mix( c, vec3( 0.9, 0.8, 0.6 ) * luma( c ), 0.5 * smoothstep( 0.5, 1.0, dl ) );
        c += ( 0.25 + 0.4 * clamp( audioKick, 0.0, 1.0 ) ) * rim * vec3( 0.9, 0.85, 0.7 );
        acc = max( acc, c * ( w + rim * 0.6 ) );
        cover = max( cover, w );
    }
    vec3 bg = imgLod( p * 0.8 + 0.5, 2.2 ) * 0.2;
    finish( max( acc, bg ) * 1.2 );
}
