#version 330 core
/*****************************************************************************\
 *                              BioluminescentDeepSeaTrenchDive.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  BIOLUMINESCENT DEEP SEA TRENCH DIVE: Vertical 3D Raymarching dive into an abyss trench canyon.
 *
 *  Rocky canyon walls encrusted with glowing deep-sea corals, hydrothermal black smoker chimneys, floating
 *  bioluminescent jellyfish, and volumetric marine snow.
 *
 *  Audio Reactivity:
 *    audioAdvance -> drives continuous vertical plunge velocity into the trench
 *    audioKick    -> flashes hydrothermal chimney vent eruption cores & coral bio-bursts
 *    audioCentroid-> sharpens rock wall normal textures & glowing coral tentacles
 *    audioBassSlow   -> expands abyss trench canyon width breathing
 *    audioChromaHue-> rotates the deep ocean cyan / indigo / emerald spectrum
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
uniform float audioMid;       ///< Mid band level, 0..1.
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioFlux;      ///< Spectral flux (how fast the spectrum changes), 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

// Per-activation variety
uniform float speedP;       ///< Speed knob, 0..1.
uniform float canyonWidthP; ///< Canyon width knob, 0.7..1.4.
uniform float bioDensityP;  ///< Bio density knob, 0.7..1.5.
uniform float glowP;        ///< Glow / afterglow knob, 0..1.
uniform float hueP;         ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  Overall level of the photo currently bound, from a fixed 5-tap grid.
 *
 * @return
 *   The photo's average level, 0..1.
 *
 * The rock, the palette and the extinction fog are all photo-derived and the library spans near-black to near-white,
 * which is what sank this dive to a near-black frame. The probe rides the tex0/tex1 crossfade so the gain can never
 * pop, and one number for the whole frame rescales exposure without touching local contrast.
 **/
float photoLevel()
{
    vec3 s = img( vec2( 0.25, 0.25 ) ) + img( vec2( 0.75, 0.25 ) )
             + img( vec2( 0.25, 0.75 ) ) + img( vec2( 0.75, 0.75 ) )
             + img( vec2( 0.50, 0.50 ) );
    return dot( s * 0.2, vec3( 0.299, 0.587, 0.114 ) );
}

/**  Distance estimator for trench rock canyon walls
 *
 * @param p        The point. (in)
 * @param t        The scene's time. (in)
 * @param cWidth   Width of the canyon. (in)
 * @param bioNode  Receives the glow of the nearest node. (out)
 *
 * @return
 *   The distance to the nearest surface.
 **/
