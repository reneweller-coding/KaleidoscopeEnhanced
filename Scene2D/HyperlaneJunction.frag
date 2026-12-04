#version 330 core
/*****************************************************************************\
 *                              HyperlaneJunction.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  HYPERLANE JUNCTION: A massive cosmic traffic hub for FTL travel.
 *
 *  Neon-lit super-highways of light intersect in the void. Glowing pulses (ships) zip past along these lanes at
 *  incredible speeds.
 *
 *    audioAdvance -> camera flight speed through the junction
 *    audioKick    -> flashes from ships entering/exiting FTL
 *    audioSwell   -> brightness of the hyperlanes
 *    audioChromaHue-> palette offset for the neon lanes
 *
 *  Per-activation variety:
 *    trafficP float density of the FTL traffic (0.5..1.5)
 *    laneP float complexity of the hyperlane grid (0.5..2.0)
 *    hueP float palette offset (0..6.28)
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

uniform float trafficP; ///< Traffic knob: density of the FTL traffic (0.5..1.5).
uniform float laneP;    ///< Lane knob: complexity of the hyperlane grid (0.5..2.0).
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

/**  Pseudo-random number 0..1 from a float.
 *
 * @param n  The input value. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash11( float n )
{
    return fract( sin( n * 127.1 ) * 43758.5453 );
}
/**  Pseudo-random number 0..1 from a 3D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash31( vec3 p )
{
    return fract( sin( dot( p, vec3( 127.1, 311.7, 74.7 ) ) ) * 43758.5453 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float tp = ( trafficP > 0.01 ? trafficP : 1.0 );
    float lp = ( laneP > 0.01 ? laneP : 1.0 );
    float hue = ( hueP > 0.01 ? hueP : 0.0 );

    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;

    float drift = time * 3.0 + audioAdvance * 10.0;

    vec3 ro = vec3( 0.0, 0.0, drift );

    // Slow camera wandering
    ro.x += sin( time * 0.2 ) * 2.0;
    ro.y += cos( time * 0.3 ) * 2.0;

    vec3 ta = ro + vec3( sin( time * 0.1 ), cos( time * 0.1 ), 1.0 );

    vec3 ww = normalize( ta - ro );
    vec3 uu = normalize( cross( ww, vec3( 0.0, 1.0, 0.0 ) ) );
    vec3 vv = cross( uu, ww );

    float roll = 0.1 * sin( time * 0.2 ) + audioPhase * 0.1;
    vec2  ruv = mat2( cos( roll ), -sin( roll ), sin( roll ), cos( roll ) ) * uv;
    vec3  rd = normalize( ruv.x * uu + ruv.y * vv + 1.2 * ww );

    vec3 col = vec3( 0.0 );

    vec3 lane_color = imgPalette( 0.3 );
    vec3 ship_color = imgPalette( 0.8 + audioKick * 0.2 );

    // Grid raymarching for hyperlanes (using 3D grid intersection approach)
    // We'll simulate glowing lines on a 3D grid.

    vec3  p = ro;
    float d = 0.0;

    for ( int i = 0; i < 60; ++i )
    {
        vec3 q = ro + rd * d;

        // Grid coordinates
        vec3 grid_p = fract( q * lp ) - 0.5;
        vec3 id = floor( q * lp );

        // Distance to nearest grid lines
        vec3  dist_to_line = abs( grid_p );
        float d_line_x = max( dist_to_line.y, dist_to_line.z ); // Line along X
        float d_line_y = max( dist_to_line.x, dist_to_line.z ); // Line along Y
        float d_line_z = max( dist_to_line.x, dist_to_line.y ); // Line along Z

        // Minimum distance to any line
        float dl = min( min( d_line_x, d_line_y ), d_line_z );

        // Smooth line rendering (volumetric accumulation)
        float line_thickness = 0.055 + 0.04 * audioSwell; // floor so the lanes exist on quiet material
        if ( dl < line_thickness )
        {
            // Check if this grid cell actually has a lane
            float h = hash31( id );
            if ( h > 0.5 )
            {
                float alpha = smoothstep( line_thickness, 0.0, dl );

                // Traffic pulses along the lines
                // (1 to 3 units a second and a wider crest since 04.12.2026: at 5 to 15 a crest a fortieth of its
                // period wide moved ten to twenty times its width a frame and every lane strobed -- the shimmer
                // measure 1.05 on the catalogue bench)
                float speed = 1.0 + hash11( h ) * 2.0;
                float dir = ( hash11( h + 1.0 ) > 0.5 ) ? 1.0 : -1.0;

                // Determine which axis we are on to animate the pulse correctly
                float axis_pos;
                if ( dl == d_line_x )
                    axis_pos = q.x;
                else if ( dl == d_line_y )
                    axis_pos = q.y;
                else
                    axis_pos = q.z;

                // (a smooth periodic crest, not a step: a lane seen head-on lit and went dark in single frames -- the
                // recheck of the catalogue bench, 03.12.2026)
                float pulse = pow( 0.5 + 0.5 * cos( 6.2831853 * ( axis_pos * 2.0 - time * speed * dir - 0.975 ) ),
                                   12.0 );

                // Kick flashes at intersections
                // the draw fades into the next one over the interval instead of switching in a frame (the jump
                // screening of 02.12.2026)
                // (once a second, not four times: the lights twinkled; the next draw as float( int ) + 1 -- the GPU
                // folds floor( sel ) + 1.0 inside the hash, 03.12.2026)
                float sel = time * 1.00;
                float sel0 = floor( sel ), sel1 = float( int( sel0 ) + 1 );
                float intersection = mix( step( 0.9, hash31( id + sel0 ) ), step( 0.9, hash31( id + sel1 ) ),
                                          smoothstep( 0.0, 1.0, sel - sel0 ) );
                // (03.12.2026: the drums' light at 40 %, the catalogue bench counted it as flicker or a jump)
                // (since 04.12.2026 a lit crossing glows, and the kick lifts it by 40 %: as a flash that existed only
                // on the kick it came and went within a few frames)
                float flash = intersection * ( 0.6 + 0.24 * audioKick );

                vec3 local_col = lane_color * alpha * ( 0.75 + audioSwell * 0.5 );
                // (03.12.2026: the drums' light at 40 %, the catalogue bench counted it as flicker or a jump)
                local_col += ship_color * pulse * alpha * ( 2.0 + audioKick * 0.8 ) * tp;
                local_col += vec3( 1.0 ) * flash * alpha;

                // (nothing at the eye itself: where the eye stood in a lane, its glow counted for every ray and the
                // whole frame was one purple for a frame -- the recheck of the catalogue bench, 03.12.2026)
                // (and the lanes come in over 0.5 .. 4 units before the eye since 04.12.2026: nearer, a lane crossed a
                // tile of the frame within a frame or two at the flight's pace -- 48 frames of a blinking tile in 22 s
                // on the bench with the event piece)
                col += local_col * exp( -d * 0.05 ) * smoothstep( 0.5, 4.0, d );
            }
        }

        // Step forward. Since we use fract, we can step safely by distance to cell boundary
        vec3  dist_to_bound = ( sign( rd ) * 0.5 - grid_p ) / rd;
        float step_size = min( min( dist_to_bound.x, dist_to_bound.y ), dist_to_bound.z );
        d += max( 0.01, step_size / lp + 0.01 );

        if ( d > 40.0 )
            break;
    }

    // Background glow
    col += lane_color * 0.14 * ( 1.0 + audioSwell );

    if ( hue > 0.001 )
        col = hueRot( col, 0.2 * sin( hue ) );

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
