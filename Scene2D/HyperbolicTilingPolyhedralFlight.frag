#version 330 core
/*****************************************************************************\
 *                              HyperbolicTilingPolyhedralFlight.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  HYPERBOLIC TILING POLYHEDRAL FLIGHT: 3D Raymarching flight through non-Euclidean curved dodecahedral honeycombs
 *  in hyperbolic 3-space (H^3).
 *
 *  Endless grand cathedral arches, relativistic curvature warping, and glowing struts.
 *
 *  Audio Reactivity:
 *    audioAdvance -> continuous forward flight trajectory through hyperbolic arches
 *    audioKick    -> flashes polyhedral facet vertex nodes & shockwave burst
 *    audioCentroid-> modulates structural strut density & ribbing
 *    audioBassSlow   -> expands hyperbolic space curvature radius
 *    audioChromaHue-> rotates the luminous stained-glass arch palette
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
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioMid;       ///< Mid band level, 0..1.
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioFlux;      ///< Spectral flux (how fast the spectrum changes), 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

// Per-activation variety
uniform float speedP; ///< Speed knob, 0..1.
uniform float curveP; ///< Curve knob, 0.8..1.4.
uniform float strutP; ///< Strut knob, 0.7..1.5.
uniform float glowP;  ///< Glow / afterglow knob, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  Distance estimator for hyperbolic dodecahedral honeycomb cell
 *
 * @param p           The point. (in)
 * @param crv         Curvature knob. (in)
 * @param strutWidth  Width of the struts. (in)
 * @param period      Period of the cells. (in)
 * @param cellID      Receives the cell's id. (out)
 *
 * @return
 *   The distance to the nearest surface.
 **/
