#version 330 core
/*****************************************************************************\
 *                              MarchingSquaresIsobands.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MARCHING SQUARES ISOBANDS: the photograph as a stepped relief map of flat coloured bands, as a plotter would
 *  draw it -- its brightness sliced into contour bands, each band a flat layer of colour stacked like cut paper,
 *  with a small drop shadow at each step so the layers read as terraces; the levels creep slowly so the terraces
 *  grow and shrink.
 *
 *  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the levels creep (integrated, jump-free)
 *    audioSpread     -> the number of bands
 *    audioKick       -> the band edges catch light (light)
 *    audioMode       -> palette: cool (blue-teal) in minor, warm (sand-red) in major
 *    audioSwell      -> the shadow depth (slow)
 *    audioRoughness  -> the band edges get more detailed
 *
 *  Knobs: smoothP (relief smoothness), paletteP (palette spread), shadowP (layer shadows), hueP.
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
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioMode;      ///< Mode of the music: 0 minor .. 1 major.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioRoughness; ///< Roughness (dissonance) of the sound, 0..1.

uniform float smoothP;  ///< Smooth knob: relief smoothness, 0..1.
uniform float paletteP; ///< Palette knob: photo colours .. colour field, 0..1.
uniform float shadowP;  ///< Shadow knob: layer shadows, 0..1.
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
/**  Fractal noise of three octaves, 0..1.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The fractal noise value, 0..1.
 **/
float fbm3( vec2 p )
{
    float v = 0.0, a = 0.5;
    for ( int i = 0; i < 3; ++i )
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
    float kick = clamp( audioKick, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float mode = clamp( audioMode, 0.0, 1.0 );
    float rough = clamp( audioRoughness, 0.0, 1.0 );
    vec2  uv = p * 0.5 + 0.5 + vec2( 0.002, 0.001 ) * sceneTime;
    float lod = 4.5 - 1.5 * rough + 1.5 * clamp( smoothP, 0.0, 1.0 );
    float T = 0.03 * sceneTime + 0.2 * audioAdvance;
    float n_b = 6.0 + 10.0 * clamp( audioSpread, 0.0, 1.0 );
    // Four offset taps smooth the coarse mip (no bilinear crosses in the isolines).
    float e = exp2( lod ) / 1024.0 * 0.5;
    float h = 0.25
              * ( luma( imgLod( uv + vec2( e, e ), lod ) ) + luma( imgLod( uv + vec2( -e, e ), lod ) )
                  + luma( imgLod( uv + vec2( e, -e ), lod ) ) + luma( imgLod( uv - vec2( e, e ), lod ) ) );
    h += 0.05 * fbm3( p * 2.0 );
    float x = h * n_b + T;
    float band = floor( x );
    float fb = fract( x );
    // Palette per band.
    float t = fract( band * ( 0.07 + 0.08 * clamp( paletteP, 0.0, 1.0 ) ) + hueP * 0.159 );
    vec3  cool = 0.5 + 0.5 * cos( 6.2831853 * ( t * 0.8 + vec3( 0.55, 0.6, 0.7 ) ) );
    vec3  warm = 0.5 + 0.5 * cos( 6.2831853 * ( t * 0.8 + vec3( 0.0, 0.1, 0.25 ) ) );
    vec3  col = mix( cool, warm, mode ) * ( 0.55 + 0.45 * fract( band * 0.37 + 0.2 ) );
    // Drop shadow just above each step and light on each layer's upper edge,
    // measured in band units (fwidth of a coarse mip is blocky, so not used
    // for the shading, only for the anti-aliasing of the edge line).
    float sh = exp( -fb * ( 10.0 - 5.0 * swell ) ) * ( 0.3 + 0.5 * clamp( shadowP, 0.0, 1.0 ) );
    col *= 1.0 - sh;
    float px = clamp( fwidth( x ), 0.002, 0.2 );
    float edge = exp( -( 1.0 - fb ) / ( px * 1.5 ) );
    col += vec3( 1.0 ) * edge * ( 0.08 + 0.4 * kick );
    // Paper grain per layer.
    col *= 0.96 + 0.04 * valueNoise2( p * 300.0 + band );
    finish( col );
}
