#version 330 core
/*****************************************************************************\
 *                              KluverFormConstants.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  KLUVER FORM CONSTANTS: the four geometric hallucination forms -- tunnel, spiral, lattice, cobweb -- as one
 *  continuously morphing field.
 *
 *  Each form is a phase function over the retinal (log-polar) plane; the blend between them is picked by the
 *  arousal axis and drifts on the scene clock, always by smooth weights, never by a switch.  The photo is the
 *  colour source: the forms are stripes of it.  The whole field flows steadily toward (or from) the centre; the
 *  camera never moves.
 *
 *  Audio Reactivity:
 *    audioArousal -> which forms dominate (slow blend)
 *    sceneAdvance -> the flow and the drift of the blend (continuous)
 *    audioKick    -> stripe brightness (light)
 *    audioSwell   -> stripe contrast (slow)
 *    audioLevel   -> brightness
 *
 *  Per-activation variety: densP (stripe density), twistP, hueP.
 *
 *  @author René Weller
 */
out vec4          fragColor;     ///< The pixel's colour (output).
uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneAdvance;   ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float sceneTime;      ///< Seconds since this scene was activated.
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioArousal;   ///< Arousal of the music (energy, rhythm, brightness), 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.

uniform float densP;  ///< Density knob, 0..1.
uniform float twistP; ///< Twist knob, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

/**  The photo at a coordinate: the cross-fade of tex0 and tex1.
 *
 * @param uv  Coordinate in the photo, 0..1. (in)
 *
 * @return
 *   The cross-faded photo colour (RGB).
 **/
vec3 img( vec2 uv )
{
    return ( interpolation * texture( tex0, uv ) + ( 1.0 - interpolation ) * texture( tex1, uv ) ).rgb;
}

/**  The house palette: a colour of the photo on an arc that turns with the music's hue.
 *
 * @param t  Position on the palette arc, 0..1 for one turn. (in)
 *
 * @return
 *   The palette colour (RGB).
 **/
vec3 imgPalette( float t )
{
    float ang = audioChromaHue + audioAdvance * 0.04 + t * 6.2831853;
    float rad = 0.16 + 0.08 * sin( audioAdvance * 0.013 );
    // the photo at a coarse mip (~64 texels): the point drifts with the key, and at full detail every fine line it
    // crossed flashed the palette for a few frames (the jump screening of 02.12.2026)
    vec2  puv = clamp( vec2( 0.5 ) + rad * vec2( cos( ang ), sin( ang ) ), 0.0, 1.0 );
    vec3 col = ( interpolation * textureLod( tex0, puv, 4.0 ) + ( 1.0 - interpolation ) * textureLod( tex1, puv, 4.0 ) )
                   .rgb;
    float g = dot( col, vec3( 0.333 ) );
    return mix( vec3( g ), col, 0.55 + 0.45 * audioValence );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  p = ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( aspect, 1.0 );

    float hue = ( hueP > 0.001 ) ? hueP : 0.0;
    float dens = 6.0 + 8.0 * clamp( densP, 0.0, 1.0 );
    float twist = 0.5 + 2.0 * clamp( twistP, 0.0, 1.0 );
    float flow = sceneAdvance * 0.5 + sceneTime * 0.08;

    // Retinal coordinates: log-polar (the cortical map).
    float r = max( length( p ), 1e-3 );
    float th = atan( p.y, p.x );
    float lr = log( r );
    // The four form constants as phase fields (each periodic in lr/th):
    //   tunnel:  stripes in lr (concentric rings) flowing inward
    //   spiral:  stripes in lr + twist*th
    //   lattice: a checker of lr and th
    //   cobweb:  radial spokes and rings together
    float tunnel = sin( lr * dens - flow );
    // A whole number of arms: twist * 3.0 rolled as any number and the spiral tore along atan's cut (17.10.2026).
    float spiral = sin( lr * dens + th * floor( twist * 3.0 + 0.5 ) - flow );
    float lattice = sin( lr * dens - flow ) * sin( th * 8.0 + flow * 0.3 );
    float cobweb = max( sin( th * 12.0 ), sin( lr * dens * 0.7 - flow * 0.7 ) );
    // Blend weights: arousal picks the family (calm -> tunnel/cobweb,
    // excited -> spiral/lattice), drifting on the scene clock; all four
    // weights stay positive and sum to one.
    float ar = clamp( audioArousal, 0.0, 1.0 );
    float d1 = 0.5 + 0.5 * sin( sceneAdvance * 0.1 + sceneTime * 0.02 );
    float d2 = 0.5 + 0.5 * sin( sceneAdvance * 0.07 + 1.7 );
    vec4  w = vec4( ( 1.0 - ar ) * ( 0.4 + 0.6 * d1 ),
                    ar * ( 0.4 + 0.6 * d2 ),
                    ar * ( 0.4 + 0.6 * ( 1.0 - d1 ) ),
                    ( 1.0 - ar ) * ( 0.4 + 0.6 * ( 1.0 - d2 ) ) );
    w += 0.08;
    w /= ( w.x + w.y + w.z + w.w );
    float field = w.x * tunnel + w.y * spiral + w.z * lattice + w.w * cobweb;
    // Stripes: the field thresholded softly; contrast on the swell.
    float contrast = 0.35 + 0.5 * clamp( audioSwell, 0.0, 1.0 );
    // Toward the centre the rings crowd below a pixel (lr -> -inf); there the stripes fade to their mean instead of
    // aliasing into a flicker as they flow (the jump screening of 02.12.2026).
    float crowd = smoothstep( 0.6, 1.6, fwidth( lr * dens ) );
    float stripe = mix( smoothstep( -0.2, 0.2, field ), 0.5, crowd );
    // Colour: the photo sampled by the field phase and the angle.
    // Mirrored, not wrapped: the photo does not tile, and fract() cut it along the left axis and in rings.  Across
    // the angle the triangle wave has period 1 in th / 2 pi, so it meets itself after a turn.
    vec2 suv = abs( fract( vec2( ( lr * 0.15 - flow * 0.02 ) * 0.5, th / 6.2831853 + 0.5 ) ) * 2.0 - 1.0 );
    vec3 photo = img( suv );
    vec3 pal_a = imgPalette( hue * 0.159 + 0.0 );
    vec3 pal_b = imgPalette( hue * 0.159 + 0.5 );
    vec3 col = mix( pal_a * 0.4, photo * 1.2 + pal_b * 0.2, stripe );
    col = mix( vec3( dot( col, vec3( 0.333 ) ) ), col, 0.7 + 0.3 * contrast );
    col *= 0.6 + 0.8 * contrast * stripe + 0.3;
    // The stripe edges glow on the kick.
    float edge = exp( -abs( field ) * 6.0 );
    col += imgPalette( hue * 0.159 + 0.9 ) * edge * ( 0.1 + 0.7 * audioKick );
    // Central fovea: bright, soft.
    col += pal_b * exp( -r * 4.0 ) * 0.4;
    col *= 0.75 + 0.5 * audioLevel;

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    // Highlights x0.7 before the clamp (17.10.2026): 12 % of the frame was bright, colourless and flat -- values
    // above 1 clipped to one plateau, which the soft knee and the auto exposure turned into a flat grey.  The
    // auto exposure lifts the frame back; the highlights keep their gradation.
    const float HiK = 0.7;
    fragColor = vec4( clamp( cat_tone * HiK, 0.0, 1.0 ), 1.0 );
}
