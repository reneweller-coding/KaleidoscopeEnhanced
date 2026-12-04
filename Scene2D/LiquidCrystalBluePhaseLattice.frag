#version 330 core
/*****************************************************************************\
 *                              LiquidCrystalBluePhaseLattice.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  LIQUID CRYSTAL BLUE PHASE LATTICE: 3D cubic network of double-twist cylinders in highly chiral liquid crystals
 *  (Blue Phase I / II).
 *
 *  Cubic defect disclination lines form a 3D periodic photonic bandgap lattice with selective Bragg reflection of
 *  deep blue light.
 *
 *    audioAdvance -> rotates chiral director double-twist cylinders & disclination lattice flow
 *    audioKick    -> flashes cubic unit cell orientation switching & selective reflection bursts
 *    audioSwell   -> widens double-twist cylinder diameter & chiral pitch coherence
 *    audioCentroid-> shifts Blue Phase selective Bragg reflection wavelength spectra
 *    audioPhase   -> modulates helical pitch twist chirality
 *
 *  Per-activation variety:
 *    unitCellPitchP float cubic Blue Phase unit cell pitch scale  (2.5..7.0)
 *    chiralTwistP   float double-twist cylinder helical pitch     (0.6..2.2)
 *    disclinationP  float defect disclination line core sharpness (0.8..2.5)
 *    blueReflectP   float selective Bragg reflection brightness   (0.8..2.5)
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

uniform float unitCellPitchP; ///< Unit cell pitch knob: cubic Blue Phase unit cell pitch scale, 2.5..7.
uniform float chiralTwistP;   ///< Chiral twist knob: double-twist cylinder helical pitch, 0.6..2.2.
uniform float disclinationP;  ///< Disclination knob: defect disclination line core sharpness (0.8..2.5).
uniform float blueReflectP;   ///< Blue reflect knob: selective Bragg reflection brightness, 0.8..2.5.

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
    float t = time * 0.4 + audioAdvance * 0.35;

    // Cubic Blue Phase lattice coordinates (O^8 body-centered cubic or O^2 simple cubic)
    float pitch = ( unitCellPitchP > 0.01 ? unitCellPitchP : 4.5 );
    vec2  p = uv * pitch;
    vec2  cell = floor( p );
    vec2  f = fract( p ) - 0.5;

    // Double-twist cylinder director field: n(r) rotates simultaneously in 2 perpendicular directions
    float r = length( f );
    float k_twist = ( chiralTwistP > 0.01 ? chiralTwistP : 1.2 );
    float twist_angle = r * 3.14159265 * k_twist + audioPhase * 0.5 + t * 0.8;

    // Director orientation
    vec2 director = vec2( cos( twist_angle ), sin( twist_angle ) );

    // -1/2 disclination lines at the cell corners (where 4 double-twist cylinders meet)
    float corner_dist = length( abs( f ) - vec2( 0.5 ) );
    float k_disc = ( disclinationP > 0.01 ? disclinationP : 1.4 );
    float disclination_core = exp( -corner_dist * corner_dist * 40.0 * k_disc );

    // Selective Bragg reflection of blue light from cubic photonic lattice
    float bragg_plane = sin( f.x * 6.2831853 ) * cos( f.y * 6.2831853 );
    float blue_reflection = pow( bragg_plane * 0.5 + 0.5, 3.0 ) * ( blueReflectP > 0.01 ? blueReflectP : 1.3 );

    // Switching flash on kick
    // (04.12.2026: the drums' light at 40 % of the rest -- four jumps of seven times the neighbourhood on the catalogue
    // bench with the event piece)
    float switch_flash = exp( -r * 12.0 ) * ( 1.0 + 0.4 * audioKick );

    // Blue Phase deep sapphire / cobalt / violet palette
    float pal_angle = fract( twist_angle * 0.159 + length( cell ) * 0.08 + audioCentroid );
    vec3  col_blue = imgPalette( pal_angle );
    vec3  col_disc = imgPalette( fract( pal_angle + 0.5 ) ) * 1.8;

    // Background photo sampling
    vec2 bg_uv = gl_FragCoord.xy / resolution;
    vec3 bg = img( bg_uv ) * 0.25;

    vec3 col = bg;
    col += col_blue * blue_reflection * ( 0.8 + 0.4 * audioSwell ) * 2.2;
    col += col_disc * disclination_core * 1.6;
    col += vec3( 0.9, 0.95, 1.0 ) * switch_flash * 2.0;
    col += col_blue * ( audioKick * 0.35 );

    // Soft knee compression
    col /= 1.0 + 0.35 * max( col.r, max( col.g, col.b ) );
    // The light above white is kept (block L, 16-bit intermediates); an 8-bit target cuts it at 1.
    fragColor = vec4( clamp( col, 0.0, 3.0 ), 1.0 );
}
