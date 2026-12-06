#version 330 core
/*****************************************************************************\
 *                              BandedIronRhythm.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  BANDED IRON RHYTHM: banded iron formation: layers of iron oxide and silica in turn, with fine bands within
 *  bands; the photo colours the layers, and a beat of thicknesses wanders through the stack.
 *
 *  The layer coordinate is a sum of three scales (thick, medium, fine) whose weights follow a slow rhythm; the
 *  ratio of thick to thin follows the key.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the ratio of thick to thin layers (integrated)
 *    audioAdvance     -> the rhythm wanders through the stack (integrated)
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

uniform float sceneTime;        ///< Seconds since this scene was activated.
uniform float sceneAdvance;     ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;     ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                ///< backwards).
uniform float audioLevel;       ///< Overall loudness, 0..1.
uniform float audioValence;     ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue;   ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).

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
    float N = 10.0 + 14.0 * clamp( sizeP, 0.0, 1.0 );
    float t = 0.02 * audioAdvance + 0.03 * sceneTime;
    float rat = 0.5 + 0.5 * sin( 0.05 * audioHarmAdvance + 0.02 * sceneTime );
    float warp = 0.15 * fbm( vec2( p.x * 1.5, p.y * 0.5 + 0.1 * t ) ) + 0.04 * sin( 3.0 * p.x + t );
    float y = p.y + warp;
    float s1 = y * N;
    float s2 = y * N * 3.1 + 0.8 * sin( 0.7 * s1 + t );
    float s3 = y * N * 11.0 + 1.5 * sin( 1.3 * s2 );
    float b1 = smoothstep( 0.35, 0.65, 0.5 + 0.5 * sin( 6.2831853 * s1 * 0.5 + 6.0 * rat ) );
    float b2 = smoothstep( 0.3, 0.7, 0.5 + 0.5 * sin( 6.2831853 * s2 * 0.5 ) );
    float b3 = 0.5 + 0.5 * sin( 6.2831853 * s3 * 0.5 );
    float v = mix( b1, b2, 0.35 + 0.3 * rat ) * 0.8 + 0.2 * b3;
    vec3  c = imgLod( vec2( p.x * 0.85 + 0.5, floor( s1 ) / N * 0.85 + 0.5 + 0.0 ), 1.5 );
    c = mix( vec3( luma( c ) ), c, 1.3 );
    vec3 iron = mix( vec3( 0.25, 0.08, 0.05 ), c * vec3( 1.1, 0.7, 0.55 ), 0.55 );
    vec3 silica = mix( vec3( 0.85, 0.8, 0.72 ), c, 0.35 );
    vec3 col = mix( iron, silica, v );
    col *= 0.9 + 0.2 * valueNoise2( vec2( p.x * 60.0, p.y * 200.0 ) );
    finish( col * 1.15 );
}
