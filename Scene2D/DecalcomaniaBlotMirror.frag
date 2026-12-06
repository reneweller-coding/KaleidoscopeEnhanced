#version 330 core
/*****************************************************************************\
 *                              DecalcomaniaBlotMirror.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  DECALCOMANIA BLOT MIRROR: decalcomania: paint is pressed between two sheets and pulled apart, and branched,
 *  mirrored blots arise; the photo sets the colours, and the blots grow and divide symmetrically.
 *
 *  A ridged noise makes the viscous fingers, a threshold that rises makes them grow, the whole is folded on a
 *  mirror axis that slowly turns, and the colours are the photo's at the warped place.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the pulling apart: the threshold of the fingers
 *    audioAdvance -> the mirror axis turns (integrated)
 *
 *  Knobs: sizeP (the scale of the fingers), hueP.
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float ax = 0.03 * audioAdvance + 0.02 * sceneTime;
    vec2  q = rot2( ax ) * p;
    q.x = abs( q.x );
    float sc = 2.5 + 3.0 * ( 1.0 - clamp( sizeP, 0.0, 1.0 ) );
    float t = 0.03 * sceneTime;
    vec2  w = vec2( fbm( q * sc * 0.6 + vec2( t, 0.0 ) ), fbm( q * sc * 0.6 + vec2( 5.0, -t ) ) ) - 0.5;
    vec2  qq = q + 0.35 * w;
    float rid = 1.0 - abs( fbm( qq * sc + vec2( 0.0, t ) ) - 0.5 ) * 2.0;
    float rid2 = 1.0 - abs( fbm( qq * sc * 2.3 + vec2( 7.0, -t ) ) - 0.5 ) * 2.0;
    float f = 0.65 * rid + 0.35 * rid2 + 0.25 * ( 0.5 - length( q ) * 0.8 );
    float thr = 0.78 - 0.25 * clamp( audioSwell, 0.0, 1.0 ) - 0.06 * sin( 0.05 * sceneTime );
    float blot = smoothstep( thr, thr + 0.07, f );
    vec3  c = imgLod( rot2( -ax ) * vec2( qq.x, qq.y ) * 0.85 + 0.5, 0.8 );
    c = mix( vec3( luma( c ) ), c, 1.35 );
    vec3  paper = vec3( 0.94, 0.92, 0.86 );
    vec3  paint = c * ( 0.7 + 0.5 * rid2 ) * 1.1;
    float edge = smoothstep( thr, thr + 0.02, f ) * ( 1.0 - smoothstep( thr + 0.02, thr + 0.07, f ) );
    finish( mix( paper, paint, blot ) - vec3( edge * 0.15 ) );
}
