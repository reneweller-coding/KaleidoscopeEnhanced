#version 330 core
/*****************************************************************************\
 *                              SastrugiDriftScales.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SASTRUGI DRIFT SCALES: sastrugi: snowdrifts as sharp-edged ridges with scales, shaped by the wind; the photo
 *  sets the colour of the light on the edges, and the scales wander.
 *
 *  A ridge field of absolute values of stretched noise (sharp crests), small overlapping scales on the lee sides, a
 *  low raking sun and a sky tint taken from the photo.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the wind turns and the drifts wander (integrated)
 *    audioSwell   -> the height of the ridges
 *
 *  Knobs: sizeP (the scale of the drifts), hueP.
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
/**  2D rotation matrix.
 *
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The rotation matrix.
 **/
mat2 rot2( float a )
{
    float c = cos( a ), s = sin( a );
    return mat2( c, -s, s, c );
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

/**  The sastrugi ridge height: absolute values of stretched noise (sharp crests).
 *
 * @param p    The point. (in)
 * @param ang  The angle. (in)
 * @param sc   The scale. (in)
 * @param t    The time. (in)
 *
 * @return
 *   The height.
 **/
float sh( vec2 p, float ang, float sc, float t )
{
    vec2  q = rot2( -ang ) * p;
    float a = abs( fbm( vec2( q.x * sc * 0.35 - 0.01 * t, q.y * sc * 1.3 ) ) - 0.5 ) * 2.0;
    float b = abs( fbm( vec2( q.x * sc * 0.8 + 3.0, q.y * sc * 3.0 + 0.012 * t ) ) - 0.5 ) * 2.0;
    return 1.0 - 0.7 * a - 0.3 * b;
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float ang = 0.35 + 0.008 * audioAdvance + 0.01 * sceneTime;
    float sc = 2.0 + 3.0 * ( 1.0 - clamp( sizeP, 0.0, 1.0 ) );
    float t = sceneTime;
    float ht = 0.5 + 0.8 * clamp( audioSwell, 0.0, 1.0 );
    float h = sh( p, ang, sc, t );
    float e = 0.004;
    float hx = sh( p + vec2( e, 0.0 ), ang, sc, t ) - h;
    float hy = sh( p + vec2( 0.0, e ), ang, sc, t ) - h;
    vec3  n = normalize( vec3( -hx / e * 0.3 * ht, -hy / e * 0.3 * ht, 1.0 ) );
    float dif = 0.4 + 0.9 * max( dot( n, normalize( vec3( -0.8, 0.3, 0.5 ) ) ), 0.0 );
    vec3  c = imgLod( p * 0.85 + 0.5, 1.2 );
    vec3  snow = mix( vec3( 0.82, 0.9, 1.0 ), c * 1.2, 0.35 );
    vec3  shadow = mix( vec3( 0.35, 0.45, 0.7 ), c, 0.3 );
    vec3  col = mix( shadow, snow, clamp( dif - 0.3, 0.0, 1.0 ) );
    col *= 0.9 + 0.2 * valueNoise2( p * 250.0 );
    finish( col * 1.1 );
}
