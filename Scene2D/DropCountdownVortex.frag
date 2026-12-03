#version 330 core
/*****************************************************************************\
 *                              DropCountdownVortex.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  DROP COUNTDOWN VORTEX: a vortex that counts down to the drop.
 *
 *  The host predicts the next 8-bar boundary (audioPhraseLeft, seconds); rings of the vortex are spaced one beat
 *  apart and slide toward the throat as the boundary nears, tightening and heating with the build-up -- and on the
 *  drop they snap shut and the vortex blows out into a bright tube.  When no tempo is known the vortex just turns
 *  and breathes with the level.
 *
 *  Audio Reactivity:
 *    audioPhraseLeft -> ring spacing/speed (the countdown)
 *    audioBuildUp    -> the throat narrows and the colour heats
 *    audioDrop       -> the snap and blow-out
 *    audioBeatPhase  -> each ring pulses on its beat
 *    audioBass       -> throat glow
 *    sceneAdvance    -> vortex rotation, continuous
 *
 *  Per-activation variety: twistP (arm twist), throatP (throat size), hueP.
 *
 *  @author René Weller
 */
out vec4          fragColor;     ///< The pixel's colour (output).
uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneAdvance;    ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;    ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                               ///< backwards).
uniform float audioPhraseLeft; ///< Seconds left to the next 8-bar phrase boundary.
uniform float audioPhrasePos;  ///< Position within the current 8-bar phrase, 0..1.
uniform float audioBuildUp;    ///< Build-up toward a drop, 0..1.
uniform float audioDrop;       ///< Drop envelope: high after a detected drop, decaying.
uniform float audioBeatPhase;  ///< Position within the current beat, 0..1.
uniform float audioBass;       ///< Bass band level, 0..1.
uniform float audioLevel;      ///< Overall loudness, 0..1.
uniform float audioSwell;      ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioChromaHue;  ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;    ///< Mood valence: 0 dark .. 1 bright.

uniform float twistP;  ///< Twist knob, 0..1.
uniform float throatP; ///< Throat knob: throat size, 0.8..1.3.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

    float tw = ( twistP > 0.001 ) ? twistP : 1.0;
    float thr = ( throatP > 0.01 ) ? throatP : 1.0;
    float hue = ( hueP > 0.001 ) ? hueP : 0.0;

    // Tempo known?  A smooth blend, not a step: the moment the tracker locks
    // (or loses) the tempo must not jump the rings.
    float known = smoothstep( 0.0, 0.6, audioPhraseLeft );
    float left = mix( 12.0, audioPhraseLeft, known );
    // The tension built toward the boundary lets go over the next phrase's first 8 % instead of in one frame (the
    // throat sprang open at every boundary -- the jump screening of 02.12.2026).
    float release = 1.0 - smoothstep( 0.0, 0.08, clamp( audioPhrasePos, 0.0, 1.0 ) );
    float tension = max( clamp( 1.0 - left / 16.0, 0.0, 1.0 ), release ) * ( 0.35 + 0.65 * audioBuildUp );
    float drop = audioDrop;

    float r = length( p );
    float a = atan( p.y, p.x );

    // Tube depth: 1/r.  The throat narrows with the tension and blows open
    // on the drop.
    // The drop is LIGHT (the throat floods), not a geometry blow-out (V7d).
    float throat = 0.10 * thr * mix( 1.0, 0.55, tension );
    float depth = throat / max( r, 0.01 );

    // Rings one beat apart along the depth.  Their phase is the countdown:
    // as seconds-to-boundary shrink, the rings slide toward the throat.
    // (left in seconds; a ring per beat at ~0.47 s means ~2 rings per second.)
    // one ring per beat on the phrase's own clock (32 beats): left x 2.1 sprang by the phrase's length at every
    // boundary, a whole number of rings only at 126 bpm
    float rings_phase = audioPhrasePos * 32.0;
    float ring_coord = depth * 1.4 - rings_phase + sceneAdvance * 0.0;
    float ring = pow( 0.5 + 0.5 * cos( ring_coord * 6.2831853 ), 6.0 );
    // Each ring pulses on its beat.
    ring *= 0.6 + 0.6 * ( 0.5 + 0.5 * cos( audioBeatPhase * 6.2831853 ) );

    // Spiral arms twisting into the throat, turning with the music.
    float arms = 0.5 + 0.5 * cos( a * 5.0 + depth * tw * 1.6 - sceneAdvance * 0.8 - drop * 4.0 );
    arms = pow( arms, 3.0 );

    // Colour: cool at the rim, heating toward the throat and with the tension.
    vec3  cool = imgPalette( hue * 0.159 + 0.35 );
    vec3  hot = imgPalette( hue * 0.159 + 0.9 ) * 1.5;
    float heat = clamp( 1.0 - r * 1.2, 0.0, 1.0 ) * 0.5 + tension * 0.6;
    vec3  base = mix( cool, hot, heat );

    vec3 col = base * ( 0.10 + 0.9 * ring + 0.45 * arms ) * ( 0.75 + 0.6 * audioLevel );
    // Photo texture rolled onto the tube, faint.
    vec2 tuv = vec2( a * 0.15915494 + sceneAdvance * 0.02, fract( depth * 0.15 ) );
    col += img( fract( tuv ) ) * 0.18 * ( 1.0 - tension * 0.5 );

    // Throat glow with the bass; on the drop the throat floods the picture.
    // (the bass at 0.6, from 1.4: the throat flared with every bass note -- 27 flicker frames on the catalogue
    // bench, 03.12.2026)
    float glow = exp( -r / ( 0.12 + 0.3 * drop ) ) * ( 0.5 + 0.6 * audioBass + 2.0 * drop );
    col += hot * glow;

    // Depth fog: far rings fade (fog rises with distance, correct sign).
    float fog = 1.0 - exp( -depth * 0.06 );
    col = mix( col, cool * 0.05, clamp( fog, 0.0, 0.85 ) );
    col *= 0.85 + 0.35 * audioSwell;

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
