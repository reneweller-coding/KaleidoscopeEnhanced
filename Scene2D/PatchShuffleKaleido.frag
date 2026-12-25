#version 330 core
/*****************************************************************************\
 *                              PatchShuffleKaleido.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PATCH SHUFFLE KALEIDO: the photo cut into patches and laid out anew by likeness, PatchMatch-fashion -- a
 *  kaleidoscope of the photo's own broad colours is the plan, and for every square of the plan the patch is
 *  fetched, from a handful of random candidates, whose colour fits it best.
 *
 *  The candidates are drawn afresh now and then, the patches crossfading in and out, so the mosaic keeps
 *  reshuffling while the kaleidoscope's plan turns slowly.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> each change of harmony changes the patches' size (crossfaded)
 *    audioPhase      -> the plan turns (integrated)
 *    audioAdvance    -> the candidates are drawn afresh (integrated)
 *
 *  Knobs: sizeP (the base patch size), choiceP (how many candidates are tried), photoP (how much of the plan shows
 *  through), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;        ///< Seconds since this scene was activated.
uniform float sceneAdvance;     ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;     ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                ///< backwards).
uniform float audioLevel;       ///< Overall loudness, 0..1.
uniform float audioValence;     ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue;   ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                                ///< 0..1 level.
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).

uniform float sizeP;   ///< Size knob, 0..1.
uniform float choiceP; ///< Choice knob: how many candidates are tried, 0..1.
uniform float photoP;  ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

// ---- shared building blocks (texture pool, noise, shapes) ----
/**  Pseudo-random number 0..1 from a float.
 *
 * @param n  The input value. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash11( float n )
{
    return fract( sin( n * 127.1 ) * 43758.5453 );
}
/**  Pseudo-random 2D vector (each 0..1) from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   Two pseudo-random numbers 0..1.
 **/
vec2 hash22( vec2 p )
{
    vec3 p3 = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.xx + p3.yz ) * p3.zy );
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

/**  The mosaic at one patch size.
 *
 * @param p      The screen point. (in)
 * @param n      Patches across the frame's height. (in)
 * @param draw   The candidates' draw (its integer part picks them; the fraction crossfades). (in)
 * @param tries  How many candidates are tried. (in)
 *
 * @return
 *   The colour.
 **/
vec3 mosaic( vec2 p, float n, float draw, int tries )
{
    vec2 g = p * n;
    vec2 cell = floor( g ), f = fract( g );
    // the plan: a six-fold kaleidoscope of the photo's broad colours
    vec2  cp = ( cell + 0.5 ) / n;
    float a = atan( cp.y, cp.x ) - 0.01 * audioPhase, r = length( cp );
    a = abs( mod( a, 1.0471976 ) - 0.5235988 );
    vec3 plan = imgLod( 0.5 + 0.6 * r * vec2( cos( a ), sin( a ) ), 4.0 );
    vec3 col = vec3( 0.0 );
    for ( int d = 0; d < 2; ++d )
    {
        float dr = float( int( floor( draw ) ) + d ); // (over whole numbers: folded, floor() + 1 is not quite the next
                                                      // step's floor())
        float wd = d == 0 ? 1.0 - smoothstep( 0.3, 0.7, fract( draw ) ) : smoothstep( 0.3, 0.7, fract( draw ) );
        float best = 1e9;
        vec2  src = vec2( 0.5 );
        for ( int k = 0; k < 8; ++k )
        {
            if ( k >= tries )
                break;
            vec2  cand = hash22( cell * 1.31 + vec2( dr * 7.7, float( k ) * 3.3 ) ) * 0.8 + 0.1;
            vec3  dc = imgLod( cand, 4.0 ) - plan;
            float e = dot( dc, dc );
            if ( e < best )
            {
                best = e;
                src = cand;
            }
        }
        col += wd * imgLod( src + ( f - 0.5 ) / n * 0.5, 0.3 );
    }
    return mix( col, plan, 0.15 * clamp( photoP, 0.0, 1.0 ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float h = max( audioHarmAdvance, 0.0 );
    float g = smoothstep( 0.2, 0.8, fract( h ) );
    // the next step through an integer: as (floor(h) + 1.0) * 1.9 + 0.4 it is not the number the step has once it
    // is there (the sum is folded, the hash is chaotic), and the mosaic changed its count as the cross-fade ended
    // (Tools/check_next_step.py, 02.12.2026)
    float h0 = floor( h ), h1 = float( int( h0 ) + 1 );
    float n_a = 5.0 + floor( 6.0 * hash11( h0 * 1.9 + 0.4 ) ) + 4.0 * clamp( sizeP, 0.0, 1.0 );
    float n_b = 5.0 + floor( 6.0 * hash11( h1 * 1.9 + 0.4 ) ) + 4.0 * clamp( sizeP, 0.0, 1.0 );
    int   tries = int( 3.0 + 5.0 * clamp( choiceP, 0.0, 1.0 ) );
    float draw = 0.06 * sceneTime + 0.1 * audioAdvance;
    vec3  col = mosaic( p, n_a, draw, tries );
    if ( g > 0.001 )
        col = mix( col, mosaic( p, n_b, draw, tries ), g );
    finish( col * 1.05 );
}