float mapTrench( vec3 p, float t, float cWidth, out float bioNode )
{
    float w = 1.4 * cWidth * ( 1.0 + 0.15 * sin( audioSwell * 2.0 ) ) * ( 1.0 + 0.35 * audioSwell ); // (02.12.2026: on
                                                                                                     // the bass, the
                                                                                                     // frame pumped
                                                                                                     // with every note)
    // Brightness raises the wall-detail frequency but drops its amplitude by the
    // same factor, so the estimator's slope -- and therefore the safe step size
    // the march relies on -- stays where it was.
    float rock_noise = sin( p.z * 1.5 ) * 0.4
                       + sin( p.y * ( 2.0 + 1.5 * audioCentroid ) + p.z ) * ( 0.2 / ( 1.0 + 0.6 * audioCentroid ) );
    float d_wall = w - abs( p.x ) + rock_noise;

    // Glowing coral clusters on wall
    bioNode = pow( max( 0.0, sin( p.x * 5.0 + p.z * 3.0 ) * cos( p.y * 4.0 - t * 2.0 ) ), 4.0 + 4.0 * audioCentroid );

    return d_wall;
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
    float c_w = ( canyonWidthP > 0.01 ) ? canyonWidthP : 1.0;
    float b_dens = ( bioDensityP > 0.01 ) ? bioDensityP : 1.0;
    float glw = ( glowP > 0.01 ) ? glowP : 1.0;

    float t = time * 0.228 * spd + audioAdvance * 0.228 * spd;
    // Time base + music push: audioAdvance ALONE stands still in quiet
    // music (the reported "looks like a still picture" class).

    // Fixed exposure for the photo-derived terms only (rock, abyss, fog). The
    // bioluminescence and the marine snow are their own light sources and are
    // deliberately left off this gain so a dark photo cannot blow them up.
    float exp_gain = clamp( 0.42 / max( 0.05, photoLevel() ), 0.40, 3.0 );

    // Plunge camera setup going straight down the Z-axis of the trench
    vec3 ro = vec3( sin( t * 0.3 ) * 0.3, cos( t * 0.25 ) * 0.3, t * 3.0 );
    vec3 rd = normalize( vec3( uv, 1.25 + 0.2 * sin( audioSwell * 2.0 ) ) );

    // Raymarching
    float tot_dist = 0.0;
    float min_d = 1e4;
    float hit_bio = 0.0;
    vec3  hit_col = vec3( 0.0 );

    for ( int i = 0; i < 48; ++i )
    {
        vec3  p = ro + rd * tot_dist;
        float cur_bio;
        float d = mapTrench( p, t, c_w, cur_bio );
        min_d = min( min_d, abs( d ) );

        if ( d < 0.01 )
        {
            hit_bio = cur_bio;

            // Wall normal from the estimator itself. Without any lighting the
            // canyon walls were an unshaded smear, which is most of why this
            // frame carried almost no contrast to begin with.
            float b_tmp;
            vec2  e_n = vec2( 0.03, 0.0 );
            vec3  nrm = normalize( vec3(
                mapTrench( p + e_n.xyy, t, c_w, b_tmp ) - mapTrench( p - e_n.xyy, t, c_w, b_tmp ),
                mapTrench( p + e_n.yxy, t, c_w, b_tmp ) - mapTrench( p - e_n.yxy, t, c_w, b_tmp ),
                mapTrench( p + e_n.yyx, t, c_w, b_tmp ) - mapTrench( p - e_n.yyx, t, c_w, b_tmp ) ) );
            float lam = 0.30 + 0.70 * max( 0.0, dot( nrm, normalize( vec3( 0.35, 0.55, -0.75 ) ) ) );

            vec2 sample_uv = 1.0 - abs( fract( 0.5 * ( p.yz * 0.2 + 0.5 ) ) * 2.0 - 1.0 );
            vec3 tex_col = img( sample_uv );
            vec3 pal_col = imgPalette( p.z * 0.1 + hit_bio * 0.4 );

            // The rock used to be scaled to a quarter of the photo before the
            // fog took another 60-80% off on top -- with a dark image bound
            // the walls landed on the black floor. Keep the same mix, drop the
            // crushing constants, and put it on the fixed exposure instead.
            vec3 rock_base = mix( tex_col * 0.85, pal_col * 0.95, 0.5 ) * lam * exp_gain;
            vec3 bio_glow = glowSat( vec3( 0.3, 1.5, 1.8 ), hit_bio * b_dens * ( 1.0 + 2.5 * audioKick ) * glw, 1.35 );

            hit_col = rock_base + bio_glow;
            break;
        }

        // The `i >= 47` arm is a guarantee, not an optimisation: a ray that
        // grazes a wall can sit on the 0.02 step floor for the whole budget,
        // and without it such a pixel would fall out of the loop with hit_col
        // still vec3(0.0) -- a hard black hole in the picture.
        if ( tot_dist > 14.0 || i >= 47 )
        {
            // The open gap straight down the trench: rays near the frame
            // centre run parallel to both walls and never meet anything, so
            // this branch covered a wide band of the picture with one flat
            // fog colour (measured screen coverage was 0.03). Give the abyss
            // real photo structure and a faint far-off glow of its own.
            vec2 abyss_uv = 1.0 - abs( fract( 0.5 * ( uv * 0.45 + vec2( 0.0, t * 0.06 ) + 0.5 ) ) * 2.0 - 1.0 );
            hit_col = mix( img( abyss_uv ) * 0.55, imgPalette( 0.55 ) * 0.6, 0.5 ) * exp_gain;
            hit_col += vec3( 0.15, 0.7, 0.9 ) * pow( max( 0.0, 1.0 - length( uv ) * 1.4 ), 3.0 ) * 0.30;
            break;
        }

        tot_dist += max( 0.02, d * 0.7 );
    }

    // Volumetric marine snow and plankton
    // Round specks drifting up through a jittered cell grid.  Until 17.10.2026 this was
    // pow(sin(dot(uv, k) * 40 + t * 4), 24): diagonal stripes sweeping the frame.
    vec2 pu = uv * 38.0 + vec2( 0.0, t ); // a steady scroll (a fract() here would jump back)
    vec2 pc = floor( pu );
    vec2 pq = fract( pc * vec2( 0.1031, 0.1030 ) );
    pq += dot( pq, pq.yx + 33.33 );
    float ph = fract( ( pq.x + pq.y ) * pq.x );
    vec2  po = 0.2 + 0.6 * fract( vec2( ph * 17.3, ph * 31.7 ) );
    float plankton = step( 0.86, ph ) * smoothstep( 0.16, 0.02, length( fract( pu ) - po ) );
    hit_col += vec3( 0.8, 1.4, 1.8 ) * plankton * ( 0.8 + 1.2 * audioHigh );

    // Deep sea water absorption & extinction fog. The old rate reached 0.91
    // opacity by the far plane and its target colour was another quarter-scale
    // photo sample, so distance alone pushed most of the frame to black.
    float water_fog = 1.0 - exp( -tot_dist * 0.13 );
    hit_col = mix( hit_col, imgPalette( 0.3 ) * 0.55 * exp_gain, water_fog );

    hit_col = pow( max( hit_col, 0.0 ), vec3( 0.88 ) );
    vec3 cat_tone = clamp( hit_col, 0.0, 1.0 );
    cat_tone /= 1.0 + 0.22 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( cat_tone, 1.0 );
}
