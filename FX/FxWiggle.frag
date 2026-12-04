#version 330 core
/*****************************************************************************\
 *                              FxWiggle.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  FX WIGGLE: hand-drawn "boil" -- the frame-to-frame line wobble of traditional cel animation shot on twos/threes.
 *
 *  A noise field re-seeds only on quantised time holds, never every frame
 *  and never at a rate the music can shift, and each hold eases into the
 *  next, so the whole drawing wobbles as one instead of dissolving into
 *  per-pixel video noise; a secondary coarse field adds a registration
 *  drift and paper grain, eased the same way.
 *    interpolation -> cross-fades the two wiggled scene layers
 *    audioLevel    -> strengthens the line-boil displacement
 *    audioChromaHue-> sets the hue of the highlight tint added in the highs
 *    audioHigh     -> adds a touch of that harmonic-hue tint
 *    audioSubBass  -> subtle overall brightness pulse
 *    audioBeat     -> subtle overall brightness pulse
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).
// FxWiggle.frag — the boil of hand-drawn animation.
// -----------------------------------------------------------------------
// Drawn animation wobbles because each frame was drawn separately: the line
// never lands in quite the same place twice.  Two properties make that read as
// hand-made rather than as a glitch, and both are easy to get wrong.
//
// It HOLDS.  Traditional animation is shot on twos or threes — the same drawing
// is exposed for two or three frames — so the wobble steps at eight to twelve
// times a second, not at sixty.  A displacement that updates every frame is
// video noise, not a boil.  So the noise field is seeded from a quantised time
// and jumps between holds.
//
// And the hold rate is CONSTANT.  It is tempting to drive it from the music, but
// `floor(time * rate)` with a rate that moves does not speed the boil up — it
// makes the step index jump backwards and forwards, and the drawing stutters at
// random.  The music changes how FAR the line moves, never how often.
uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform sampler2D texDepth0;     ///< Depth buffer of the current 3D scene (the source of tex0).
uniform sampler2D texDepth1;     ///< Depth buffer of the next 3D scene (the source of tex1).
uniform vec2      depthValid;    ///< 1 where texDepth0 (x) and texDepth1 (y) hold a 3D scene's depth, else 0.
uniform vec2      nearFar;       ///< Near and far clip distances.
uniform float     tanHalfFov;    ///< Tangent of half the vertical field of view of the 3D scene.
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioBeat;      ///< Beat envelope, 0..1.
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioSubBass;   ///< Sub-bass band level, 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioAmbient;   ///< How ambient (sustained, beatless) the music is, 0..1.

uniform float wiggleP; ///< preset: how far the line moves
uniform float holdP;   ///< preset: holds per second (the "on twos" rate)
uniform float grainP;  ///< preset: paper grain

/**  A hue as a colour (the house palette).
 *
 * @param h  The hue, 0..1. (in)
 *
 * @return
 *   The colour (RGB).
 **/
vec3 hue2rgb( float h )
{
    return clamp( abs( mod( h * 6.0 + vec3( 0.0, 4.0, 2.0 ), 6.0 ) - 3.0 ) - 1.0, 0.0, 1.0 );
}

/**  Pseudo-random number 0..1 from a 3D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash31( vec3 p )
{
    p = fract( p * 0.1031 );
    p += dot( p, p.yzx + 33.33 );
    return fract( ( p.x + p.y ) * p.z );
}

/**  Smooth 3D value noise, 0..1.
 *
 * @param x  The point. (in)
 *
 * @return
 *   The noise value.
 **/
