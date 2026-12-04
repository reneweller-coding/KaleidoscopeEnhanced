#version 330 core
/*****************************************************************************\
 *                              CyberGridCity.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CYBER GRID CITY: Full-screen raymarched synthwave/cyberpunk metropolis.
 *
 *  Towering skyscrapers with illuminated neon grid windows, reflective rain-slicked highway streets, rushing
 *  traffic light pulses along grids, holographic photo billboards mapping tex0/tex1, and skyward neon beams.
 *
 *    audioSubBass -> pulses ground grid shockwave & street reflections
 *    audioKick    -> flashes neon skyline & lightning storm over city
 *    audioHigh    -> sparkles skyscraper window lights & holo-glitch
 *    audioSwell   -> lifts camera elevation & deepens atmospheric volumetric fog
 *
 *  Per-activation variety:
 *    speedP    float flight speed multiplier      (0.5..1.8)
 *    densityP  float building density / scale     (0.6..1.5)
 *    neonP     float neon emission intensity      (0.5..2.0)
 *    hueP      float color palette rotation       (0..6.28)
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
uniform float audioBeatPhase; ///< Position within the current beat, 0..1.

uniform float speedP;         ///< Speed knob, 0..1.
uniform float densityP;       ///< Density knob, 0..1.
uniform float neonP;          ///< Neon knob: neon emission intensity, 0.5..2.
uniform float hueP;           ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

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

/**  Pseudo-random number 0..1 from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash21( vec2 p )
{
    p = fract( p * vec2( 123.34, 456.21 ) );
    p += dot( p, p + 45.32 );
    return fract( p.x * p.y );
}

/**  Pseudo-random 2D vector (each 0..1) from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   Two pseudo-random numbers 0..1.
 **/
vec2 hash22( vec2 p )
{
    float n = sin( dot( p, vec2( 41.0, 289.0 ) ) );
    return fract( vec2( 262144.0, 32768.0 ) * n );
}

/**  Signed distance to a box of half size b.
 *
 * @param p  The point. (in)
 * @param b  Half size of the box. (in)
 *
 * @return
 *   The signed distance.
 **/
