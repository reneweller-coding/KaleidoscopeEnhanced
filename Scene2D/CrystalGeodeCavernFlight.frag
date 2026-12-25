#version 330 core
/*****************************************************************************\
 *                              CrystalGeodeCavernFlight.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CRYSTAL GEODE CAVERN FLIGHT: 3D Raymarching flight through a subterranean amethyst & emerald crystal geode
 *  cavern with sharp faceted prism pillars, volumetric specular light beams, and glowing gemstone refractions.
 *
 *  Audio Reactivity:
 *    audioAdvance -> drives continuous forward flight through crystal tunnels
 *    audioKick    -> flashes interior gemstone crystal nodes & specular bursts
 *    audioCentroid-> sharpens the crystals' glow
 *    audioBassSlow   -> expands geode cavern chamber diameter
 *    audioChromaHue-> rotates the amethyst/emerald/sapphire crystal spectrum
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

// Per-activation variety
uniform float speedP;          ///< Speed knob, 0..1.
uniform float crystalDensityP; ///< Crystal density knob, 0.7..1.5.
uniform float facetSharpP;     ///< Facet sharp knob, 0.7..1.4.
uniform float glowP;           ///< Glow / afterglow knob, 0..1.
uniform float hueP;            ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  Overall level of the photo currently on the texture units, from a fixed 5-tap grid.
 *
 * @return
 *   The photo's average level, 0..1.
 *
 * Every base colour here is photo-derived, so a bright photo left the gemstone facet glow no headroom at all. The probe
 * rides the tex0/tex1 crossfade, so the gain it feeds can never pop, and being one number for the whole frame it
 * rescales exposure without touching local contrast.
 **/
float photoLevel()
{
    vec3 s = img( vec2( 0.25, 0.25 ) ) + img( vec2( 0.75, 0.25 ) )
             + img( vec2( 0.25, 0.75 ) ) + img( vec2( 0.75, 0.75 ) )
             + img( vec2( 0.50, 0.50 ) );
    return dot( s * 0.2, vec3( 0.299, 0.587, 0.114 ) );
}

/**  Distance estimator for geode crystal cavern
 *
 * @param p             The point. (in)
 * @param t             The scene's time. (in)
 * @param cDens         Crystal density knob. (in)
 * @param crystalFacet  Receives the facet value (for shading). (out)
 *
 * @return
 *   The distance to the nearest surface.
 **/
float mapGeode( vec3 p, float t, float cDens, out float crystalFacet )
{
    float r = length( p.xy );
    float a = atan( p.y, p.x );
    // (03.12.2026: the frame follows the slow swell, V7d)

    // Cavern base tunnel radius
    float cav_r = 1.65 + 0.2 * sin( audioSwell * 2.0 ) + 0.15 * audioSwell;
    float d_tunnel = cav_r - r;

    // Crystal clusters growing from cavern walls.  A whole number of cells around (the angle times 2.7 per unit
    // gave 17 cells less a bit, and the cells met out of step where atan wraps: a seam down the left wall).
    float k_around = max( 3.0, floor( 16.96 * cDens + 0.5 ) );
    vec3  c_cell = vec3( fract( vec2( r, p.z ) * ( 1.8 * cDens ) ), fract( a * k_around / 6.2831853 ) ).xzy - 0.5;

    // Faceted hexagonal prism crystal SDF -- and none within 0.8 of the axis: the lattice filled the whole tunnel,
    // its first ring of cells round the eye's path (radius 0 to 0.57), and the eye flew through crystals: the frame
    // one flat colour for a frame and another view after it (7 flat frames and 8 flickering ones on the catalogue
    // bench, 03.12.2026).  They grow from the walls now, as the name says.
    float d_crystal = max( length( c_cell.xy ) + abs( c_cell.z ) * 0.5 - 0.28, 0.8 - r );
    crystalFacet = dot( c_cell, c_cell );

    return min( d_tunnel, d_crystal );
}

/**  A glow of a tint that saturates instead of clipping: as bright as tint * x while that is small, then toward the
 * tint at full strength (its brightest channel at cap) -- the hue stays.
 *
 * @param tint  The glow's colour per unit of x. (in)
 * @param x     The glow's strength, 0.. (in)
 * @param cap   The brightest channel's limit. (in)
 *
 * @return
 *   The glow's colour.
 *
 * min( tint * x, vec3( cap ) ) clipped every channel to cap, and every bright band became one flat white (17.10.2026).
 **/