float vnoise3( vec3 x )
{
    vec3 i = floor( x ), f = fract( x );
    f = f * f * ( 3.0 - 2.0 * f );
    return mix( mix( mix( hash31( i + vec3( 0, 0, 0 ) ), hash31( i + vec3( 1, 0, 0 ) ), f.x ),
                     mix( hash31( i + vec3( 0, 1, 0 ) ), hash31( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
                mix( mix( hash31( i + vec3( 0, 0, 1 ) ), hash31( i + vec3( 1, 0, 1 ) ), f.x ),
                     mix( hash31( i + vec3( 0, 1, 1 ) ), hash31( i + vec3( 1, 1, 1 ) ), f.x ), f.y ),
                f.z );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  uv = gl_FragCoord.xy / resolution;
    float aspect = resolution.x / max( resolution.y, 1.0 );

    // The hold.  A fixed rate, quantised — see the note at the top on why this
    // must not follow the music.
    float rate = mix( 6.0, 14.0, clamp( holdP, 0.0, 1.0 ) );
    // (04.12.2026: the holds are cross-faded now -- each drawing eases into the next over the second half of its hold
    // -- and the kick no longer sets how far the line moves.  Stepped, the whole frame jumped to a new wobble and a
    // new registration six to fourteen times a second: discontinuous by design, and the show must not be anywhere;
    // three jumps on the bench with the event piece.  The look of the boil stays, its steps do not.)
    float th = time * rate;
    float hold = floor( th );
    float blend = smoothstep( 0.5, 1.0, fract( th ) );
    float hnext = float( int( hold ) + 1 ); // (not hold + 1.0: the GPU folds that into the next step's product and
                                            // the hash differs at the turn -- the trap of 02.12.2026)

    // A low-frequency field, re-seeded on every hold, so the whole drawing
    // shifts as one rather than dissolving into per-pixel noise.
    vec2  q = vec2( uv.x * aspect, uv.y ) * 3.2;
    float nx = mix( vnoise3( vec3( q, hold * 1.7 ) ), vnoise3( vec3( q, hnext * 1.7 ) ), blend ) - 0.5;
    float ny = mix( vnoise3( vec3( q + 17.3, hold * 1.7 + 4.1 ) ), vnoise3( vec3( q + 17.3, hnext * 1.7 + 4.1 ) ),
                    blend )
               - 0.5;

    // A second, coarser field gives the whole frame a slight drift, which is the
    // registration error of the paper on the pegs.
    float rx = mix( hash31( vec3( hold, 3.0, 7.0 ) ), hash31( vec3( hnext, 3.0, 7.0 ) ), blend ) - 0.5;
    float ry = mix( hash31( vec3( hold, 11.0, 2.0 ) ), hash31( vec3( hnext, 11.0, 2.0 ) ), blend ) - 0.5;

    float amp = ( 0.0022 + 0.0075 * clamp( wiggleP, 0.0, 2.0 ) )
                * ( 0.6 + 0.8 * audioLevel );
    vec2  off = ( vec2( nx, ny ) * 1.0 + vec2( rx, ry ) * 0.35 ) * amp;

    vec3 a = texture( tex0, uv + off ).rgb;
    vec3 b = texture( tex1, uv + off ).rgb;
    vec3 col = mix( b, a, clamp( interpolation, 0.0, 1.0 ) );

    // Paper grain, also held: grain that changes every frame is television snow.
    float g = hash31( vec3( floor( gl_FragCoord.xy * 0.5 ), hold ) );
    col *= 1.0 - clamp( grainP, 0.0, 1.0 ) * 0.16 * ( g - 0.35 );

    // A thin held vignette, as if the drawing were lit unevenly on the stand.
    vec2  c = ( uv - 0.5 ) * vec2( aspect, 1.0 );
    float vig = 1.0 - 0.28 * dot( c, c ) * ( 0.7 + 0.5 * clamp( grainP, 0.0, 1.0 ) );
    col *= vig;

    col *= 1.0 + 0.14 * audioBeat + 0.10 * audioSubBass;
    col += hue2rgb( fract( 0.10 + 0.15 * sin( audioChromaHue ) ) ) * 0.04 * audioHigh;
    col = col / ( 1.0 + col * 0.10 );
    fragColor = vec4( col, 1.0 );
}
