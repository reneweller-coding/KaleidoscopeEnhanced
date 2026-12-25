#version 330 core
/*****************************************************************************\
 *                              BioluminescentDeepSeaCombJelly.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  BIOLUMINESCENT DEEP SEA COMB JELLY: Macro-scale 3D visualization of a transparent deep-sea comb jelly
 *  (Ctenophore) with cascading rainbow diffraction ctene rows, pulsating gelatinous body walls, and luminous
 *  internal bio-lanterns.
 *
 *  Audio Reactivity:
 *    audioAdvance -> drives continuous ctene row diffraction wave progression
 *    audioKick    -> flashes internal bioluminescent lantern organs & pulse burst
 *    audioCentroid-> sharpens rainbow diffraction grating fringe resolution
 *    audioSubBass -> expands gelatinous jelly bell respiration breathing
 *    audioChromaHue-> steers the deep-sea rainbow diffraction spectrum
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

// Per-activation variety
uniform float speedP;       ///< Speed knob, 0..1.
uniform float cteneRowsP;   ///< Ctene rows knob, 6..10.
uniform float iridescenceP; ///< Iridescence knob, 0.8..1.6.
uniform float glowP;        ///< Glow / afterglow knob, 0..1.
uniform float hueP;         ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    float ang = audioChromaHue + audioAdvance * 0.04 + t * 6.2831853 + hueP;
    float rad = 0.16 + 0.08 * sin( audioAdvance * 0.013 );
    // the photo at a coarse mip (~64 texels): the point drifts with the key, and at full detail every fine line it
    // crossed flashed the palette for a few frames (the jump screening of 02.12.2026)
    vec2  puv = clamp( vec2( 0.5 ) + rad * vec2( cos( ang ), sin( ang ) ), 0.0, 1.0 );
    vec3  pc = ( interpolation * textureLod( tex0, puv, 4.0 ) + ( 1.0 - interpolation ) * textureLod( tex1, puv, 4.0 ) )
                   .rgb;
    float pg = dot( pc, vec3( 0.333 ) );
    return mix( vec3( pg ), pc, 0.55 + 0.45 * audioValence );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution.xy ) / min( resolution.x, resolution.y );

    float spd = ( speedP > 0.01 ) ? speedP : 1.0;
    float n_ctene = ( cteneRowsP > 1.0 ) ? floor( cteneRowsP + 0.5 ) : 8.0; // whole, or one row is cut off
    float irid = ( iridescenceP > 0.01 ) ? iridescenceP : 1.2;
    float glw = ( glowP > 0.01 ) ? glowP : 1.0;

    float t = time * 0.210 * spd + audioAdvance * 0.210 * spd;
    // Time base + music push: audioAdvance ALONE stands still in quiet
    // music (the reported "looks like a still picture" class).

    // Gelatinous jelly body coordinate
    float r = length( uv );
    float a = atan( uv.y, uv.x );

    // Oval body envelope with audio respiration
    float jelly_r = ( 0.33 + 0.06 * sin( audioSwell * 2.5 ) + 0.04 * audioSwell ); // 0.65 was LARGER than the frame
                                                                                   // half-height
    vec2  p_oval = uv * vec2( 1.0, 0.75 );
    float d_body = abs( length( p_oval ) - jelly_r );

    // 8 Ctene rows (comb rows) arranged around body perimeter
    float seg = 6.2831853 / n_ctene;
    float a_row = mod( a + seg * 0.5, seg ) - seg * 0.5;

    // Running rainbow diffraction grating waves traveling along ctene rows
    float ctene_phase = a * floor( 3.0 * irid + 0.5 ) - t * 4.0; // (whole waves round the body)
    vec3  rainbow_diffraction = vec3(
                                    sin( ctene_phase ),
                                    sin( ctene_phase + 2.094 ),
                                    sin( ctene_phase + 4.188 ) )
                                    * 0.5
                                + 0.5;

    // Glowing comb row cilia lines
    // Gate the rows onto the body SHELL: without the exp(-d_body...) term
    // they ran as full radial spokes from the centre -- the recording showed
    // a starburst, not an animal.
    // Arcs on the rim, not rays through the body: the angular mask picks
    // the row, the tight shell mask pins it to the surface, and the cilia
    // beat scrolls along each arc.
    float row_mask = exp( -pow( a_row / ( seg * 0.18 ), 2.0 ) );
    float shell_mask = exp( -pow( d_body * 14.0, 2.0 ) );
    float cilia_beat = 0.55 + 0.45 * sin( a * 60.0 - t * 5.0 );
    float row_glow = row_mask * shell_mask * cilia_beat * 1.7;

    // Internal bioluminescent organs (lantern nodes in center)
    float internal_lantern = exp( -r * 8.0 ) * ( 0.16 + 0.35 * audioKick );

    // Sample distorted background photo through transparent gelatinous body
    vec2 sample_uv = 1.0
                     - abs( fract( 0.5 * ( uv * 0.5 + vec2( sin( a * 4.0 ), cos( a * 4.0 ) ) * 0.03 + 0.5 ) ) * 2.0
                            - 1.0 );
    vec3 tex_col = img( sample_uv );

    // Translucent jelly color
    vec3 pal_base = imgPalette( r * 0.5 + 0.1 );
    vec3 jelly_base = mix( tex_col, pal_base, 0.4 ) * 0.35;

    // Add rainbow ctene rows and internal bio-lantern
    vec3 ctene_color = rainbow_diffraction * row_glow * 1.6 * ( 1.0 + 1.8 * audioKick ) * glw;
    vec3 lantern_color = vec3( 1.3, 1.6, 1.9 ) * internal_lantern;

    // Translucent membrane so the BODY reads, not just its rows.
    float membrane = exp( -d_body * 10.0 );
    vec3  membrane_col = imgPalette( 0.62 ) * membrane * 2.0;
    vec3  final_col = jelly_base + ctene_color + lantern_color + membrane_col;

    // Abyss water vignette
    float vig = 1.0 - smoothstep( 0.85, 1.4, r );
    final_col *= vig;

    final_col = pow( max( final_col, 0.0 ), vec3( 0.88 ) );
    // Highlights x0.5 before the clamp (17.10.2026): 14 % of the frame was bright, colourless and flat -- values
    // above 1 clipped to one plateau, which the soft knee and the auto exposure turned into a flat grey.  The
    // auto exposure lifts the frame back; the highlights keep their gradation.
    const float HiK = 0.5;
    // The light above white is kept (block L, 16-bit intermediates); an 8-bit target cuts it at 1.
    fragColor = vec4( clamp( final_col * HiK, 0.0, 3.0 ), 1.0 );
}
