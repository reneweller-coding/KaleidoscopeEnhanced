#version 330 core
/*****************************************************************************\
 *                              SuperradiantTokamakIgnition.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SUPERRADIANT TOKAMAK IGNITION: 100% viewport-filling volumetric view from inside a burning magnetic confinement
 *  thermonuclear fusion core.
 *
 *  Toroidal magnetic flux surfaces, helical runaway electron beams, turbulent Alfven wave filaments, glowing
 *  divertor plates, and D-T fusion plasma.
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

uniform float plasmaP;  ///< Plasma knob, 0.5..2.2.
uniform float helicalP; ///< Helical knob, 0.5..2.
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
    float pls = ( plasmaP > 0.0 ) ? plasmaP : 1.0;
    float hel = ( helicalP > 0.0 ) ? helicalP : 1.0;
    float spd = ( speedP > 0.0 ) ? speedP : 1.0;
    float hue = ( hueP > 0.0 ) ? hueP : 0.0;

    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;

    float t = time * 0.35 * spd + audioAdvance * 0.2;

    // Inside-the-torus curved ray setup
    float r = length( uv );
    float angle = atan( uv.y, uv.x );

    // Toroidal and poloidal angles
    // The safety factor is an INTEGER: every use of phi below is periodic in
    // 2*pi only if its coefficient is a whole number, and 3.2*hel was not --
    // the filaments tore along the atan cut on the left (reported as a visible
    // edge).  Rational q is also where the islands of a real tokamak sit.
    float q_safety = 2.0 + floor( clamp( hel, 0.0, 1.0 ) * 2.99 ); // Safety factor q, integer
    float phi = angle + t * 0.5;                                   // Toroidal coordinate
    // (03.12.2026: the frame follows the slow swell, V7d)
    float theta = ( 1.0 / ( r + 0.1 ) ) * ( 1.2 + 0.4 * audioSwell ) + phi * q_safety;

    // Helical magnetic field lines & plasma filaments
    float filament1 = sin( theta * 6.0 - phi * 18.0 - time * 6.0 );
    float filament2 = cos( theta * 12.0 + phi * 12.0 + time * 4.0 );
    float plasma_core = exp( -abs( filament1 ) * 6.0 ) + exp( -abs( filament2 ) * 6.0 );

    // Alfvén wave turbulence ripples
    float alfven_wave = sin( r * 20.0 - time * 10.0 + sin( theta * 4.0 ) * 2.0 );
    float turbulence = exp( -abs( alfven_wave ) * 8.0 ) * ( 0.6 + 0.8 * audioHigh );
    // (03.12.2026: the frame follows the slow swell, V7d)

    // Photo texture advected by helical plasma vorticity
    // The V coordinate must wrap with phi too: theta carries q*phi, so it is
    // split into the radial part and a q*phi/(2pi) term that fract() closes.
    float theta_r = ( 1.0 / ( r + 0.1 ) ) * ( 1.2 + 0.4 * audioSwell );
    vec2  plasma_uv = vec2( phi / 6.2831853 + 0.5, theta_r * 0.075 + q_safety * phi / 6.2831853 );
    plasma_uv += vec2( filament1, filament2 ) * 0.02 * ( 1.0 + 1.5 * audioBassSlow );
    vec3 photo_plasma = img( abs( fract( plasma_uv ) * 2.0 - 1.0 ) ); // there and back: no edge

    // Thermonuclear fusion temperatures: Ultra-hot deuterium-tritium plasma core (100M Kelvin)
    vec3 plasma_hot = vec3( 0.9, 0.95, 1.0 ) * 3.0;    // Blinding white-hot core
    vec3 plasma_violet = vec3( 0.7, 0.15, 1.0 ) * 2.2; // High-energy Bremsstrahlung
    vec3 plasma_cyan = vec3( 0.1, 0.8, 1.0 ) * 2.0;    // Cyclotron radiation
    vec3 divertor_glow = vec3( 1.0, 0.35, 0.05 );      // Glowing hot tungsten divertor tiles

    vec3 plasma_emission = mix( plasma_cyan, plasma_violet, sin( theta * 2.0 ) * 0.5 + 0.5 );
    plasma_emission = mix( plasma_emission, plasma_hot, clamp( plasma_core * 0.6 - 0.2, 0.0, 1.0 ) );

    // Thermonuclear ignition flash on kick
    float ignition_flash = exp( -r * 3.0 ) * ( audioKick * 2.8 + audioSubBass * 1.5 );

    vec3 col = photo_plasma * ( plasma_emission * 0.8 + divertor_glow * 0.3 ) * pls;
    col += plasma_emission * ( plasma_core * 1.2 + turbulence * 0.8 );
    col += vec3( 1.0, 0.98, 0.95 ) * ignition_flash;

    // Toroidal chamber wall vignetting
    col *= smoothstep( 0.0, 0.12, r );

    col = hueRot( col, audioChromaHue + hue );
    col = pow( max( col, 0.0 ), vec3( 0.85 ) ); // Contrast boost
    col += vec3( 0.04, 0.02, 0.07 ) * audioSwell;

    // Catalogue review: soft-knee exposure — hot audio compresses
    // instead of clipping the whole frame to white.
    vec3 cat_tone = ( col ) * 0.45;
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( cat_tone, 1.0 );
}
