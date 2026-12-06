#version 330 core
/*****************************************************************************\
 *                              LaceCurtainBreeze.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  LACE CURTAIN BREEZE: the shadow of a lace curtain in the wind: tendrils and roses of light on the photo, the
 *  pattern breathing as the curtain fills and falls: the lace is made of small roses (rings of petals joined by
 *  fine stalks and dotted ground), warped by a slow breeze so it sways and swells and the photo shows through its
 *  holes.
 *
 *  The breathing follows the swell of the music, the sway the drive; light warm, shade cool.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the breathing of the curtain (the lace swelling)
 *    audioAdvance    -> the breeze (integrated)
 *
 *  Knobs: laceP (the size of the pattern), hueP.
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

uniform float laceP; ///< Lace knob: the size of the pattern, 0..1.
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

/**  The photo lit by a warm light and shaded by a soft shadow.
 *
 * @param c    The photo's colour. (in)
 * @param sh   The shadow, 0 lit .. 1 in shade. (in)
 * @param den  How dark the shade is, 0..1. (in)
 *
 * @return
 *   The colour.
 **/
vec3 lightAndShade( vec3 c, float sh, float den )
{
    vec3 lit = c * vec3( 1.12, 1.03, 0.88 ) * 1.1;
    vec3 shade = c * vec3( 0.55, 0.66, 0.82 ) * ( 1.0 - 0.6 * den );
    return mix( lit, shade, clamp( sh, 0.0, 1.0 ) );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float t = 0.1 * sceneTime + 0.08 * audioAdvance;
    float breath = 1.0 + 0.1 * clamp( audioSwell, 0.0, 1.0 ) * sin( 0.7 * t * 3.0 ) + 0.04 * sin( 0.4 * t );
    vec2  w = p + 0.045 * vec2( fbm( p * 2.0 + t ) - 0.5, fbm( p * 2.0 + 5.0 - t * 0.8 ) - 0.5 ) * 2.0
              + 0.03 * sin( 2.0 * p.y + t ) * vec2( 1.0, 0.0 );
    float s = ( 0.34 - 0.14 * clamp( laceP, 0.0, 1.0 ) ) * breath;
    vec2  cell = floor( w / s + 0.5 );
    vec2  f = ( w / s - cell );
    float r = length( f ), a = atan( f.y, f.x );
    float petal = 0.26 + 0.07 * cos( 5.0 * a + 2.0 * hash21( cell ) );
    float rose = smoothstep( 0.045, 0.0, abs( r - petal ) - 0.02 ) + smoothstep( 0.1, 0.06, r ) * 0.9;
    float stalk = max( smoothstep( 0.025, 0.0, abs( f.x ) - 0.0 ) * smoothstep( 0.5, 0.3, abs( f.y ) )
                           * smoothstep( 0.3, 0.38, abs( f.y ) ),
                       smoothstep( 0.025, 0.0, abs( f.y ) ) * smoothstep( 0.5, 0.3, abs( f.x ) )
                           * smoothstep( 0.3, 0.38, abs( f.x ) ) );
    float dots = smoothstep( 0.07, 0.04, length( fract( w / s * 3.0 ) - 0.5 ) ) * 0.8
                 * smoothstep( 0.5, 0.45, r * 0.0 + 0.5 - 0.0 );
    float sh = clamp( max( rose, max( stalk, dots * 0.6 ) ), 0.0, 1.0 );
    vec3  c = imgLod( p * 0.8 + 0.5, 0.7 );
    finish( lightAndShade( c, sh, 0.65 ) );
}
