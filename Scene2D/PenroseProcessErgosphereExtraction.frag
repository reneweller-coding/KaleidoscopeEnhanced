#version 330 core
/*****************************************************************************\
 *                              PenroseProcessErgosphereExtraction.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PENROSE PROCESS ERGOSPHERE EXTRACTION: Relativistic rotational energy extraction from a spinning Kerr black hole
 *  inside its oblate ergosphere.
 *
 *  Decaying infalling geodesics, negative-energy orbits, extreme Doppler blueshifted escaping photon fans, and
 *  photo lensing.
 *
 *    audioAdvance -> accelerates black hole spin & frame-dragging swirl
 *    audioKick    -> injects high-energy matter chunks triggering Penrose bursts
 *    audioCentroid-> shifts relativistic beaming & Doppler color horizons
 *    audioSwell   -> widens ergosphere boundary radius & accretion thickness
 *    audioSubBass -> deepens event horizon gravitational shadow
 *
 *  Per-activation variety:
 *    spinP    float dimensionless Kerr spin parameter a/M   (0.7..0.99)
 *    ergoP    float ergosphere oblate deformation scale     (0.5..1.8)
 *    jetP     float escaping energy beam intensity          (0.6..2.2)
 *    lensP    float gravitational light bending strength    (0.8..2.5)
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
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioSubBass;   ///< Sub-bass band level, 0..1.
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioMid;       ///< Mid band level, 0..1.
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioFlux;      ///< Spectral flux (how fast the spectrum changes), 0..1.

uniform float spinP; ///< Spin knob, 0..1.
uniform float ergoP; ///< Ergo knob: ergosphere oblate deformation scale, 0.5..1.8.
uniform float jetP;  ///< Jet knob: escaping energy beam intensity, 0.6..2.2.
uniform float lensP; ///< Lens knob, 0..1.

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
    vec2  uv = ( gl_FragCoord.xy - 0.5 * resolution ) / min( resolution.x, resolution.y );
    float t = time * 0.4 + audioAdvance * 0.4;

    // Kerr geometry parameters
    float a_spin = ( spinP > 0.01 ? spinP : 0.95 );
    float M = 0.35;

    // Coordinate radius and polar angle
    float r = length( uv );
    float theta = atan( uv.y, uv.x );

    // Frame-dragging swirl
    float omega = 2.0 * a_spin * M / ( pow( r, 3.0 ) + a_spin * a_spin * r + 0.05 );
    float phi = theta + omega * 0.15 + t * 0.5;

    // Gravitational lensing warp
    float lens_str = ( lensP > 0.01 ? lensP : 1.2 );
    vec2  warped_uv = uv + vec2( cos( phi ), sin( phi ) ) * ( lens_str * 0.04 / ( r + 0.1 ) );

    // Horizons: Event Horizon r_plus and Ergosphere r_ergo(theta)
    float r_plus = M + sqrt( max( 0.001, M * M - a_spin * a_spin * 0.25 ) );
    float ergo_def = ( ergoP > 0.01 ? ergoP : 1.0 );
    float r_ergo = M + sqrt( max( 0.001, M * M - a_spin * a_spin * 0.25 * pow( cos( theta ), 2.0 ) ) ) * ergo_def;

    // Inside event horizon (shadow)
    float horizon_mask = smoothstep( r_plus - 0.02, r_plus + 0.03, r );

    // Ergosphere region: r_plus < r < r_ergo
    float in_ergosphere = smoothstep( r_plus, r_plus + 0.04, r ) * smoothstep( r_ergo + 0.08, r_ergo, r );

    // Penrose particle splitting & escaping beams
    float beam_count = 6.0;
    float beams = pow( sin( phi * beam_count - t * 2.0 ) * 0.5 + 0.5, 4.0 );
    beams *= in_ergosphere * ( jetP > 0.01 ? jetP : 1.2 ) * ( 1.0 + 2.5 * audioKick );

    // Relativistic Doppler beaming across disk (approaching side brighter & blueshifted)
    float doppler = sin( phi ) * 0.5 + 0.5;
    float doppler_factor = pow( doppler + 0.2, 2.5 );

    // Accretion swirl ribbons
    float swirl = sin( log( r + 0.01 ) * 8.0 - phi * 2.0 + t ) * 0.5 + 0.5;
    swirl *= smoothstep( r_plus, r_plus + 0.1, r ) * exp( -r * 2.5 );

    // Color synthesis using photo palette modulated by Doppler shift
    vec3 col_ergo = imgPalette( fract( phi * 0.159 + doppler * 0.4 + t * 0.05 ) );
    vec3 col_beams = imgPalette( fract( doppler + 0.5 + audioCentroid ) ) * 2.5;
    vec3 col_swirl = imgPalette( fract( r * 0.5 + 0.25 ) ) * ( 0.8 + 0.6 * audioSwell );

    // Sample warped background photo
    vec2 bg_coord = 1.0 - abs( fract( 0.5 * ( warped_uv * 0.5 + 0.5 ) ) * 2.0 - 1.0 );
    vec3 bg_col = img( bg_coord ) * 0.35;

    vec3 col = bg_col * horizon_mask;
    col += col_ergo * in_ergosphere * ( 1.2 + 0.8 * audioBass ) * doppler_factor;
    col += col_beams * beams;
    col += col_swirl * swirl * doppler_factor;

    // Central horizon shadow ring glow
    float ring_glow = exp( -abs( r - r_plus ) * 40.0 ) * ( 1.0 + 3.0 * audioKick );
    col += imgPalette( t * 0.1 ) * ring_glow * 1.5;

    // Ergosphere boundary line
    float ergo_line = exp( -abs( r - r_ergo ) * 30.0 ) * 0.8;
    col += imgPalette( audioAdvance * 0.05 ) * ergo_line;

    // Soft knee compression
    col /= 1.0 + 0.35 * max( col.r, max( col.g, col.b ) );
    fragColor = vec4( clamp( col, 0.0, 1.0 ), 1.0 );
}
