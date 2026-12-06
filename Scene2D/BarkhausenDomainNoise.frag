#version 330 core
/*****************************************************************************\
 *                              BarkhausenDomainNoise.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  BARKHAUSEN DOMAIN NOISE: Barkhausen noise: when magnetising, domains flip abruptly; the picture shows domain
 *  walls that run across the photo and stick on obstacles, in soft steps.
 *
 *  The wall positions are the level lines of a coordinate bent by the photo's brightness (the obstacles) and pushed
 *  on by a driving field that rises in soft stairs; the two kinds of domain are tinted warm and cool.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the field pushes the walls on by up to half a stair (bounded)
 *    audioAdvance -> the field's stairs run on (integrated)
 *
 *  Knobs: sizeP (the number of walls), hueP.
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
    float N = 3.0 + 4.0 * clamp( sizeP, 0.0, 1.0 );
    vec3  c = imgLod( p * 0.85 + 0.5, 1.2 );
    float obs = luma( c ) - 0.5;
    // The swell pushes the field by up to half a stair.  (As the staircase's pace -- the clocks times 0.4 + 1.2
    // swell -- the music set the pace of a clock that only grows, so every change of it moved the picture by the clock
    // times the change -- a whole new picture within a frame minutes into the scene (03.12.2026).)
    float u = 0.05 * audioAdvance + 0.03 * sceneTime + 0.5 * clamp( audioSwell, 0.0, 1.0 );
    float stair = floor( u ) + smoothstep( 0.55, 0.95, fract( u ) );
    float s = p.x * N + 1.4 * obs + 0.6 * fbm( vec2( p.y * 3.0, 0.3 ) ) - stair * 0.6 * N * 0.25;
    float fr = fract( s * 0.5 );
    float dom = smoothstep( 0.45, 0.55, fr ) - smoothstep( 0.95, 1.0, fr ) * 0.0;
    float dom2 = smoothstep( 0.0, 0.05, fr ) * ( 1.0 - smoothstep( 0.45, 0.5, fr ) );
    float side = clamp( smoothstep( 0.0, 0.03, fr ) * ( 1.0 - smoothstep( 0.47, 0.5, fr ) ) + 0.0, 0.0, 1.0 );
    float wall = exp( -pow( fr / 0.02, 2.0 ) ) + exp( -pow( ( fr - 0.5 ) / 0.02, 2.0 ) );
    vec3  warm = c * vec3( 1.2, 1.0, 0.8 );
    vec3  cool = c * vec3( 0.8, 0.95, 1.25 );
    vec3  col = mix( cool, warm, side );
    col += vec3( 1.0, 0.95, 0.85 ) * wall * 0.5;
    finish( col * 1.1 );
}
