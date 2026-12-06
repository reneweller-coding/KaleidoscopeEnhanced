#version 330 core
/*****************************************************************************\
 *                              WaveletNoiseBandCascade.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  WAVELET NOISE BAND CASCADE: wavelet noise: noise that is steered separately in bands of frequency; the photo is
 *  taken into bands, and every band gets its own noise that drifts at its own speed.
 *
 *  The picture is the photo's coarse tone plus, band by band, noise of that band's grain scaled by the photo's
 *  local energy in the band; each band drifts at its own speed and direction.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioBass, audioMid, audioHigh -> the strength of coarse, middle and fine bands (amplitudes only)
 *    audioAdvance -> the bands drift (integrated)
 *
 *  Knobs: sizeP (the base grain), hueP.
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
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioMid;       ///< Mid band level, 0..1.
uniform float audioHigh;      ///< High band level, 0..1.

uniform float sizeP; ///< Size knob, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
/**  Smooth 2D value noise, 0..1.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The noise value, 0..1.
 **/
float valueNoise2( vec2 p )
{
    vec2 i = floor( p ), f = fract( p );
    f = f * f * ( 3.0 - 2.0 * f );
    return mix( mix( hash21( i ), hash21( i + vec2( 1.0, 0.0 ) ), f.x ),
                mix( hash21( i + vec2( 0.0, 1.0 ) ), hash21( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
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
    vec2  uv = p * 0.85 + 0.5;
    float t = 0.02 * audioAdvance + 0.03 * sceneTime;
    vec3  base = imgLod( uv, 6.5 );
    vec3  col = base;
    float sc = 3.0 + 3.0 * clamp( sizeP, 0.0, 1.0 );
    for ( int k = 0; k < 7; ++k )
    {
        float fk = float( k );
        float lod = 6.0 - fk * 0.9;
        vec3  a = imgLod( uv, lod );
        vec3  b = imgLod( uv, lod + 0.9 );
        vec3  band = a - b;
        float en = length( band );
        float f = sc * exp2( fk * 0.9 );
        float ang = 1.1 * fk;
        vec2  dr = vec2( cos( ang ), sin( ang ) ) * t * ( 1.0 + 0.6 * fk );
        float n1 = valueNoise2( p * f + dr ) - 0.5;
        float n2 = valueNoise2( p * f * 1.3 + 7.0 - dr.yx ) - 0.5;
        float aud = fk < 2.0 ? audioBass : ( fk < 5.0 ? audioMid : audioHigh );
        float g = 1.0 + 0.8 * ( clamp( aud, 0.0, 1.0 ) - 0.4 );
        vec3  nc = mix( vec3( 0.5 * ( n1 + n2 ) ), vec3( n1, n2, 0.5 * ( n1 + n2 ) ), 0.25 ) * 2.0;
        col += ( band * 0.35 + nc * en * 1.8 * ( 0.5 + 0.0 * fk ) ) * g;
    }
    finish( col * 1.1 );
}
