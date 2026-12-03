#version 330 core
/*****************************************************************************\
 *                              SpectralSynthesisGlow.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SPECTRAL SYNTHESIS GLOW: the photo split into its spectrum like light through a prism foil -- the picture is
 *  taken apart into eight bands of wavelength, each band displaced a little further than the last, and added back
 *  together: every edge spreads into a rainbow, every highlight into a spectral smear, while flat areas stay their
 *  own colour.
 *
 *  The displacement turns and breathes.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioCentroid   -> how far the bands part (bright music: wider rainbows; smoothed by the swell)
 *    audioPhase      -> the direction of the split turns (integrated)
 *    audioKick       -> the brightest smears flash (light)
 *
 *  Knobs: splitP (the base split), glowP (how much the highlights bloom), photoP (how much of the plain photo
 *  stays),
 *  hueP.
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
uniform float audioCentroid;  ///< Spectral centroid (brightness of the sound), 0..1.

uniform float splitP; ///< Split knob: the base split, 0..1.
uniform float glowP;  ///< Glow / afterglow knob, 0..1.
uniform float photoP; ///< Photo knob: how much of the photo shows, 0..1.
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
    vec2  uv = p * 0.7 + 0.5;
    float ang = 0.05 * audioPhase + 0.03 * sceneTime;
    vec2  dir = vec2( cos( ang ), sin( ang ) );
    float split = ( 0.012 + 0.03 * clamp( splitP, 0.0, 1.0 ) )
                  * ( 0.6 + 0.8 * clamp( audioCentroid, 0.0, 1.0 ) * clamp( audioSwell + 0.3, 0.0, 1.0 ) );
    vec3  col = vec3( 0.0 ), wsum = vec3( 0.0 );
    for ( int i = 0; i < 8; ++i )
    {
        float t = float( i ) / 7.0;
        vec3  spec = clamp( vec3( 1.5 - abs( t * 4.0 - 0.6 ), 1.5 - abs( t * 4.0 - 2.0 ), 1.5 - abs( t * 4.0 - 3.4 ) ),
                            0.0, 1.0 );
        vec3  c = imgLod( uv + dir * split * ( t - 0.5 ) * 8.0, 0.3 + 1.5 * clamp( glowP, 0.0, 1.0 ) * t );
        col += c * spec;
        wsum += spec;
    }
    col /= wsum;
    vec3 plain = imgLod( uv, 0.3 );
    col = mix( col, plain, 0.2 + 0.5 * clamp( photoP, 0.0, 1.0 ) * 0.5 );
    float hi = smoothstep( 0.7, 1.0, luma( col ) );
    col += col * hi * 0.4 * ( 0.4 + clamp( audioKick, 0.0, 1.0 ) );
    finish( col );
}
