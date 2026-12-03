#version 330 core
/*****************************************************************************\
 *                              BarberPoleAperture.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  BARBER POLE APERTURE: the barber pole illusion: diagonal stripes cut from the photo run sideways inside tall
 *  windows but seem to climb up (or sink), where the window ends bound them; three windows side by side, each with
 *  another slant of stripes.
 *
 *  The slants change with the section of the music, gliding over from the old to the new, the running follows the
 *  drive of the music.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSectionId/Prev/Age -> the stripes' slants glide to new ones at a section change
 *    audioAdvance    -> the stripes run (integrated)
 *
 *  Knobs: stripeP (how dense the stripes), hueP.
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
uniform float audioChromaHue;   ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSectionId; ///< Slot of the current song section in the analyzer's fingerprint store (-1: none yet).
uniform float audioSectionPrev; ///< Slot of the previous song section.
uniform float audioSectionAge;  ///< Seconds since the current song section began.

uniform float stripeP; ///< Stripe knob: how dense the stripes, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float asp = resolution.x / resolution.y;
    float wi = floor( clamp( ( p.x / asp + 0.5 ) * 3.0, 0.0, 2.999 ) );
    float cx = ( wi + 0.5 ) / 3.0 - 0.5;
    vec2  lc = vec2( p.x / asp - cx, p.y );
    float in_w = smoothstep( 0.014, 0.0, abs( lc.x ) - 0.135 ) * smoothstep( 0.014, 0.0, abs( lc.y ) - 0.43 );
    float blend = smoothstep( 0.0, 6.0, audioSectionAge );
    float ang_a = 0.35 + 0.5 * mod( max( audioSectionPrev, 0.0 ) + wi, 3.0 );
    float ang_b = 0.35 + 0.5 * mod( max( audioSectionId, 0.0 ) + wi, 3.0 );
    float ang = mix( ang_a, ang_b, blend ) + 0.2 * ( wi - 1.0 );
    float N = 14.0 + 14.0 * clamp( stripeP, 0.0, 1.0 );
    float s = dot( p, vec2( cos( ang ), sin( ang ) ) ) * N - 0.12 * audioAdvance - 0.1 * sceneTime;
    float tone = smoothstep( 0.42, 0.58, abs( fract( s ) - 0.5 ) * 2.0 );
    vec3  c = imgLod( p * 0.8 + 0.5, 1.0 );
    vec3  stripes = c * mix( 0.12, 1.25, tone );
    vec3  outside = imgLod( p * 0.8 + 0.5, 3.5 ) * 0.3;
    float frame = smoothstep( 0.012, 0.0, abs( max( abs( lc.x ) - 0.135, abs( lc.y ) - 0.43 ) ) - 0.004 );
    finish( mix( outside, stripes, in_w ) + 0.5 * frame * vec3( 0.8 ) );
}
