#version 330 core
/*****************************************************************************\
 *                              VarveYearBands.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  VARVE YEAR BANDS: varves: annual layers in lake sediment, light in summer and dark in winter, with an occasional
 *  flood layer; the photo colours the layers, and the thickness of the year changes.
 *
 *  Each layer has a thickness from a slow noise, summer layers are pale and coarse, winter layers dark and fine,
 *  and now and then a thick graded flood layer lies between.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell     -> the thickness of the layers (the year's size)
 *    audioPhrasePos -> the pattern of the flood layers over the phrase (periodic)
 *
 *  Knobs: sizeP (the number of layers), hueP.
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
uniform float audioPhrasePos; ///< Position within the current 8-bar phrase, 0..1.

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
    float N = 18.0 + 22.0 * clamp( sizeP, 0.0, 1.0 );
    // (the swell stretches the layers by an eighth, not by seven tenths: N layers about the frame's middle, and where
    // the swell rose fast, up to 0.8 of a layer a frame ran past the top and the bottom, each with its own colour --
    // a wagon-wheel flicker, 12 frames on the recheck of the catalogue bench, 03.12.2026)
    float th = 0.85 + 0.12 * clamp( audioSwell, 0.0, 1.0 );
    float warp = 0.5 * fbm( vec2( p.y * 6.0, 3.0 + 0.05 * sceneTime ) ) + 0.1 * sin( 3.0 * p.x + 0.3 * p.y );
    float s = ( p.y * N + 3.0 * warp ) * th;
    float k = floor( s );
    float fy = fract( s );
    float yr = floor( k * 0.5 );
    float summer = mod( k, 2.0 );
    float h = hash21( vec2( yr, 7.0 ) );
    // (a band floods over a little of its lot, not at a step: bands came and went in a frame -- 03.12.2026)
    float flood = smoothstep( -0.015, 0.015, h - ( 0.88 - 0.05 * sin( 6.2831853 * audioPhrasePos ) ) );
    vec3  c = imgLod( vec2( p.x * 0.85 + 0.5 + 0.1 * ( h - 0.5 ), yr * 0.017 + 0.5 ), 1.5 );
    c = mix( vec3( luma( c ) ), c, 1.25 );
    vec3  pale = mix( vec3( 0.82, 0.74, 0.58 ), c * 1.2, 0.45 );
    vec3  dark = mix( vec3( 0.15, 0.11, 0.09 ), c * 0.5, 0.45 );
    vec3  col = mix( dark, pale, summer );
    float grade = fy;
    vec3  fl = mix( pale * 0.9, dark * 1.2, grade );
    col = mix( col, fl, flood * summer );
    col *= 0.85 + 0.3 * valueNoise2( vec2( p.x * 80.0, s * 12.0 ) );
    col *= 0.9 + 0.1 * smoothstep( 0.0, 0.08, fy );
    finish( col * 1.2 );
}
