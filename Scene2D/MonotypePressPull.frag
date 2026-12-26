#version 330 core
/*****************************************************************************\
 *                              MonotypePressPull.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MONOTYPE PRESS PULL: monotype: paint on a plate, a sheet laid on and peeled off; the paint branches into fine
 *  fingers as it is peeled; the photo lies as the painting, and the peeling front wanders.
 *
 *  A front sweeps across the picture; behind it the paint is torn into viscous fingers (ridged noise stretched
 *  across the front), ahead of it lies the wet, whole photo.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the pulling speed: the width of the zone of fingers
 *    audioAdvance -> the front sweeps (integrated)
 *
 *  Knobs: sizeP (the fineness of the fingers), hueP.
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
uniform float audioChromaHue; ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                              ///< 0..1 level.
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
    float asp = resolution.x / resolution.y;
    float ang = 0.35 * sin( 0.015 * audioAdvance + 0.02 * sceneTime ) + 0.3;
    vec2  ax = vec2( cos( ang ), sin( ang ) );
    vec2  nx = vec2( -ax.y, ax.x );
    float cyc = fract( 0.012 * audioAdvance + 0.02 * sceneTime );
    float front = ( cyc * 1.7 - 0.85 ) * asp * 0.8; // from beyond one corner to beyond the other
    float u = dot( p, ax ) - front;
    float v = dot( p, nx );
    float zone = 0.12 + 0.3 * clamp( audioSwell, 0.0, 1.0 );
    float fs = 5.0 + 22.0 * clamp( sizeP, 0.0, 1.0 );
    float f = 1.0 - abs( fbm( vec2( v * fs, u * fs * 0.15 + 3.0 ) ) - 0.5 ) * 2.0;
    float f2 = valueNoise2( vec2( v * fs * 3.0, u * 4.0 ) );
    // the pulled print takes ink again before the next pull starts
    float peeled = smoothstep( 0.0, 0.05, -u ) * ( 1.0 - smoothstep( 0.85, 1.0, cyc ) );
    float depth = clamp( -u / zone, 0.0, 1.5 );
    float thr = mix( 0.25, 0.85, clamp( depth, 0.0, 1.0 ) );
    float keep = smoothstep( thr + 0.1, thr - 0.02, f * 0.8 + f2 * 0.3 );
    vec3  c = imgLod( p * 0.85 + 0.5, 0.8 );
    c = mix( vec3( luma( c ) ), c, 1.3 );
    vec3  paper = vec3( 0.95, 0.93, 0.88 );
    vec3  wet = c * ( 1.0 + 0.1 * exp( -abs( u ) * 20.0 ) );
    vec3  torn = mix( paper, c * 1.1, mix( 1.0, keep, peeled ) );
    float front_line = exp( -pow( u / 0.01, 2.0 ) );
    finish( mix( wet, torn, peeled ) + vec3( 1.0 ) * front_line * 0.15 );
}
