#version 330 core
/*****************************************************************************\
 *                              FerrohydrodynamicRosensweigSpikes.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  FERROHYDRODYNAMIC ROSENSWEIG SPIKES: Normal-field Rosensweig instability in magnetic ferrofluids.
 *
 *  Critical magnetic threshold breaks liquid surface into a highly ordered hexagonal array of needle-sharp
 *  ferrofluid spikes with specular oily sheen and magnetic field texturing.
 *
 *    audioAdvance -> navigates magnetic spike tip precession & ferrofluid surface wave modulation
 *    audioKick    -> flashes magnetic field pulse sharp spike apex elongation & glints
 *    audioBass    -> undulates overall magnetic induction field strength & spike height
 *    audioSwell   -> enriches ferrofluid oil surfactant sheen & specular reflection depth
 *    audioCentroid-> shifts colloidal magnetite nanoparticle suspension color spectra
 *
 *  Per-activation variety:
 *    spikePitchP  float hexagonal Rosensweig spike packing density (2.5..7.0)
 *    sharpnessP   float ferrofluid spike needle tip sharpness     (1.0..4.0)
 *    sheenP       float oily surfactant specular reflection gain  (0.8..2.5)
 *    magneticAmpP float vertical magnetic field induction strength(0.6..2.2)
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
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioSubBass;   ///< Sub-bass band level, 0..1.
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioMid;       ///< Mid band level, 0..1.
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioFlux;      ///< Spectral flux (how fast the spectrum changes), 0..1.

uniform float spikePitchP;  ///< Spike pitch knob: hexagonal Rosensweig spike packing density (2.5..7.0).
uniform float sharpnessP;   ///< Sharpness knob: ferrofluid spike needle tip sharpness, 1..4.
uniform float sheenP;       ///< Sheen knob: oily surfactant specular reflection gain, 0.8..2.5.
uniform float magneticAmpP; ///< Magnetic amp knob: vertical magnetic field induction strength(0.6..2.2).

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

/**  Tints a colour toward the house palette at t, keeping its brightness.
 *
 * @param c  The colour. (in)
 * @param t  Position on the palette, 0..1. (in)
 * @param k  Strength of the tint, 0..1. (in)
 *
 * @return
 *   The tinted colour.
 **/
vec3 palTint( vec3 c, float t, float k )
{
    vec3 tp = imgPalette( t );
    tp *= dot( c, vec3( 0.3333 ) ) / max( dot( tp, vec3( 0.3333 ) ), 1e-3 );
    return mix( c, tp, k );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  uv = ( gl_FragCoord.xy - 0.5 * resolution ) / min( resolution.x, resolution.y );
    float t = time * 0.35 + audioAdvance * 0.3;

    // Hexagonal lattice coordinates for Rosensweig spikes
    float pitch = ( spikePitchP > 0.01 ? spikePitchP : 4.2 );
    vec2  p = uv * pitch;

    // The TRUE inverse of the cart_pos formula below (X = sqrt3*(cx+0.5*cy),
    // Y = 1.5*cy) -- the old inverse belonged to another lattice and left
    // cut-off spikes at the bottom edge.
    vec2 cell = floor( vec2( p.x * 0.57735027 - p.y * 0.33333333,
                             p.y * 0.66666667 ) );

    float min_dist = 1e5;
    vec2  closest_offset = vec2( 0.0 );

    // +-2 instead of +-1: the +-1 search in the SHEARED cell space missed the
    // true nearest centre in the lower half of the picture, and the spheres
    // were cut in half at the cell border ("spheres at the bottom only half").
    for ( int y = -2; y <= 2; ++y )
    {
        for ( int x = -2; x <= 2; ++x )
        {
            vec2  neighbor = vec2( float( x ), float( y ) );
            vec2  cart_pos = vec2( sqrt( 3.0 ) * ( cell.x + neighbor.x + 0.5 * ( cell.y + neighbor.y ) ),
                                   1.5 * ( cell.y + neighbor.y ) );
            vec2  diff = p - cart_pos;
            float d = length( diff );
            if ( d < min_dist )
            {
                min_dist = d;
                closest_offset = diff;
            }
        }
    }
    // (03.12.2026: the frame follows the slow swell, V7d)

    // Conical Rosensweig spike height profile: z(r) ~ exp(-r * sharpness)
    float k_sharp = ( sharpnessP > 0.01 ? sharpnessP : 2.5 ) * ( 1.0 + 0.4 * audioBassSlow );
    float spike_height = exp( -min_dist * k_sharp );

    // Spike tip specular highlight (oily surfactant sheen)
    float spec_sheen = pow( spike_height, 3.5 ) * ( sheenP > 0.01 ? sheenP : 1.3 );

    // Magnetic pulse flash on kick
    float spike_flash = pow( spike_height, 5.0 ) * ( 1.0 + 4.0 * audioKick );

    // Surface tension meniscus rings around spikes
    float meniscus = exp( -abs( min_dist - 0.45 ) * 16.0 );

    // Oily black ferrofluid color with photo palette iridescence
    vec3 black_ferro = vec3( 0.08, 0.07, 0.1 );
    vec3 ferro_col = palTint( black_ferro, min_dist * 0.4 + audioCentroid, 0.24 );

    // Background photo sampling
    vec2 bg_uv = gl_FragCoord.xy / resolution;
    vec3 bg = img( bg_uv ) * 0.2;

    vec3 col = bg;
    col += ferro_col * ( 0.6 + 0.4 * spike_height ) * ( 0.85 + 0.35 * audioSwell );
    col += vec3( 0.95, 0.95, 1.0 ) * spec_sheen * 2.0;
    col += vec3( 1.0, 0.95, 0.9 ) * spike_flash * 2.5;
    col += ferro_col * meniscus * 1.4;
    col += ferro_col * ( audioKick * 0.35 );

    // Soft knee compression
    col /= 1.0 + 0.35 * max( col.r, max( col.g, col.b ) );
    // The light above white is kept (block L, 16-bit intermediates); an 8-bit target cuts it at 1.
    fragColor = vec4( clamp( col, 0.0, 3.0 ), 1.0 );
}
