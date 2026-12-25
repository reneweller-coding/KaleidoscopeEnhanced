#version 330 core
/*****************************************************************************\
 *                              HexagonalLaserMatrixTunnel.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  HEXAGONAL LASER MATRIX TUNNEL: High-speed flight through a 6-sided mirror tunnel laced with intersecting 3D
 *  laser projector beams, opening geometric light portals, and high-voltage laser matrix scanning grids.
 *
 *  Audio Reactivity:
 *    audioAdvance -> drives continuous forward flight speed through the laser tunnel
 *    audioKick    -> flashes laser portal gates & triggers radial matrix beam bursts
 *    audioCentroid-> modulates laser grid frequency & beam sharpness
 *    audioSubBass -> expands hexagonal tunnel lumen diameter
 *    audioChromaHue-> rotates the glowing RGB laser matrix spectrum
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
uniform float speedP;        ///< Speed knob, 0..1.
uniform float laserDensityP; ///< Laser density knob, 0.7..1.5.
uniform float tunnelRadiusP; ///< Tunnel radius knob, 0.8..1.5.
uniform float glowP;         ///< Glow / afterglow knob, 0..1.
uniform float hueP;          ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  2D Hexagonal boundary distance
 *
 * @param p  The point. (in)
 * @param r  Inner radius of the hexagon. (in)
 *
 * @return
 *   The signed distance (a bound where the shape has no exact one).
 **/
