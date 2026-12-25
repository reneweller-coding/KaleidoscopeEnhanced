#version 330 core
/*****************************************************************************\
 *                              MajoranaZeroModeBraid.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MAJORANA ZERO MODE BRAID: 1D topological superconductor nanowire array executing non-abelian Majorana zero-mode
 *  braiding operations.
 *
 *  Spacetime worldline braids, non-local qubit state encoding, topological phase protection, and continuous photo
 *  texture reflections.
 *
 *    audioAdvance -> executes non-abelian Majorana braiding exchanges
 *    audioKick    -> flashes topological quantum gate phase flips & qubit readout
 *    audioBass    -> undulates superconducting proximity gap and wire width
 *    audioChromaHue-> shifts non-abelian topological phase color grading
 *
 *  Per-activation variety:
 *    braidP    float Majorana braiding frequency & twist  (0.5..2.2)
 *    junctionP float nanowire junction cross spacing      (0.5..2.0)
 *    speedP    float braiding operation velocity          (0.5..2.0)
 *    hueP      float quantum state chromatic hue offset   (0..6.28)
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioCentroid;  ///< Spectral centroid (brightness of the sound), 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioSubBass;   ///< Sub-bass band level, 0..1.
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioMid;       ///< Mid band level, 0..1.
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioFlux;      ///< Spectral flux (how fast the spectrum changes), 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioBassSlow;  ///< The low band over about a second, 0..1: geometry may follow it (rule V7d).

uniform float braidP;    ///< Braid knob: Majorana braiding frequency & twist, 0.5..2.2.
uniform float junctionP; ///< Junction knob: nanowire junction cross spacing, 0.5..2.
uniform float speedP;    ///< Speed knob, 0..1.
uniform float hueP;      ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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


/**  IMG-PALETTE (house standard): colours come from a rotating arc in the CURRENT slideshow image, so every
 * activation inherits a fresh palette from the photos; the arc follows the musical key (audioChromaHue is circular-
 * slewed = jump-free) with a slow advance drift, valence shapes saturation.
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
    vec3  pc = ( interpolation * textureLod( tex0, puv, 4.0 ) + ( 1.0 - interpolation ) * textureLod( tex1, puv, 4.0 ) )
                   .rgb;
    float pg = dot( pc, vec3( 0.333 ) );
    return mix( vec3( pg ), pc, 0.55 + 0.45 * audioValence );
}

/**  Rotates a colour's hue by an angle (about the grey axis).
 *
 * @param c  The colour. (in)
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The colour with its hue turned.
 **/
vec3 hueRot( vec3 c, float a )
{
    vec3  k = vec3( 0.57735026919 );
    float cs = cos( a ), sn = sin( a );
    return c * cs + cross( k, c ) * sn + k * dot( k, c ) * ( 1.0 - cs );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float brd = ( braidP > 0.0 ) ? braidP : 1.0;
    float jnc = ( junctionP > 0.0 ) ? junctionP : 1.0;
    float spd = ( speedP > 0.0 ) ? speedP : 1.0;
    float hue = ( hueP > 0.0 ) ? hueP : 0.0;

    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;
    vec2 st = gl_FragCoord.xy / resolution;

    float t = time * 0.4 * spd + audioAdvance * 0.2;

    // Nanowire junction grid coordinates (T-junctions & Y-junctions)
    vec2 p = uv * 6.0 * jnc;

    // Majorana braiding worldlines weaving across each other
    float wire1 = abs( p.y - sin( p.x * 1.5 * brd + t * 3.0 ) * 0.8 );
    float wire2 = abs( p.y - cos( p.x * 1.5 * brd - t * 3.0 ) * 0.8 );
    float wire3 = abs( p.x - sin( p.y * 1.5 * brd + t * 2.5 ) * 0.8 );

    float wire_glow1 = exp( -wire1 * 25.0 );
    float wire_glow2 = exp( -wire2 * 25.0 );
    float wire_glow3 = exp( -wire3 * 25.0 );
    float all_wires = wire_glow1 + wire_glow2 + wire_glow3;

    // Majorana bound zero-mode endpoints (solitons at wire ends & crossings)
    float zero_mode_cross = wire_glow1 * wire_glow2 * 4.0 + wire_glow1 * wire_glow3 * 4.0;
    // (03.12.2026: the drums' light at 40 %, as in the scenes that write the factor first -- the recheck of the
    // catalogue bench)
    float majorana_flash = zero_mode_cross * ( 1.0 + audioKick * 1.4 );

    // Topological phase accumulation in the loop
    float loop_phase = sin( p.x * 3.0 + p.y * 3.0 + t * 2.0 );
    vec3  phase_color = imgPalette( ( loop_phase + audioPhase ) * 0.159 );

    // Photo texture mapping into the topological nanowire junctions
    vec2 photo_uv = st + vec2( wire_glow1 - wire_glow2, wire_glow3 ) * 0.04 * ( 1.0 + audioBassSlow );
    vec3 photo = img( 1.0 - abs( fract( 0.5 * ( photo_uv ) ) * 2.0 - 1.0 ) );

    // Combine visualizer
    vec3 col = mix( photo * 0.8, phase_color, 0.4 + 0.25 * audioSwell );
    col += all_wires * vec3( 0.1, 0.9, 1.0 ) * ( 1.0 + audioHigh * 1.2 );
    col += majorana_flash * vec3( 1.0, 0.95, 0.4 ) * 2.0;

    if ( audioChromaHue != 0.0 )
        if ( hue > 0.001 )
            col = hueRot( col, hue );

    // Vignette
    float vig = smoothstep( 1.35, 0.35, length( uv ) );
    col *= vig;

    fragColor = vec4( col, 1.0 );
}