vec3 glowSat( vec3 tint, float x, float cap )
{
    float m = max( tint.r, max( tint.g, tint.b ) );
    return tint / m * cap * ( 1.0 - exp( -max( x, 0.0 ) * m / cap ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution.xy ) / min( resolution.x, resolution.y );

    float spd = ( speedP > 0.01 ) ? speedP : 1.0;
    float cDens = ( crystalDensityP > 0.01 ) ? crystalDensityP : 1.0;
    float glw = ( glowP > 0.01 ) ? glowP : 1.0;

    float t = time * 0.210 * spd + audioAdvance * 0.210 * spd;
    // Time base + music push: audioAdvance ALONE stands still in quiet
    // music (the reported "looks like a still picture" class).

    // Flight camera position along geode tunnel
    vec3 ro = vec3( sin( t * 0.3 ) * 0.4, cos( t * 0.25 ) * 0.4, t * 2.5 );
    vec3 rd = normalize( vec3( uv, 1.25 + 0.2 * sin( audioSwell * 2.0 ) ) );

    // Raymarching
    float tot_dist = 0.0;
    float min_d = 1e4;
    float hit_facet = 0.0;
    vec3  hit_col = vec3( 0.0 );
    // Composite on an explicit hit flag rather than on length(hit_col): once the
    // rock is held down to a dark exposure a legitimately dark crystal face has
    // a short colour vector, and a length() mask would fade those faces back
    // into the cavern haze.
    float hit_mask = 0.0;

    // Hold the cavern back to a fixed dark base -- a geode reads as gemstones
    // catching a lamp in the dark, and with a bright photo the wall base alone
    // already sat near 1.0 with no room left for the facet glow.
    float exp_gain = clamp( 0.25 / max( 0.05, photoLevel() ), 0.25, 2.4 );

    for ( int i = 0; i < 52; ++i )
    {
        vec3  p = ro + rd * tot_dist;
        float cur_facet;
        float d = mapGeode( p, t, cDens, cur_facet );
        min_d = min( min_d, abs( d ) );

        if ( abs( d ) < 0.003 || tot_dist > 10.0 )
        {
            hit_mask = 1.0;
            hit_facet = cur_facet;
            vec2 sample_uv = 1.0 - abs( fract( 0.5 * ( p.xy * 0.3 + p.z * 0.2 + 0.5 ) ) * 2.0 - 1.0 );
            vec3 tex_col = img( sample_uv );
            vec3 pal_col = imgPalette( p.z * 0.1 + hit_facet * 0.3 );

            hit_col = mix( tex_col, pal_col, 0.55 ) * ( 0.7 + 0.4 * ( 1.0 - d ) ) * exp_gain;
            break;
        }

        tot_dist += max( 0.015, d * 0.7 );
    }

    // Glowing gemstone facets & specular sparks
    // The tint constant exceeds 1.0 on two channels, so the TINTED vector
    // carries the cap -- bounding only crystal_glow still let
    // vec3(1.3,1.1,1.8) * it run past white on every kick.
    float crystal_glow = exp( -min_d * ( 25.0 + 12.0 * audioCentroid ) ) * glw;
    // (03.12.2026: the drums' light at 40 %, the catalogue bench counted it as flicker or a jump)
    vec3 glow_tint = glowSat( vec3( 1.3, 1.1, 1.8 ), crystal_glow * ( 1.0 + 1.0 * audioKick ), 0.90 );

    vec3 bg_col = imgPalette( 0.3 ) * exp_gain * 0.55;
    vec3 final_col = mix( bg_col, hit_col, hit_mask );
    final_col += glow_tint;

    // Cavern depth fog -- also a photo sample, so on the same exposure gain.
    float fog = 1.0 - exp( -tot_dist * 0.18 );
    final_col = mix( final_col, imgPalette( 0.8 ) * exp_gain * 0.75, fog );

    final_col = pow( max( final_col, 0.0 ), vec3( 0.88 ) );
    vec3 cat_tone = clamp( final_col, 0.0, 1.0 );
    cat_tone /= 1.0 + 0.28 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( cat_tone, 1.0 );
}
