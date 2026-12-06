#version 330 core
/*****************************************************************************\
 *                              SpeleothemFlowstoneDrapes.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SPELEOTHEM FLOWSTONE DRAPES: flowstone and dripstone: curtains of lime that run down walls, with bands of
 *  colour; the photo colours the bands, and the curtain grows slowly.
 *
 *  Vertical folds (a sum of waves with a growing amplitude) bend horizontal bands of lime, a translucent edge hangs
 *  at the lower end of every fold, and a few drips of light run down.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the curtain grows (the bands run down) (integrated)
 *    audioSpread  -> the number of folds (smoothed)
 *
 *  Knobs: sizeP (the width of the folds), hueP.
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
uniform float audioSpread;    ///< Spectral spread, 0..1.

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
    float nf = 5.0 + 7.0 * ( 1.0 - clamp( sizeP, 0.0, 1.0 ) ) + 3.0 * clamp( audioSpread, 0.0, 1.0 );
    float g = 0.02 * audioAdvance + 0.03 * sceneTime;
    float fold = sin( nf * p.x + 0.8 * sin( 2.3 * nf * p.x + 1.0 ) + 0.5 * p.y ) * 0.5 + 0.5;
    float fold2 = sin( 2.7 * nf * p.x - 0.7 ) * 0.5 + 0.5;
    float depth = fold * ( 0.7 + 0.3 * fold2 );
    float yb = p.y * 8.0 + 2.5 * depth - g * 4.0;
    float band = 0.5 + 0.5 * sin( 6.2831853 * yb * 0.6 + 2.0 * fbm( vec2( p.x * 3.0, yb * 0.3 ) ) );
    vec3  c = imgLod( vec2( p.x * 0.85 + 0.5, floor( yb ) * 0.05 + 0.5 + 0.1 * depth ), 1.2 );
    c = mix( vec3( luma( c ) ), c, 1.3 );
    vec3  lime = mix( vec3( 0.9, 0.86, 0.78 ), c, 0.55 );
    vec3  col = mix( lime * 0.55, lime * 1.1, band );
    float lit = 0.55 + 0.7 * depth;
    float hang = smoothstep( 0.82, 0.95, depth )
                 * ( 1.0 - smoothstep( 0.0, 0.12, abs( fract( p.y * 8.0 - g * 4.0 + 2.5 * depth ) - 0.5 ) ) );
    float drip = exp( -pow( ( p.x * nf - floor( p.x * nf + 0.5 ) ) * 10.0, 2.0 ) )
                 * smoothstep( 0.55, 0.9, hash21( vec2( floor( p.x * nf + 0.5 ), 3.0 ) ) );
    col = col * lit + vec3( 1.0, 0.95, 0.8 ) * hang * 0.25
          + vec3( 1.0, 0.95, 0.8 ) * drip * 0.18 * ( 0.5 + 0.5 * sin( 6.0 * p.y - 6.0 * g ) );
    finish( col * 1.1 );
}
