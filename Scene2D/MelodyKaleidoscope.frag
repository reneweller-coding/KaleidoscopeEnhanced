#version 330 core
/*****************************************************************************\
 *                              MelodyKaleidoscope.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MELODY KALEIDOSCOPE: the mirrored motif is the melody itself.
 *
 *  The last eight seconds of pitch (audioMelody, 96 samples at 80 ms) are drawn as a glowing contour -- age along
 *  the wedge, pitch across it -- and folded n-way, so every phrase becomes an ornament that ages outward through
 *  the mirror.  The contour is thick where the melody was loud and thin where it was quiet, and the photo shows
 *  through it as the light behind stained glass.  Fold count fixed, rotation on the scene clock; the only thing
 *  that changes fast is what was sung.
 *
 *  Audio Reactivity:
 *    audioMelody[96] / audioMelodyHead / audioMelodyPhase -> the contour (the point), gliding outward
 *    audioMelodyPitch -> colour of the newest segment (light)
 *    sceneAdvance     -> rotation (continuous)
 *    audioKick        -> the centre flashes (light)
 *    audioLevel       -> brightness
 *
 *  Per-activation variety: sidesP (fold count), widthP (contour width), hueP.
 *
 *  @author René Weller
 */
out vec4          fragColor;     ///< The pixel's colour (output).
uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneAdvance;     ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float sceneTime;        ///< Seconds since this scene was activated.
uniform float audioAdvance;     ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                ///< backwards).
uniform float audioMelody[96];  ///< The melody: the dominant pitch every ~80 ms, a ring of 96 (~7.7 s); 0 = no clear
                                ///< pitch.
uniform float audioMelodyHead;  ///< Head of the audioMelody ring as a position 0..1 (the newest sample just behind it).
uniform float audioMelodyPhase; ///< Progress toward the next audioMelody sample, 0..1 (the contour glides by it).
uniform float audioMelodyPitch; ///< Pitch of the melody, 0..1 over the tracked range.
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioLevel;       ///< Overall loudness, 0..1.
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioChromaHue;   ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;     ///< Mood valence: 0 dark .. 1 bright.

uniform float sidesP; ///< Sides knob: fold count, 5..8.
uniform float widthP; ///< Width knob, 0..1.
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

/**  The melody at an age on the screen, gliding with the step under way.
 *
 * @param age  The age in samples (0 = the newest edge, continuous). (in)
 * @param vis  How far the segment there is shown: the newest fades in over its first step, the oldest out. (out)
 *
 * @return
 *   The melody pitch, 0..1.
 *
 * The ring is read at age - audioMelodyPhase, so the contour moves outward continuously; the segment between two
 * samples fades by its own age (whole steps plus the step under way), which runs on through a step.  Until 02.12.2026
 * the contour sat on the ring's whole steps and the whole ornament moved one sample outward every 80 ms.
 **/
float melodyAt( float age, out float vis )
{
    float ph = clamp( audioMelodyPhase, 0.0, 1.0 );
    int   hi = int( audioMelodyHead * 96.0 + 0.5 ) % 96;
    float k = clamp( age - ph, -1.0, 94.0 );
    float k0 = floor( k );
    float s = k0 + ph; // the segment's own age
    vis = smoothstep( 0.0, 1.0, s ) * ( 1.0 - smoothstep( 92.0, 94.0, s ) );
    int i0 = int( k0 );
    return mix( audioMelody[( hi + 95 - max( i0, 0 ) ) % 96], audioMelody[( hi + 95 - min( i0 + 1, 95 ) ) % 96],
                k - k0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  p = ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( aspect, 1.0 );

    float n = floor( ( sidesP > 1.5 ? sidesP : 6.0 ) + 0.5 );
    float hue = ( hueP > 0.001 ) ? hueP : 0.0;
    float w = 0.03 + 0.04 * clamp( widthP, 0.0, 1.0 );

    float r = length( p );
    float a = atan( p.y, p.x ) + sceneAdvance * 0.1;
    float sector = 6.2831853 / n;
    float loc = mod( a, sector );
    float mir = abs( loc - sector * 0.5 ) / ( sector * 0.5 ); // 0 (seam) .. 1 (wedge centre)

    // The contour: age runs outward (centre = now), pitch runs across the
    // wedge.  The contour's distance is measured against the sampled pitch
    // at this age, interpolated between neighbours.
    float age = clamp( r / 0.9, 0.0, 0.999 ) * 95.0;
    float vis;
    float pitch = melodyAt( age, vis );
    float across = mir; // pitch axis
    float d = abs( across - clamp( pitch, 0.0, 1.0 ) );
    float contour = exp( -d * d / ( w * w ) ) * vis;
    float halo = exp( -d * 8.0 ) * 0.35 * vis;

    // Colour by age and by the newest pitch; photo as the light behind.
    vec3 line_col = imgPalette( hue * 0.159 + 0.1 + 0.4 * ( age / 95.0 ) );
    vec3 new_col = imgPalette( hue * 0.159 + 0.6 + 0.3 * clamp( audioMelodyPitch, 0.0, 1.0 ) );
    line_col = mix( new_col, line_col, smoothstep( 0.0, 8.0, age ) );
    vec2 uv = 0.5 * vec2( mir * 0.6 + sceneAdvance * 0.01, r * 0.5 ); // the photo there and back: no edge
    vec3 glass = img( 1.0 - abs( fract( uv ) * 2.0 - 1.0 ) ) * line_col * 1.6;
    vec3 col = glass * contour * ( 0.8 + 0.6 * audioLevel ) + line_col * halo;
    // The dark field between: a dim photo so the ornament has a ground.
    col += img( 1.0 - abs( fract( uv + 0.25 ) * 2.0 - 1.0 ) ) * imgPalette( hue * 0.159 + 0.6 ) * 0.12;
    // Seams and centre.
    float seam = exp( -min( loc, sector - loc ) * 50.0 ) * 0.2;
    col += imgPalette( hue * 0.159 + 0.9 ) * seam;
    col += new_col * exp( -r * 10.0 ) * ( 0.5 + 1.5 * audioKick );
    col *= 0.85 + 0.35 * audioSwell;
    col *= 1.0 - 0.5 * smoothstep( 0.85, 1.15, r );

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
