#version 330 core
/*****************************************************************************\
 *                              IceLensHeaveLayers.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ICE LENS HEAVE LAYERS: ice lenses in freezing ground: layers of pure ice lift the ground and press ground into
 *  layers; the photo colours the layers of earth, and the ice layers grow.
 *
 *  Horizontal layers of soil in the photo's colours alternate with thin lenses of clear ice; the layers are curved
 *  upwards where the ice is thick, and the ice lenses widen steadily.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the ice grows (the lenses widen) (integrated)
 *    audioSpread  -> the number of layers (smoothed)
 *
 *  Knobs: sizeP (the layer thickness), hueP.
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
    float N = 8.0 + 10.0 * ( 1.0 - clamp( sizeP, 0.0, 1.0 ) ) + 4.0 * clamp( audioSpread, 0.0, 1.0 );
    float g = 0.01 * audioAdvance + 0.012 * sceneTime;
    float heave = 0.08 * sin( 2.0 * p.x + 0.3 ) + 0.05 * sin( 5.0 * p.x - 1.0 ) + 0.08 * fbm( vec2( p.x * 3.0, 1.0 ) );
    float y = ( p.y - heave * ( 0.5 + 0.5 * sin( 0.2 * g * 20.0 + p.y * 3.0 ) ) ) * N;
    float k = floor( y );
    float fy = fract( y );
    float hh = hash21( vec2( k, 5.0 ) );
    float ice = 0.18 + 0.12 * hh + 0.15 * ( 0.5 + 0.5 * sin( 6.2831853 * g + k ) );
    vec3  c = imgLod( vec2( p.x * 0.85 + 0.5, k / N * 0.85 + 0.5 ), 1.5 );
    c = mix( vec3( luma( c ) ), c, 1.3 );
    vec3  soil = mix( vec3( 0.3, 0.22, 0.15 ), c, 0.6 ) * ( 0.85 + 0.3 * valueNoise2( vec2( p.x * 80.0, y * 20.0 ) ) );
    float lens = smoothstep( 1.0 - ice, 1.0 - ice + 0.05, fy );
    vec3  ice_col = vec3( 0.8, 0.92, 1.0 ) * ( 0.75 + 0.35 * valueNoise2( vec2( p.x * 40.0, y * 8.0 ) ) );
    vec3  col = mix( soil, ice_col, lens * 0.9 );
    col *= 0.9 + 0.1 * smoothstep( 0.0, 0.05, fy );
    finish( col * 1.15 );
}
