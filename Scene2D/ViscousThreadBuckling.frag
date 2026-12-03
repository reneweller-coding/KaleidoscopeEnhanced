#version 330 core
/*****************************************************************************\
 *                              ViscousThreadBuckling.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  VISCOUS THREAD BUCKLING: buckling threads: thin threads buckle and fold into zigzags and loops when they are
 *  compressed; the picture shows many threads running vertically that buckle, with the photo as colour.
 *
 *  Forty threads descend in columns; above a height they are straight, below it they swing out in a growing zigzag,
 *  and where they are compressed hardest they fold into loops.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the compression: the height where buckling begins and the size of the folds
 *    audioAdvance -> the folds run downwards (integrated)
 *
 *  Knobs: sizeP (the number of threads), hueP.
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
    float N = 24.0 + 30.0 * clamp( sizeP, 0.0, 1.0 );
    float comp = 0.4 + 0.6 * clamp( audioSwell, 0.0, 1.0 );
    float t = 0.03 * audioAdvance + 0.05 * sceneTime;
    vec3  col = imgLod( p * 0.85 + 0.5, 2.0 ) * 0.12;
    float x0c = ( p.x / asp ) * N;
    float kc = floor( x0c + 0.5 );
    float yy = p.y + 0.5;
    float d = 1e3;
    float tcol = 0.0;
    for ( int dk = -2; dk <= 2; ++dk )
    {
        float k = kc + float( dk );
        float h = hash21( vec2( k, 2.0 ) );
        float xc = k / N * asp;
        float yb = ( 1.0 - 0.5 * comp ) * ( 0.35 + 0.3 * h );
        float amp = max( yb - yy, 0.0 );
        amp = amp * amp * ( 0.6 + 1.6 * comp ) * 0.5;
        float kk = 28.0 + 12.0 * h;
        float dx = amp * sin( kk * yy * 0.5 - 6.2831853 * t * ( 0.6 + h ) + 6.28 * h );
        float fold = amp * 0.8 * sin( kk * yy * 0.5 - 6.2831853 * t * ( 0.6 + h ) + 6.28 * h + 1.57 );
        float xt = xc + dx * 0.25;
        float dd = abs( p.x - xt );
        if ( dd < d )
        {
            d = dd;
            tcol = k;
        }
    }
    float w = 0.0022 + 0.002 * comp;
    float line = 1.0 - smoothstep( w * 0.6, w * 1.4, d );
    vec3  c = imgLod( vec2( p.x * 0.85 / asp * 1.0 + 0.5, p.y * 0.85 + 0.5 ), 0.8 );
    c = mix( vec3( luma( c ) ), c, 1.4 );
    vec3 th = c * 1.5 + 0.1;
    col = mix( col, th, line );
    finish( col );
}
