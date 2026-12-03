#version 330 core
/*****************************************************************************\
 *                              LaplacianPyramidEqualizer.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  LAPLACIAN PYRAMID EQUALIZER: the photo taken apart into its frequency bands -- the Laplacian pyramid, from the
 *  broad masses down to the finest grain -- and put back together with every band turned up or down by a band of
 *  the music: the bass lifts the big forms, the mids the middle structures, the highs the fine detail.
 *
 *  Slow waves of emphasis run across the frame, band by band, so the picture's structure ripples with the sound.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSubBass .. audioHigh -> each lifts its own band of the photo (seven bands)
 *    audioAdvance    -> the photo drifts (integrated)
 *
 *  Knobs: depthP (how far the music bends the bands), waveP (the waves of emphasis), photoP (how much colour comes
 *  back
 *  besides the bands), hueP.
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
uniform float audioSubBass;   ///< Sub-bass band level, 0..1.
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioLowMid;    ///< Low-mid band level (150-500 Hz), 0..1.
uniform float audioMid;       ///< Mid band level, 0..1.
uniform float audioUpperMid;  ///< Upper-mid band level (2-6 kHz), 0..1.
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioRolloff;   ///< Spectral rolloff: how far the energy reaches into the highs, 0..1.

uniform float depthP; ///< Depth knob, 0..1.
uniform float waveP;  ///< Wave knob.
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
/**  2D rotation matrix.
 *
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The rotation matrix.
 **/
mat2 rot2( float a )
{
    float c = cos( a ), s = sin( a );
    return mat2( c, -s, s, c );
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
    vec2  uv = 0.5 + rot2( 0.05 * sin( 0.023 * sceneTime ) ) * p * ( 0.55 + 0.04 * sin( 0.017 * sceneTime ) )
               + 0.07 * vec2( sin( 0.019 * sceneTime + 0.01 * audioAdvance ), cos( 0.015 * sceneTime ) );
    float depth = 0.6 + 1.6 * clamp( depthP, 0.0, 1.0 );
    float bands_a[7];
    bands_a[0] = audioRolloff;
    bands_a[1] = audioHigh;
    bands_a[2] = audioUpperMid;
    bands_a[3] = audioMid;
    bands_a[4] = audioLowMid;
    bands_a[5] = audioBass;
    bands_a[6] = audioSubBass;
    vec3 col = imgLod( uv, 7.0 ); // the broadest mass
    vec3 prev = col;
    for ( int k = 6; k >= 0; --k )
    {
        float fk = float( k );
        vec3  lk = imgLod( uv, fk );
        vec3  band = lk - prev; // this level's detail over the next broader one
        prev = lk;
        // the band's gain: its music band, carried across the frame by a slow wave of its own
        float dir_a = 1.3 * fk + 0.05 * sceneTime;
        float wave = sin( dot( p, vec2( cos( dir_a ), sin( dir_a ) ) ) * ( 2.0 + 0.6 * fk ) - 0.4 * sceneTime
                          - 0.9 * fk );
        float g = 0.55 + depth * clamp( bands_a[k], 0.0, 1.5 ) + 0.45 * clamp( waveP, 0.0, 1.0 ) * wave;
        col += band * g;
    }
    vec3 plain = imgLod( uv, 0.0 );
    col = mix( col, plain, 0.15 * clamp( photoP, 0.0, 1.0 ) );
    finish( max( col, 0.0 ) * 1.05 );
}