float sdBox( vec3 p, vec3 b )
{
    vec3 d = abs( p ) - b;
    return min( max( d.x, max( d.y, d.z ) ), 0.0 ) + length( max( d, 0.0 ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float spd = ( speedP > 0.0 ) ? speedP : 1.0;
    float dens = ( densityP > 0.0 ) ? densityP : 1.0;
    float neo = ( neonP > 0.0 ) ? neonP : 1.0;
    float hue = ( hueP > 0.0 ) ? hueP : 0.0;

    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;
    vec2 screen_uv = gl_FragCoord.xy / resolution;

    // Flight camera
    float cam_z = time * 3.5 * spd + audioAdvance * 6.0;
    float cam_h = 1.2 + 0.8 * sin( time * 0.15 ) + audioSwell * 0.6;
    float cam_x = sin( time * 0.12 ) * 0.55;
    vec3  ro = vec3( cam_x, cam_h, cam_z );
    vec3  ta = vec3( cam_x * 0.35, cam_h * 0.7 - 0.2, cam_z + 8.0 );

    vec3 ww = normalize( ta - ro );
    vec3 uu = normalize( cross( ww, vec3( 0.0, 1.0, 0.0 ) ) );
    vec3 vv = cross( uu, ww );
    vec3 rd = normalize( uv.x * uu + uv.y * vv + 1.2 * ww );

    // Raymarching city
    vec3 col = vec3( 0.01, 0.005, 0.03 ); // Deep night sky

    // Background synthwave sun & cyber grid horizon
    if ( rd.y > -0.05 )
    {
        float sun_y = 0.12 + 0.08 * sin( time * 0.05 );
        vec3  sun_dir = normalize( vec3( 0.0, sun_y, 1.0 ) );
        float sun_dot = max( dot( rd, sun_dir ), 0.0 );
        float sun_disc = smoothstep( 0.985, 0.992, sun_dot );
        float sun_glow = pow( sun_dot, 6.0 ) * 0.8;

        // Sun horizontal laser slices
        if ( sun_disc > 0.0 && rd.y < sun_y + 0.08 )
        {
            float slice = sin( rd.y * 140.0 - time * 2.0 );
            if ( slice < -0.2 )
                sun_disc *= 0.15;
        }
        vec3 sun_col = imgPalette( 0.10 + 0.25 * clamp( ( rd.y - sun_y + 0.1 ) * 4.0, 0.0, 1.0 ) ) * 1.6;
        col += sun_disc * sun_col * 2.0 + sun_glow * vec3( 1.0, 0.2, 0.6 );

        // Cyber stars
        vec2  star_uv = rd.xz / ( rd.y + 0.15 );
        float star_n = hash21( floor( star_uv * 60.0 ) );
        if ( star_n > 0.985 )
        {
            col += vec3( 0.8, 0.9, 1.0 ) * pow( sin( star_n * 100.0 + time * 3.0 ) * 0.5 + 0.5, 4.0 ) * audioHigh;
        }
    }

    float t = 0.0;
    float max_dist = 45.0;
    vec3  p = ro;
    float hit_dist = -1.0;
    vec3  hit_cell = vec3( 0.0 );
    vec3  hit_normal = vec3( 0.0 );
    float hit_mat = 0.0; // 0: ground, 1: building, 2: billboard

    // Grid step size
    float cell_w = 3.0 / dens;

    for ( int i = 0; i < 70; ++i )
    {
        p = ro + rd * t;
        if ( t > max_dist )
            break;

        // Ground plane at y = 0
        float d_ground = p.y;

        // Building grid
        vec2 cell_id = floor( ( p.xz + cell_w * 0.5 ) / cell_w );
        vec2 local_xz = mod( p.xz + cell_w * 0.5, cell_w ) - cell_w * 0.5;

        // Street avenue in center
        float street_mask = step( 0.8, abs( cell_id.x ) ); // Open central boulevard

        float h_seed = hash21( cell_id );
        // (03.12.2026: the frame follows the slow swell, V7d)
        float b_height = ( 1.5 + 5.0 * pow( h_seed, 2.5 ) + audioBassSlow * 1.5 * step( 0.85, h_seed ) ) * street_mask;
        float b_width = cell_w * 0.38 * ( 0.6 + 0.4 * hash21( cell_id + 17.1 ) );

        vec3  b_center = vec3( 0.0, b_height * 0.5, 0.0 );
        float d_box = sdBox( vec3( local_xz.x, p.y - b_height * 0.5, local_xz.y ),
                             vec3( b_width, b_height * 0.5, b_width ) );

        float d = min( d_ground, d_box );

        if ( d < 0.005 * t )
        {
            hit_dist = t;
            hit_cell = vec3( cell_id.x, cell_id.y, h_seed );
            if ( d == d_ground )
            {
                hit_mat = 0.0;
                hit_normal = vec3( 0.0, 1.0, 0.0 );
            }
            else
            {
                hit_mat = ( h_seed > 0.82 ) ? 2.0 : 1.0; // Billboards on special towers
                hit_normal = vec3( 0.0, 1.0, 0.0 );      // Approximate
            }
            break;
        }
        t += max( d * 0.6, 0.04 );
    }

    if ( hit_dist > 0.0 )
    {
        vec3 hp = ro + rd * hit_dist;
        vec3 mat_col = vec3( 0.0 );

        if ( hit_mat == 0.0 )
        {
            // Wet asphalt street with glowing neon grid
            vec2 g_uv = fract( hp.xz * 0.8 );
            vec2 g_line = smoothstep( 0.06, 0.01, abs( g_uv - 0.5 ) );
            // (the grid comes in over 1.5 .. 5 units from the eye since 04.12.2026: nearer, its lines ran a sixth to a
            // quarter of a cell a frame and strobed along the frame's bottom edge -- 48 to 72 frames of a blinking tile
            // in 22 s there on the bench with the event piece)
            float grid_glow = max( g_line.x, g_line.y ) * smoothstep( 1.5, 5.0, hit_dist );

            // Traffic speed lines
            float traffic_z = fract( hp.z * 0.2 - time * 2.0 * spd - audioAdvance * 1.2 );
            float traffic_beam = smoothstep( 0.08, 0.0, abs( hp.x - 0.5 ) ) * exp( -traffic_z * 3.0 )
                                 * smoothstep( 0.0, 0.25, traffic_z ); // (04.12.2026: the phase starts over at full
                                                                       // strength -- in one frame at every turn; it
                                                                       // rises over some frames now)
            float traffic_zl = fract( -hp.z * 0.2 - time * 2.0 * spd );
            float traffic_beam_l = smoothstep( 0.08, 0.0, abs( hp.x + 0.5 ) )
                                   * exp( -traffic_zl * 3.0 ) * smoothstep( 0.0, 0.25, traffic_zl );

            vec3 grid_col = imgPalette( ( hp.z * 0.1 ) * 0.159 ) * 1.5;
            mat_col = vec3( 0.02, 0.02, 0.04 );
            // (03.12.2026: the drums' light at 40 %, the catalogue bench counted it as flicker or a jump)
            mat_col += grid_glow * grid_col * ( 1.2 + audioKick * 0.6 ) * neo;
            mat_col += traffic_beam * vec3( 0.0, 1.0, 0.9 ) * 3.0 + traffic_beam_l * vec3( 1.0, 0.2, 0.2 ) * 3.0;

            // Puddle reflection
            vec3 refl_dir = reflect( rd, vec3( 0.0, 1.0, 0.0 ) );
            vec3 refl_sky = imgPalette( ( refl_dir.z * 2.0 + time ) * 0.159 ) * 1.4;
            mat_col += refl_sky * 0.3 * ( 0.8 + audioSwell * 0.5 );
        }
        else
        {
            // Skyscraper facade
            float floor_level = floor( hp.y * 3.0 );
            float window_x = floor( hp.x * 3.0 + hp.z * 3.0 );
            float win_rand = hash21( vec2( window_x, floor_level ) + hit_cell.xy );

            vec3 b_base = vec3( 0.03, 0.03, 0.06 );

            if ( hit_mat == 2.0 && hp.y > 1.0 && hp.y < 3.5 )
            {
                // Giant Holographic Billboard projecting active photo
                vec2 b_uv = vec2( fract( hp.z * 0.4 + 0.5 ), ( hp.y - 1.0 ) / 2.5 );
                vec3 photo_col = img( clamp( b_uv, 0.0, 1.0 ) );
                // Scanlines on billboard
                photo_col *= 0.8 + 0.2 * sin( hp.y * 80.0 + time * 10.0 );
                // (03.12.2026: the drums' light at 40 %, the catalogue bench counted it as flicker or a jump)
                mat_col = photo_col * ( 1.5 + audioKick * 0.4 );
            }
            else
            {
                // Glowing Cyber Windows
                float win_grid = step( 0.25, fract( hp.y * 3.0 ) ) * step( 0.25, fract( ( hp.x + hp.z ) * 3.0 ) );
                if ( win_rand > 0.45 && win_grid > 0.5 )
                {
                    vec3 win_col = ( win_rand > 0.8 )   ? vec3( 1.0, 0.9, 0.3 )
                                   : ( win_rand > 0.6 ) ? vec3( 0.1, 0.9, 1.0 )
                                                        : vec3( 1.0, 0.2, 0.7 );
                    b_base += win_col * ( 0.8 + 0.6 * audioHigh ) * neo;
                }
                // Building edge neon trim
                vec2  cell_xz = mod( hp.xz + cell_w * 0.5, cell_w ) - cell_w * 0.5;
                float edge_glow = smoothstep( 0.08, 0.0, abs( abs( cell_xz.x ) - cell_w * 0.18 ) )
                                  + smoothstep( 0.08, 0.0, abs( abs( cell_xz.y ) - cell_w * 0.18 ) );
                // (03.12.2026: the drums' light at 40 %, the catalogue bench counted it as flicker or a jump)
                b_base += edge_glow * vec3( 0.9, 0.1, 0.8 ) * ( 1.0 + audioKick * 0.6 );
                mat_col = b_base;
            }
        }

        // Volumetric fog & distance atmospheric fade
        float fog = 1.0 - exp( -hit_dist * ( 0.04 + audioSwell * 0.03 ) );
        vec3  fog_col = imgPalette( 0.60 + 0.30 * clamp( hp.y * 0.2, 0.0, 1.0 ) ) * 0.45;
        col = mix( mat_col, fog_col, fog );
    }

    // Audio-reactive lightning strike flash
    {
        float gate = smoothstep( 0.2, 0.9, audioKick ); // eases in instead of switching on at the threshold
                                                        // (02.12.2026: the step read as flicker)
        // Full-frame flash: budget caps whole-frame brightness at 3 Hz.
        // A 20 Hz re-roll strobed for as long as the kick decayed.
        // the draw fades into the next one over the interval instead of switching in a frame (the jump screening of
        // 02.12.2026)
        float sel = time * 3.00;
        float strike = mix( pow( hash21( vec2( floor( sel ), 12.0 ) ), 12.0 ),
                            pow( hash21( vec2( floor( sel ) + 1.0, 12.0 ) ), 12.0 ),
                            smoothstep( 0.0, 1.0, fract( sel ) ) );
        // (03.12.2026: the drums' light at 40 %, the catalogue bench counted it as flicker or a jump)
        col += vec3( 0.6, 0.8, 1.0 ) * strike * audioKick * 0.8 * gate;
    }

    // Global color styling & hue rotation
    if ( hue > 0.001 )
        col = hueRot( col, hue );
    col = pow( col, vec3( 0.9 ) ); // Punchy contrast

    // Vignette
    vec2  v_uv = screen_uv * ( 1.0 - screen_uv.yx );
    float vig = v_uv.x * v_uv.y * 15.0;
    col *= clamp( pow( vig, 0.25 ), 0.0, 1.0 );

    fragColor = vec4( col, 1.0 );
}
