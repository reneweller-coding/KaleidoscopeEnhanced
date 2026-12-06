#version 330 core
/*****************************************************************************\
 *                              NielloEngravedLines.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  NIELLO ENGRAVED LINES: niello: fine engravings are filled with a black silver-sulphide alloy; the photo appears
 *  as a tangle of black engravings whose density sets the tone, on a polished silver ground.
 *
 *  Lines of one direction run through the picture, a second set crosses them in the dark places, and the whole
 *  turns slowly; the silver gleams in broad soft bands.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the direction of the lines turns (integrated)
 *    audioSwell   -> the density of the engraving
 *
 *  Knobs: sizeP (the line spacing), hueP.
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
/**  Fractal noise: octaves of value noise.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The fractal noise value, about 0..1.
 **/
float fbm( vec2 p )
{
    float v = 0.0, a = 0.5;
    for ( int i = 0; i < 5; ++i )
    {
        v += a * valueNoise2( p );
        p = mat2( 1.6, 1.2, -1.2, 1.6 ) * p + 2.3;
        a *= 0.5;
    }
    return v;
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
    float ang = 0.3 + 0.012 * audioAdvance + 0.015 * sceneTime;
    vec2  uv = p * 0.85 + 0.5;
    vec3  c = imgLod( uv, 1.0 );
    float l = luma( c );
    float dark = clamp( 1.0 - l, 0.0, 1.0 );
    float sp = 70.0 - 40.0 * clamp( sizeP, 0.0, 1.0 );
    float den = 0.7 + 0.8 * clamp( audioSwell, 0.0, 1.0 );
    float s1 = dot( p, vec2( cos( ang ), sin( ang ) ) ) * sp + 1.2 * fbm( p * 4.0 );
    float w1 = pow( dark, 1.4 ) * den * 0.5;
    float line1 = 1.0 - smoothstep( w1 * 0.7, w1 + 0.04, abs( fract( s1 ) - 0.5 ) * 2.0 * 0.5 + 0.0 );
    float s2 = dot( p, vec2( cos( ang + 1.0 ), sin( ang + 1.0 ) ) ) * sp * 0.9 + 1.2 * fbm( p * 4.0 + 3.0 );
    float w2 = pow( max( dark - 0.45, 0.0 ) * 1.8, 1.6 ) * den * 0.5;
    float line2 = 1.0 - smoothstep( w2 * 0.7, w2 + 0.04, abs( fract( s2 ) - 0.5 ) * 2.0 * 0.5 );
    float line = max( line1, line2 * step( 0.001, w2 ) );
    float sheen = 0.65 + 0.35 * sin( 3.0 * p.x + 2.0 * p.y + 0.1 * sceneTime ) * sin( 2.0 * p.y - 0.07 * sceneTime );
    vec3  silver = vec3( 0.82, 0.84, 0.88 ) * sheen + 0.12 * c;
    vec3  col = mix( silver, vec3( 0.03, 0.03, 0.04 ), line * 0.95 );
    finish( col * 1.05 );
}
