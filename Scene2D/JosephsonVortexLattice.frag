#version 330 core
/*****************************************************************************\
 *                              JosephsonVortexLattice.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  JOSEPHSON VORTEX LATTICE: High-temperature layered superconductor Josephson junction array simulating quantized
 *  fluxon vortex lattices.
 *
 *  Cooper-pair phase isobars, vortex liquid melting transitions, soliton wave packets, and quantum phase photo
 *  mapping.
 *
 *    audioAdvance -> drives fluxon motion across superconductor layers
 *    audioKick    -> triggers vortex lattice melting into turbulent fluid
 *    audioBass    -> pulses Josephson plasma resonance frequency
 *    audioChromaHue-> rotates superconducting phase color spectrum
 *
 *  Per-activation variety:
 *    latticeP float fluxon vortex lattice density      (0.5..2.2)
 *    vortexP  float vortex core circulating intensity  (0.5..2.0)
 *    speedP   float fluxon drift velocity              (0.5..2.0)
 *    hueP     float phase palette hue offset           (0..6.28)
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

uniform float latticeP; ///< Lattice knob: fluxon vortex lattice density, 0.5..2.2.
uniform float vortexP;  ///< Vortex knob: vortex core circulating intensity, 0.5..2.
uniform float speedP;   ///< Speed knob, 0..1.
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    float ltc = ( latticeP > 0.0 ) ? latticeP : 1.0;
    float vrt = ( vortexP > 0.0 ) ? vortexP : 1.0;
    float spd = ( speedP > 0.0 ) ? speedP : 1.0;
    float hue = ( hueP > 0.0 ) ? hueP : 0.0;

    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;
    vec2 st = gl_FragCoord.xy / resolution;

    float t = time * 0.35 * spd + audioAdvance * 0.2;

    // Hexagonal / Triangular Abrikosov-Josephson lattice coordinates
    vec2 p = uv * 6.5 * ltc;
    p.x += t * 1.5;

    // Sine-Gordon soliton phase waves: phi(x,y)
    float phi1 = sin( p.x + sin( p.y * 1.5 + t ) * 1.2 * vrt );
    float phi2 = cos( p.y + sin( p.x * 1.5 - t ) * 1.2 * vrt );
    float phase_field = atan( phi2, phi1 );

    // Quantized vortex cores (zeros of superconducting order parameter)
    float core_grid = abs( sin( p.x * 0.866 + p.y * 0.5 ) * sin( p.x * 0.866 - p.y * 0.5 ) * sin( p.y ) );
    // (03.12.2026: the drums' light at 40 %, as in the scenes that write the factor first -- the recheck of the
    // catalogue bench)
    float vortex_cores = exp( -core_grid * 15.0 ) * ( 1.0 + audioKick * 1.0 );

    // Superconducting phase isobars (interference lines)
    float isobars = sin( phase_field * 12.0 + audioPhase * 4.0 );
    float lines = smoothstep( 0.65, 0.95, abs( isobars ) );
    // (03.12.2026: the frame follows the slow swell, V7d)

    // Photo texture mapping modulated by phase gradient
    vec2 phase_grad = vec2( phi1, phi2 ) * 0.04 * ( 1.0 + audioSwell * 0.8 );
    vec3 photo = img( 1.0 - abs( fract( 0.5 * ( st + phase_grad ) ) * 2.0 - 1.0 ) );

    // Quantum phase palette
    vec3 phase_color = imgPalette( ( phase_field + audioPhase ) * 0.159 );

    // Combine visualizer
    vec3 col = mix( photo * 0.85, phase_color, 0.45 + 0.25 * audioSwell );
    col += lines * vec3( 0.2, 0.9, 1.0 ) * ( 0.8 + audioHigh * 1.2 );
    // (03.12.2026: the drums' light at 40 %, as in the scenes that write the factor first -- the recheck of the
    // catalogue bench)
    col += vortex_cores * vec3( 1.0, 0.85, 0.3 ) * ( 1.5 + audioKick * 0.8 );

    if ( audioChromaHue != 0.0 )
        if ( hue > 0.001 )
            col = hueRot( col, hue );

    // Vignette
    float vig = smoothstep( 1.3, 0.35, length( uv ) );
    col *= vig;

    // Catalogue review: soft-knee exposure — hot audio compresses
    // instead of clipping the whole frame to white.
    vec3 cat_tone = ( col ) * 0.65;
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( cat_tone, 1.0 );
}
