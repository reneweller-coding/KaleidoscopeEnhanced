#version 330 core
/*****************************************************************************\
 *                              ContinuedFractionStripes.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CONTINUED FRACTION STRIPES: the continued fraction expansion of x as stripes: every digit a band, the bands
 *  narrowing toward the rational points; the picture is a stack of rows, the first showing the bands of the first
 *  digit, the next those of the first two, and so on, and in every band the photo is laid in the band's own
 *  renormalised coordinate (the Gauss map), so the same picture repeats in all the bands, ever smaller -- the
 *  self-similarity of the continued fractions.
 *
 *  The number of rows (digits) follows the swell, the picture slides slowly with the drive of the music.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the number of digits shown (finer rows fading in)
 *    audioAdvance    -> the picture slides (integrated)
 *
 *  Knobs: rowP (the height of the rows), hueP.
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

uniform float rowP; ///< Row knob: the height of the rows, 0..1.
uniform float hueP; ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  The Gauss map iterated: the renormalised coordinate after some digits.
 *
 * @param x     The coordinate in 0..1. (in)
 * @param n     The number of digits. (in)
 * @param dens  How fast the result runs with x: |d result / d x|, the stripes per unit of x. (out)
 *
 * @return
 *   The coordinate (x after n steps) in x, the product of the digits in y.
 **/
vec2 gaussIter( float x, int n, out float dens )
{
    float id = 0.0;
    dens = 1.0;
    for ( int i = 0; i < 9; ++i )
    {
        if ( i >= n )
            break;
        float inv = 1.0 / max( x, 0.0001 );
        float a = floor( inv );
        id = fract( id * 0.618 + a * 0.317 );
        x = inv - a;
        dens = min( dens * inv * inv, 1e8 );
    }
    return vec2( x, id );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float asp = resolution.x / resolution.y;
    float X0 = p.x / asp + 0.5 + 0.01 * audioAdvance + 0.003 * sceneTime;
    float rows = 5.0 + 3.0 * ( 0.4 + 0.6 * clamp( rowP, 0.0, 1.0 ) ) + 2.0 * clamp( audioSwell, 0.0, 1.0 );
    float yy = ( 0.5 - p.y ) * rows;
    int   dig = 1 + min( int( floor( yy ) ), 4 );
    float fr = fract( yy );
    // Deeper rows pack the stripes ever tighter (toward every rational point without end), and each stripe holds the
    // whole photo row.  The photo is read at the mip of that squeeze, the pixel takes four samples along x, and
    // stripes finer than the samples give way to the photo row itself, softly, drifting with the stripes (since
    // 04.12.2026: at a fixed mip, a stripe a few pixels wide sampled 0.8 of the photo's width at random, and the drift
    // made it a new pattern every frame -- shimmer 1.09 on the catalogue bench with the event piece; the row's mean in
    // their place left the deep rows still).
    float tw = float( textureSize( tex0, 0 ).x );
    float step_x = 0.25 / resolution.x;
    float vy = p.y * 0.8 + 0.5;
    vec3  c = vec3( 0.0 );
    for ( int s = 0; s < 4; ++s )
    {
        float X = X0 + ( float( s ) - 1.5 ) * step_x;
        X = clamp( 1.0 - abs( fract( X * 0.5 ) * 2.0 - 1.0 ), 0.0005, 0.9995 );
        float dens;
        vec2  gi = gaussIter( X, dig, dens );
        float lod = max( 0.9 + 0.5 * float( dig ), log2( max( 0.8 * dens * step_x * tw, 1.0 ) ) );
        vec3  cs = imgLod( vec2( 0.1 + 0.8 * gi.x, vy ), lod ) * ( 0.7 + 0.45 * gi.y );
        c += mix( cs, imgLod( vec2( 0.1 + 0.8 * X, vy ), 4.0 ) * 0.925, smoothstep( 0.25, 1.0, dens * step_x ) );
    }
    c *= 0.25;
    float joint = smoothstep( 0.0, 0.06, fr ) * smoothstep( 1.0, 0.94, fr );
    finish( c * ( 0.6 + 0.4 * joint ) * 1.1 );
}