float sdHexagon( vec2 p, float r )
{
    const vec3 k = vec3( -0.866025404, 0.5, 0.577350269 );
    p = abs( p );
    p -= 2.0 * min( dot( k.xy, p ), 0.0 ) * k.xy;
    p -= vec2( clamp( p.x, -k.z * r, k.z * r ), r );
    return length( p ) * sign( p.y );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution.xy ) / min( resolution.x, resolution.y );

    float spd = ( speedP > 0.01 ) ? speedP : 1.0;
    float l_dens = ( laserDensityP > 0.01 ) ? laserDensityP : 1.0;
    float t_rad = ( tunnelRadiusP > 0.01 ) ? tunnelRadiusP : 1.2;
    float glw = ( glowP > 0.01 ) ? glowP : 1.0;

    // The flight only advanced on audioAdvance (~0.25 units/s on quiet material).
    // Constant base rate + audio surge; the coefficient on `time` is a
    // per-activation constant, so this is anti-flicker safe.
    float t = time * 0.40 * spd + audioAdvance * 0.45 * spd;

    // Flight camera position
    vec3 ro = vec3( sin( t * 0.3 ) * 0.2, cos( t * 0.25 ) * 0.2, t * 3.5 );
    vec3 rd = normalize( vec3( uv, 1.25 + 0.2 * sin( audioSwell * 2.0 ) ) );

    // Raymarching to hit hexagonal tunnel wall
    float tot_dist = 0.0;
    vec3  hit_pos = vec3( 0.0 );
    float laser_beams_acc = 0.0;
    // (03.12.2026: the frame follows the slow swell, V7d)
    // A wider lumen gives the flight real depth: with the old 1.2-unit radius a
    // ray reached the wall in about two units and the tunnel had no length to it.
    float r_hex = t_rad * 2.6 * ( 1.0 + 0.1 * sin( audioSwell ) );

    for ( int i = 0; i < 56; ++i )
    {
        vec3 p = ro + rd * tot_dist;
        hit_pos = p; // always valid, even for a ray that runs the loop out

        // Distance from inside the lumen to the hexagonal wall.
        // This was `r_hex - sdHexagon(...)`, which is not that distance at all:
        // inside the hexagon sdHexagon is negative, so the expression sat at
        // r_hex..2*r_hex and only reached zero a full r_hex OUTSIDE the tunnel.
        // The march therefore blew straight through the wall and stopped on a
        // phantom surface at double radius -- or ran out to the 14-unit cap,
        // where the fog below washed the result into one flat tone.
        float d_wall = -sdHexagon( p.xy, r_hex );

        // Volumetric laser cross-beams inside tunnel
        // Brightness selects the grid harmonic by crossfading a coarse and a 3x
        // finer gate lattice instead of scaling p.z -- p.z carries the flight
        // distance, so an audio-varying frequency there would relocate every gate
        // in a single frame (flicker). The 3x lattice shares gate planes with the
        // coarse one, so the crossfade stays continuous.
        float z_gate = fract( p.z * ( 0.8 * l_dens ) ) - 0.5;
        float z_gate_fine = fract( p.z * ( 2.4 * l_dens ) ) - 0.5;
        // Six-fold beam LATTICE rather than the two centre lines the old
        // min(|p.x|,|p.y|) drew: three beam planes at 60 degrees, each repeated
        // across the lumen, so the matrix covers the whole tunnel cross-section
        // right out to the walls instead of only its axis. Repetition period is
        // a per-activation constant, so no gate ever moves with the audio.
        float g = 1.6 * l_dens;
        float b0 = abs( fract( p.x * g ) - 0.5 ) / g;
        float b1 = abs( fract( ( p.x * 0.5 - p.y * 0.8660254 ) * g ) - 0.5 ) / g;
        float b2 = abs( fract( ( p.x * 0.5 + p.y * 0.8660254 ) * g ) - 0.5 ) / g;
        float d_beam = min( b0, min( b1, b2 ) );

        float d_laser = d_beam + mix( abs( z_gate ), abs( z_gate_fine ), 0.6 * audioCentroid ) * 0.4;
        laser_beams_acc += exp( -d_laser * ( 18.0 + 12.0 * audioCentroid ) ) * 0.026;

        if ( d_wall < 0.005 || tot_dist > 22.0 )
            break;

        tot_dist += max( 0.02, d_wall * 0.7 );
    }
    laser_beams_acc = min( laser_beams_acc, 1.0 );

    // Hexagonal wall mirror texture
    vec2 sample_uv = 1.0 - abs( fract( 0.5 * ( hit_pos.xy * 0.3 + hit_pos.z * 0.2 + 0.5 ) ) * 2.0 - 1.0 );
    vec3 tex_col = img( sample_uv );
    vec3 pal_col = imgPalette( hit_pos.z * 0.15 + 0.2 );

    vec3 wall_base = mix( tex_col * 0.3, pal_col, 0.45 );

    // Mirror panel seams on the hexagonal wall: 18 facet edges around the lumen
    // and a rib every ~1.1 units of flight. Without them the wall was a smooth
    // photo blur and carried no structure for the outer half of the frame.
    float ang6 = atan( hit_pos.y, hit_pos.x );
    float seam_a = abs( fract( ang6 * 2.8648 ) - 0.5 );
    float seam_z = abs( fract( hit_pos.z * 0.9 ) - 0.5 );
    float seam = exp( -min( seam_a, seam_z ) * 22.0 );
    wall_base += imgPalette( 0.35 ) * seam * 0.30 * ( 0.6 + 0.6 * audioMid );

    // Glowing laser beams & portal gate bursts. The tint constants exceed 1.0
    // per channel, so the cap has to sit on the TINTED vector.
    vec3 laser_tint = min( vec3( 1.3, 1.6, 2.0 ) * laser_beams_acc * ( 1.0 + 3.0 * audioKick ) * glw,
                           vec3( 0.95, 0.95, 1.0 ) );
    vec3 final_col = wall_base + laser_tint;

    // Atmospheric depth fog. Halved: at 0.18 the long axial rays (the whole
    // middle of the frame) reached fog ~1 and dissolved into a single flat tone.
    float depth_fog = 1.0 - exp( -tot_dist * 0.09 );
    final_col = mix( final_col, imgPalette( 0.8 ) * 0.34 + laser_tint * 0.45, depth_fog * 0.85 );

    final_col = pow( min( final_col, vec3( 1.0 ) ), vec3( 0.88 ) );
    fragColor = vec4( clamp( final_col, 0.0, 1.0 ), 1.0 );
}
