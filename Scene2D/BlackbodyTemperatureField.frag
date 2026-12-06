#version 330 core
/*****************************************************************************\
 *                              BlackbodyTemperatureField.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  BLACKBODY TEMPERATURE FIELD: a turbulent field of heat shown in the colours of a glowing body -- dull red where
 *  it is coolest, through orange and yellow to blue-white where it is hottest -- swirling and flaring; the photo
 *  gives the field's ground pattern of warmth, the music its heat and its turbulence.
 *
 *  The temperature is the photo's broad lightness plus warped turbulence, raised by the swell; its colour follows
 *  the stations of a glowing body's colours -- dark red, red, orange, yellow, white, blue-white -- deepened into a
 *  saturated glow ramp (true blackbody colours are pale from about 3500 kelvin on and read as sepia), and its
 *  brightness grows with the temperature.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell     -> the heat: the whole field runs hotter
 *    audioRoughness -> the turbulence: the rougher the sound, the more the heat swirls (softened by the swell)
 *    audioAdvance   -> the turbulence flows (integrated)
 *
 *  Knobs: heatP (the base heat), scaleP (the turbulence's scale).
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
uniform float audioRoughness; ///< Roughness (dissonance) of the sound, 0..1.

uniform float heatP;  ///< Heat knob: the base heat, 0..1.
uniform float scaleP; ///< Scale knob.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  The glow ramp: a glowing body's colour stations, saturated.
 *
 * @param x  The heat, 0 cold .. 1 hottest. (in)
 *
 * @return
 *   The colour.
 **/
vec3 glowRamp( float x )
{
    vec3 c = mix( vec3( 0.0 ), vec3( 0.5, 0.02, 0.0 ), smoothstep( 0.0, 0.2, x ) );
    c = mix( c, vec3( 1.0, 0.22, 0.02 ), smoothstep( 0.2, 0.4, x ) );
    c = mix( c, vec3( 1.0, 0.62, 0.08 ), smoothstep( 0.4, 0.6, x ) );
    c = mix( c, vec3( 1.0, 0.95, 0.55 ), smoothstep( 0.6, 0.8, x ) );
    return mix( c, vec3( 0.75, 0.85, 1.0 ), smoothstep( 0.8, 1.0, x ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float sw = clamp( audioSwell, 0.0, 1.0 );
    float sc = 1.5 + 1.5 * clamp( scaleP, 0.0, 1.0 );
    float turb = 0.15 + 0.35 * mix( sw, clamp( audioRoughness, 0.0, 1.0 ), 0.5 );
    float run = 0.04 * sceneTime + 0.16 * audioAdvance;
    float base = luma( imgLod( p * 0.5 + 0.5, 4.5 ) );
    vec2  w = p * sc
              + turb * 2.0
                    * ( vec2( fbm( p * sc * 0.7 + vec2( run, 0.0 ) ), fbm( p * sc * 0.7 + vec2( 3.7, -run ) ) ) - 0.5 );
    float f = fbm( w + vec2( 0.3 * run, -0.5 * run ) );
    float heat = clamp( 0.6 * base + 0.9 * f - 0.3 + 0.35 * sw + 0.2 * clamp( heatP, 0.0, 1.0 ), 0.0, 1.0 );
    vec3  col = glowRamp( heat ) * ( 0.4 + 0.9 * heat );
    finish( col );
}
