#version 330 core
/*****************************************************************************\
 *                              CasimirCavityVacuumFluctuations.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CASIMIR CAVITY VACUUM FLUCTUATIONS: Nanoscale optical cavity between two reflecting mirrors displaying
 *  zero-point quantum field fluctuations, dynamical Casimir photon pair production, standing-wave mode
 *  quantization, and thin-film dielectric photo reflections.
 *
 *    audioAdvance -> drives vacuum electromagnetic field mode evolution
 *    audioKick    -> triggers dynamical Casimir photon pair creation flashes
 *    audioSubBass -> modulates nanoscale cavity gap distance
 *    audioHigh    -> excites high-frequency ultraviolet quantum modes
 *
 *  Per-activation variety:
 *    gapP    float cavity plate separation gap        (0.5..2.2)
 *    fluctP  float vacuum fluctuation amplitude       (0.5..2.0)
 *    speedP  float quantum phase evolution velocity   (0.5..2.0)
 *    hueP    float dielectric color hue offset        (0..6.28)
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

uniform float gapP;   ///< Gap knob: cavity plate separation gap, 0.5..2.2.
uniform float fluctP; ///< Fluct knob: vacuum fluctuation amplitude, 0.5..2.
uniform float speedP; ///< Speed knob, 0..1.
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

/**  2D Noise hash
 *
 * @param p  The point. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash21( vec2 p )
{
    p = fract( p * vec2( 234.34, 435.21 ) );
    p += dot( p, p + 34.23 );
    return fract( p.x * p.y );
}

/**  Smooth 2D value noise, 0..1.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The noise value.
 **/
float noise2D( vec2 p )
{
    vec2 i = floor( p );
    vec2 f = fract( p );
    vec2 u = f * f * ( 3.0 - 2.0 * f );
    return mix(
        mix( hash21( i + vec2( 0.0, 0.0 ) ), hash21( i + vec2( 1.0, 0.0 ) ), u.x ),
        mix( hash21( i + vec2( 0.0, 1.0 ) ), hash21( i + vec2( 1.0, 1.0 ) ), u.x ),
        u.y );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float gp = ( gapP > 0.0 ) ? gapP : 1.0;
    float flc = ( fluctP > 0.0 ) ? fluctP : 1.0;
    float spd = ( speedP > 0.0 ) ? speedP : 1.0;
    float hue = ( hueP > 0.0 ) ? hueP : 0.0;

    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;
    vec2 st = gl_FragCoord.xy / resolution;

    float t = time * 0.4 * spd + audioAdvance * 0.2;

    // Dynamic cavity gap spacing
    float cavity_gap = ( 0.45 + 0.15 * sin( t * 0.8 ) + 0.2 * audioSubBass ) * gp;
    // (a slow twin for what places things: rule V7d, 03.12.2026)
    float cavity_gap_s = ( 0.45 + 0.15 * sin( t * 0.8 ) + 0.2 * audioBassSlow ) * gp;

    // Quantized cavity standing wave modes: sin(n * pi * x / L)
    float standing_modes = 0.0;
    for ( float n = 1.0; n <= 6.0; ++n )
    {
        float k = n * 3.14159 / cavity_gap_s;
        float wave = sin( uv.y * k + t * n * 0.8 ) * cos( uv.x * k * 0.7 - t * n * 0.5 );
        standing_modes += wave / n;
    }

    // Zero-point vacuum fluctuations (multi-octave stochastic field)
    vec2  q_coord = uv * 14.0;
    float vac1 = noise2D( q_coord + vec2( t * 2.0, -t * 1.5 ) );
    float vac2 = noise2D( q_coord * 2.0 - vec2( t * 3.0, t * 2.5 ) );
    float vac3 = noise2D( q_coord * 4.0 + vec2( -t * 4.0, t * 3.5 ) );
    float vac_fluct = ( vac1 + vac2 * 0.5 + vac3 * 0.25 ) * flc;

    // Dynamical Casimir photon pair creation sparks on kick
    float pair_creation = pow( noise2D( uv * 25.0 + t * 5.0 ), 4.0 ) * ( audioKick * 4.0 + audioHigh * 2.0 );

    // Dielectric mirror reflection photo mapping
    vec2 photo_uv = st + vec2( sin( uv.y * 10.0 + standing_modes ), cos( uv.x * 10.0 - standing_modes ) ) * 0.03 * flc;
    vec3 photo = img( 1.0 - abs( fract( 0.5 * ( photo_uv ) ) * 2.0 - 1.0 ) );

    // Quantum vacuum palette (deep indigo, electric cyan, violet-gold)
    vec3 vac_color = imgPalette( 0.30 * vac_fluct ) * ( 0.5 + 1.0 * vac_fluct );
    vac_color += standing_modes * vec3( 0.5, 0.2, 0.8 ) * ( 1.0 + audioSwell );

    // Combine visualizer
    vec3 col = mix( photo * 0.8, vac_color, 0.5 + 0.2 * audioLevel );
    col += pair_creation * vec3( 1.0, 0.95, 0.85 );

    if ( audioChromaHue != 0.0 )
        if ( hue > 0.001 )
            col = hueRot( col, hue );

    // Cavity edge mirrors
    float edge_mirror = smoothstep( 0.0, 0.15, abs( uv.y ) - cavity_gap * 0.8 );
    col = mix( col, vec3( 0.9, 0.95, 1.0 ) * ( photo + 0.3 ), edge_mirror * 0.4 );

    // Catalogue review: soft-knee exposure — hot audio compresses
    // instead of clipping the whole frame to white.
    vec3 cat_tone = ( col ) * 0.6;
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( cat_tone, 1.0 );
}
