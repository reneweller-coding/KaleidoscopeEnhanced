#version 330 core
/*****************************************************************************\
 *                              TextureContourNeonMap.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE CONTOUR NEON MAP: the photograph read as a landscape and drawn as a glowing topographic map -- contour
 *  lines at every height level, index contours brighter and thicker, the colour running through a neon hypsometric
 *  scale from deep valleys to high peaks; the terrain slowly heaves as the photo drifts, the contours sliding and
 *  merging, and a scanning light line passes over the map.
 *
 *  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the terrain drifts (integrated, jump-free)
 *    audioSpread     -> the relief exaggeration (more contours)
 *    audioKick       -> the index contours flash (light)
 *    audioMode       -> the scale: cool (blue-violet) in minor, warm (orange-pink) in major
 *    audioSwell      -> the hillshade under the lines (slow)
 *    audioHigh       -> the scan line glints (light)
 *
 *  Knobs: levelP (contour spacing), smoothP (terrain smoothness), fillP (colour fill between lines), hueP.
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
uniform float audioHigh;      ///< High band level, 0..1.

uniform float levelP;  ///< Level knob: contour spacing, 0..1.
uniform float smoothP; ///< Smooth knob: terrain smoothness, 0..1.
uniform float fillP;   ///< Fill knob: colour fill between lines, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
/**  HSV (all 0..1) to RGB.
 *
 * @param c  Hue, saturation and value, all 0..1. (in)
 *
 * @return
 *   The RGB colour.
 **/
vec3 hsv2rgb( vec3 c )
{
    vec3 k = clamp( abs( mod( c.x * 6.0 + vec3( 0.0, 4.0, 2.0 ), 6.0 ) - 3.0 ) - 1.0, 0.0, 1.0 );
    return c.z * mix( vec3( 1.0 ), k, c.y );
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
    float hi = clamp( audioHigh * 1.5, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float mode = clamp( audioMode, 0.0, 1.0 );
    vec2  uv = p * 0.6 + 0.5 + vec2( 0.004, 0.002 ) * sceneTime + vec2( 0.03, 0.01 ) * audioAdvance;
    float lod = 2.5 + 2.5 * clamp( smoothP, 0.0, 1.0 );
    float h = luma( imgLod( uv, lod ) ) + 0.1 * ( fbm3( p * 1.5 + 0.01 * sceneTime ) - 0.5 );
    float ex = 8.0 + 16.0 * clamp( levelP, 0.0, 1.0 ) * ( 0.6 + 0.8 * clamp( audioSpread, 0.0, 1.0 ) );
    float x = h * ex;
    float px = fwidth( x ) + 1e-4;
    float f = abs( fract( x ) - 0.5 );
    float line = smoothstep( px * 1.5, 0.0, 0.5 - f );
    float idx = step( mod( floor( x + 0.5 ), 5.0 ), 0.5 );
    float line_i = smoothstep( px * 3.0, 0.0, 0.5 - f ) * idx;
    // Neon hypsometric colour.
    vec3 cold = hsv2rgb( vec3( fract( 0.55 + 0.25 * h + hueP * 0.159 ), 0.8, 1.0 ) );
    vec3 warm = hsv2rgb( vec3( fract( 0.95 + 0.15 * h + hueP * 0.159 ), 0.8, 1.0 ) );
    vec3 lc = mix( cold, warm, mode );
    // Hillshade under the lines.
    float e = exp2( lod ) / 1024.0;
    vec2  g = vec2( luma( imgLod( uv + vec2( e, 0.0 ), lod ) ) - luma( imgLod( uv - vec2( e, 0.0 ), lod ) ),
                    luma( imgLod( uv + vec2( 0.0, e ), lod ) ) - luma( imgLod( uv - vec2( 0.0, e ), lod ) ) )
              / ( 2.0 * e );
    float shade = clamp( 0.5 + dot( normalize( vec3( -g * 0.02, 1.0 ) ).xy, normalize( vec2( -0.6, 0.8 ) ) ) * 2.0, 0.0,
                         1.0 );
    vec3  col = vec3( 0.01, 0.012, 0.02 ) + lc * ( 0.02 + 0.08 * clamp( fillP, 0.0, 1.0 ) ) * ( 0.5 + h )
                + vec3( 0.03 ) * shade * ( 0.3 + 0.9 * swell );
    col += lc * line * 0.8;
    col += mix( lc, vec3( 1.0 ), 0.3 ) * line_i * ( 0.6 + 1.2 * kick );
    col += lc * exp( -( 0.5 - f ) / ( px * 6.0 ) ) * 0.1;
    // Scan line.
    float sy = mod( 0.08 * sceneTime, 2.6 ) - 1.3; // wraps well off-screen
    float scan = exp( -pow( ( p.y - sy * 0.6 ) / 0.004, 2.0 ) ) + 0.3 * exp( -abs( p.y - sy * 0.6 ) / 0.05 );
    col += mix( lc, vec3( 1.0 ), 0.6 ) * scan * ( 0.15 + 0.5 * hi ) * ( 0.3 + line );
    finish( col );
}
