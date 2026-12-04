#version 330 core
/*****************************************************************************\
 *                              SonoluminescenceBubble.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SONOLUMINESCENCE BUBBLE: Acoustic cavitation bubble collapse in an ultrasonic standing wave field.
 *
 *  Adiabatic gas compression generates a picosecond-duration 20,000K plasma flash with spherical acoustic
 *  shockwaves, water refraction caustics, and liquid photo distortion.
 *
 *    audioAdvance -> cycles ultrasonic acoustic compression phases
 *    audioKick    -> triggers maximum adiabatic bubble collapse & plasma flash
 *    audioBass    -> drives ultrasonic standing wave amplitude
 *    audioCentroid-> shifts plasma blackbody emission temperature
 *
 *  Per-activation variety:
 *    cavityP float cavitation bubble scale & radius       (0.5..2.2)
 *    shockP  float acoustic shockwave ring intensity      (0.5..2.0)
 *    speedP  float ultrasonic frequency velocity          (0.5..2.0)
 *    hueP    float plasma spectrum chromatic hue offset   (0..6.28)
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
uniform float audioBassSlow;  ///< The low band over about a second, 0..1: geometry may follow it (rule V7d).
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

uniform float cavityP; ///< Cavity knob: cavitation bubble scale & radius, 0.5..2.2.
uniform float shockP;  ///< Shock knob: acoustic shockwave ring intensity, 0.5..2.
uniform float speedP;  ///< Speed knob, 0..1.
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
    float cav = ( cavityP > 0.0 ) ? cavityP : 1.0;
    float shk = ( shockP > 0.0 ) ? shockP : 1.0;
    float spd = ( speedP > 0.0 ) ? speedP : 1.0;
    float hue = ( hueP > 0.0 ) ? hueP : 0.0;

    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;
    vec2 st = gl_FragCoord.xy / resolution;

    float t = time * 0.4 * spd + audioAdvance * 0.2;

    float r = length( uv );
    float angle = atan( uv.y, uv.x );

    // Ultrasonic standing wave cycle: expansion -> violent collapse -> rebound
    float cycle = fract( t * 1.5 + audioPhase * 0.5 );
    // (03.12.2026: the frame follows the slow swell, V7d)
    float bubble_r = ( 0.28 * sin( cycle * 3.14159 ) + 0.05 ) * cav * ( 1.0 + 0.3 * audioBassSlow );

    // Instant of maximum collapse and picosecond flash
    // The flash's distance from 0.95 the short way round the cycle: cut at the cycle's end it went from 0.74 to
    // nothing in one frame at every turn (04.12.2026).
    float flash_instant = exp( -pow( fract( cycle - 0.95 + 0.5 ) - 0.5, 2.0 ) * 120.0 ) * ( audioKick * 4.0 + 0.8 );

    // Spherical acoustic shockwaves radiating outwards
    float shockwave1 = sin( r * 32.0 - t * 14.0 ) * exp( -r * 2.5 );
    float shockwave2 = cos( r * 50.0 - t * 20.0 ) * exp( -r * 3.5 );
    float acoustic_rings = max( 0.0, shockwave1 + shockwave2 * 0.6 ) * shk;

    // Liquid water refraction caustics
    vec2  caustic_coord = uv * 8.0 + vec2( sin( t * 2.0 + r * 10.0 ), cos( t * 2.0 - r * 10.0 ) ) * 0.2;
    float caustic = pow( sin( caustic_coord.x + sin( caustic_coord.y * 1.5 ) ) * 0.5 + 0.5, 3.0 );

    // Liquid photo distortion
    vec2 photo_warp = st + ( uv / ( r + 0.1 ) ) * ( shockwave1 * 0.04 + flash_instant * 0.06 );
    vec3 photo = img( clamp( photo_warp, 0.0, 1.0 ) );

    // Bubble interface Fresnel reflection
    float bubble_dist = abs( r - bubble_r );
    float bubble_wall = exp( -bubble_dist * 40.0 / cav );

    // Plasma core flash color (ultraviolet white / cyan / violet)
    vec3 plasma_color = mix( imgPalette( 0.15 ) * 1.5, vec3( 1.0, 0.95, 0.9 ), flash_instant * 0.5 );

    // Combine visualizer
    vec3 col = photo * ( 0.8 + 0.3 * audioLevel );
    col += bubble_wall * vec3( 0.4, 0.9, 1.0 ) * ( 1.0 + audioMid );
    // (03.12.2026: the drums' light at 40 %, as in the scenes that write the factor first -- the recheck of the
    // catalogue bench)
    col += acoustic_rings * vec3( 0.3, 0.7, 1.0 ) * ( 1.2 + audioKick * 0.8 );
    col += caustic * vec3( 0.2, 0.5, 0.8 ) * 0.6;
    col += exp( -r * 25.0 ) * plasma_color * flash_instant * 3.5;

    if ( audioChromaHue != 0.0 )
        if ( hue > 0.001 )
            col = hueRot( col, hue );

    // Vignette
    float vig = smoothstep( 1.3, 0.3, r );
    col *= vig;

    // Highlights x0.8 before the clamp (17.10.2026): 8 % of the frame was bright, colourless and flat -- values
    // above 1 clipped to one plateau, which the soft knee and the auto exposure turned into a flat grey.  The
    // auto exposure lifts the frame back; the highlights keep their gradation.
    const float HiK = 0.8;
    fragColor = vec4( col * HiK, 1.0 );
}
