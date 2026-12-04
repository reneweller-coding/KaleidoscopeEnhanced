#version 330 core
/*****************************************************************************\
 *                              MoireTwistedBilayerGraphene.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MOIRE TWISTED BILAYER GRAPHENE: Magic-angle (~1.1 deg) twisted bilayer graphene.
 *
 *  Creates massive macroscopic Moiré superlattices, localized flat-band electron density islands, Dirac cone
 *  topological splitting, and correlated quantum interference fringes.
 *
 *    audioAdvance -> rotates bilayer twist angle smoothly around magic-angle resonance
 *    audioKick    -> discharges correlated Mott insulator electron conduction bursts
 *    audioCentroid-> shifts Fermi surface level & flat-band localized state colors
 *    audioSwell   -> widens quantum tunneling conductance between graphene sheets
 *    audioHigh    -> excites atomic carbon honeycomb sub-lattice lattice ripples
 *
 *  Per-activation variety:
 *    twistP   float Moiré superlattice twist angle scale   (0.5..2.0)
 *    flatBandP float localized AA-stacking island sharpness (0.6..2.2)
 *    interfP  float quantum interference fringe contrast    (0.8..2.5)
 *    honeyP   float microscopic honeycomb lattice visibility (0.2..1.2)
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
uniform float audioMidSlow;   ///< The middle band over about a second, 0..1: geometry may follow it (rule V7d).

uniform float twistP;    ///< Twist knob, 0..1.
uniform float flatBandP; ///< Flat band knob: localized AA-stacking island sharpness (0.6..2.2).
uniform float interfP;   ///< Interf knob: quantum interference fringe contrast, 0.8..2.5.
uniform float honeyP;    ///< Honey knob: microscopic honeycomb lattice visibility (0.2..1.2).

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

/**  Hexagonal honeycomb wave generator
 *
 * @param p      The point. (in)
 * @param scale  Scale of the lattice. (in)
 *
 * @return
 *   The wave value.
 **/
float hexGraphene( vec2 p, float scale )
{
    vec2  q = p * scale;
    float k1 = sin( q.x ) * cos( q.y * 1.7320508 );
    float k2 = sin( q.x * 0.5 + q.y * 0.8660254 ) * cos( q.x * 0.8660254 - q.y * 0.5 );
    float k3 = sin( q.x * 0.5 - q.y * 0.8660254 ) * cos( q.x * 0.8660254 + q.y * 0.5 );
    return ( k1 + k2 + k3 ) / 3.0;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  uv = ( gl_FragCoord.xy - 0.5 * resolution ) / min( resolution.x, resolution.y );
    float t = time * 0.35 + audioAdvance * 0.3;

    // Magic angle modulation
    float base_theta = 0.019; // ~1.1 degrees in radians
    float twist_mod = ( twistP > 0.01 ? twistP : 1.0 );
    float theta = ( base_theta + 0.008 * sin( t * 0.2 + audioPhase * 0.5 ) ) * twist_mod;

    // Rotate Layer 1 and Layer 2
    float c1 = cos( theta * 0.5 ), s1 = sin( theta * 0.5 );
    float c2 = cos( -theta * 0.5 ), s2 = sin( -theta * 0.5 );

    vec2 p1 = vec2( uv.x * c1 - uv.y * s1, uv.x * s1 + uv.y * c1 );
    vec2 p2 = vec2( uv.x * c2 - uv.y * s2, uv.x * s2 + uv.y * c2 );

    // Graphene atomic lattice waves
    float atomic_scale = 45.0;
    float g1 = hexGraphene( p1, atomic_scale );
    float g2 = hexGraphene( p2, atomic_scale );

    // Macroscopic Moiré interference pattern (Difference of wavevectors Delta K)
    float moire_scale = atomic_scale * theta * 12.0;
    vec2  p_moire = uv * moire_scale;
    float moire_hex = hexGraphene( p_moire, 1.0 );

    // AA-stacking flat-band localized electron state islands (peaks of Moiré pattern)
    float flat_band_intensity = pow( clamp( moire_hex * 0.5 + 0.5, 0.0, 1.0 ),
                                     3.0 * ( flatBandP > 0.01 ? flatBandP : 1.0 ) );

    // Quantum tunneling current & interference contrast
    float contrast = ( interfP > 0.01 ? interfP : 1.5 );
    float quantum_interf = ( g1 * g2 ) * contrast * ( 0.8 + 0.5 * audioMid );
    // (a slow twin for what places things: rule V7d, 03.12.2026)
    float quantum_interf_s = ( g1 * g2 ) * contrast * ( 0.8 + 0.5 * audioMidSlow );

    // Microscopic honeycomb visibility
    float honey_vis = ( honeyP > 0.01 ? honeyP : 0.6 ) * ( 0.6 + 0.8 * audioHigh );

    // Correlated electron bursts on kick
    // (04.12.2026: the drums' light at 40 % of the rest -- four jumps of seven times the neighbourhood on the catalogue
    // bench with the event piece)
    float mott_flash = flat_band_intensity * ( 1.0 + 0.4 * audioKick );

    // Assign photo palette
    float pal_moire = fract( moire_hex * 0.25 + t * 0.05 + audioCentroid );
    vec3  col_moire = imgPalette( pal_moire );
    vec3  col_flat = imgPalette( fract( pal_moire + 0.5 ) ) * 2.2;
    vec3  col_interf = imgPalette( fract( quantum_interf_s * 0.5 + 0.25 ) );

    // Sample background photo
    vec2 bg_uv = gl_FragCoord.xy / resolution;
    vec3 bg = img( bg_uv ) * 0.25;

    vec3 col = bg;
    col += col_moire * ( 0.6 + 0.4 * audioSwell );
    col += col_flat * mott_flash * 1.5;
    col += col_interf * abs( quantum_interf ) * honey_vis * 1.8;
    col += imgPalette( t * 0.1 ) * audioKick * 0.35;

    // Soft knee compression
    col /= 1.0 + 0.35 * max( col.r, max( col.g, col.b ) );
    fragColor = vec4( clamp( col, 0.0, 1.0 ), 1.0 );
}