float mapHyperbolic( vec3 p, float crv, float strutWidth, float period,
                     out float cellID )
{
    // Hyperbolic space repetition via reflection planes
    vec3 q = p;

    // Repeat the cell along the flight axis.  The folding below is NO modulo
    // arithmetic: five mirror planes no longer bring a point at y = 80 back
    // into the cell.  Without this line the honeycomb exists only near the
    // origin, the camera flies out of it with time*k, and after two minutes
    // of running no ray hits anything any more: measured sd 0.19 at clock 0
    // against 0.0005 at clock 3600.
    q.y = mod( q.y + 0.5 * period, period ) - 0.5 * period;
    cellID = 0.0;

    // Repeated polyhedral mirror foldings ({5,3,4} dodecahedral honeycomb generators)
    for ( int i = 0; i < 5; ++i )
    {
        q = abs( q );
        // Golden ratio plane fold: x*phi + y/phi
        float phi = 1.6180339887;
        vec3  n1 = normalize( vec3( phi, 1.0 / phi, 0.0 ) );
        float d1 = dot( q, n1 );
        if ( d1 > 1.25 * crv )
        {
            q -= 2.0 * ( d1 - 1.25 * crv ) * n1;
            cellID += 1.0;
        }

        vec3  n2 = normalize( vec3( 0.0, phi, 1.0 / phi ) );
        float d2 = dot( q, n2 );
        if ( d2 > 1.25 * crv )
        {
            q -= 2.0 * ( d2 - 1.25 * crv ) * n2;
            cellID += 2.0;
        }
    }

    // Distance to polyhedral edges (struts)
    float d_struts = length( vec2( length( q.xy ) - 1.2 * crv, q.z ) ) - strutWidth;
    float d_struts2 = length( vec2( length( q.yz ) - 1.2 * crv, q.x ) ) - strutWidth;
    float d_struts3 = length( vec2( length( q.zx ) - 1.2 * crv, q.y ) ) - strutWidth;

    return min( min( d_struts, d_struts2 ), d_struts3 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution.xy ) / min( resolution.x, resolution.y );

    float spd = ( speedP > 0.01 ) ? speedP : 1.0;
    float crv = ( curveP > 0.01 ) ? curveP : 1.0;
    float strt = ( strutP > 0.01 ) ? strutP : 1.0;
    float glw = ( glowP > 0.01 ) ? glowP : 1.0;

    float t = time * 0.180 * spd + audioAdvance * 0.180 * spd;
    // Time base + music push: audioAdvance ALONE stands still in quiet
    // music (the reported "looks like a still picture" class).

    // Camera trajectory flying through hyperbolic vaults.  The flight height
    // is wrapped onto the same period as the domain: the picture stays
    // continuous and the coordinate stays small.  At y = 700 (an hour of
    // running) a float still resolves 6e-5 -- a strut is 0.04 wide, that would
    // just do; at y = 20000 it would not.
    // The period hangs on crv, NOT on crv_b: otherwise the sub-bass would move
    // the wrap point and the picture would jump in time with the music.
    float period = 4.0 * crv;
    vec3  ro = vec3(
        sin( t * 0.4 ) * 0.9,
        mod( t * 1.1, period ),
        cos( t * 0.35 ) * 0.9 );

    vec3 ta = ro + vec3( cos( t * 0.4 ) * 0.6, 1.5, -sin( t * 0.35 ) * 0.6 );

    vec3 ww = normalize( ta - ro );
    vec3 uu = normalize( cross( ww, vec3( sin( t * 0.2 ), 0.0, cos( t * 0.2 ) ) ) );
    vec3 vv = cross( uu, ww );
    vec3 rd = normalize( uv.x * uu + uv.y * vv + ( 1.25 + 0.2 * sin( audioSwell ) ) * ww );

    float strutWidth = ( 0.04 + 0.02 * audioSwell ) * strt;

    // Sub-bass widens the curvature radius that sets both the reflection-plane
    // offset and the strut ring radius, so the whole H^3 cell -- the cathedral
    // vault the camera flies through -- breathes outward on drones. Strut width
    // stays fixed, so the DE keeps its conservative step size.
    // (Until 02.12.2026 the sub-bass widened it by 30 % -- but the flight wraps at 4 x crv, so the space no longer
    // repeated where the camera wrapped and the picture jumped at every wrap: the cell stays as it is.)
    float crv_b = crv;

    // Raymarching through hyperbolic space
    float tot_dist = 0.0;
    float min_d = 1e4;
    float hit_cell = 0.0;
    vec3  hit_col = vec3( 0.0 );
    bool  hit = false;

    for ( int i = 0; i < 56; ++i )
    {
        vec3  p = ro + rd * tot_dist;
        float cur_cell;
        float d = mapHyperbolic( p, crv_b, strutWidth, period, cur_cell );
        min_d = min( min_d, abs( d ) );

        // Running out of corridor is a MISS: the ray met nothing, so it must
        // fall through to the background.  Sharing this branch with the real
        // surface test shaded empty space as if it were a wall, which is what
        // painted the far distance in flat sheets.
        if ( tot_dist > 10.0 )
            break;

        if ( abs( d ) < 0.003 )
        {
            hit = true;
            hit_cell = cur_cell;
            vec2 sample_uv = 1.0 - abs( fract( 0.5 * ( p.xz * 0.3 + 0.5 ) ) * 2.0 - 1.0 );
            vec3 tex_col = img( sample_uv );
            vec3 pal = imgPalette( hit_cell * 0.15 + t * 0.1 );
            hit_col = mix( tex_col, pal, 0.55 ) * ( 0.7 + 0.5 * ( 1.0 - d ) );
            break;
        }

        tot_dist += max( 0.015, d * 0.7 );
    }

    // Glowing cathedral arch ribs
    float rib_glow = exp( -min_d * ( 28.0 + 14.0 * audioCentroid ) ) * glw;
    vec3  glow_tint = vec3( 1.4, 1.1, 1.7 ) * rib_glow * ( 1.0 + 2.5 * audioKick );

    // Background stained glass atmosphere
    vec3 bg_col = imgPalette( length( uv ) * 0.3 + 0.4 ) * ( 0.2 + 0.15 * audioLevel );

    vec3 final_col = hit ? hit_col : bg_col;
    final_col += glow_tint;

    // Hyperbolic depth fog.  Rate 0.2 is a half-distance of 3.5 against a
    // march that runs to 10, so nearly the whole corridor was mixed into the
    // constant below and the frame measured a median spatial sd of 0.004.
    // 0.08 puts the half-distance at 8.7, i.e. the depth actually marched.
    float fog = 1.0 - exp( -tot_dist * 0.08 );
    final_col = mix( final_col, imgPalette( 0.8 ) * 0.35, fog );

    final_col = pow( max( final_col, 0.0 ), vec3( 0.88 ) );
    // Highlights x0.6 before the clamp (17.10.2026): 45 % of the frame was bright, colourless and flat -- values
    // above 1 clipped to one plateau, which the soft knee and the auto exposure turned into a flat grey.  The
    // auto exposure lifts the frame back; the highlights keep their gradation.
    const float HiK = 0.6;
    fragColor = vec4( clamp( final_col * HiK, 0.0, 1.0 ), 1.0 );
}
