#version 330 core
/*****************************************************************************\
 *                              MobiusStripRollerDrive.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MOBIUS STRIP ROLLER DRIVE: High-velocity 3D roller coaster ride along a twisted single-sided Möbius strip.
 *
 *  Seamless continuous surface traversal with periodic complementary color inversions, laser track rails, and neon
 *  sparks.
 *
 *  Audio Reactivity:
 *    audioAdvance -> drives continuous forward roller-coaster velocity along the strip
 *    audioKick    -> flashes track neon energy nodes & triggers orientation flip burst
 *    audioCentroid-> sharpens laser rail line resolution & track sparks
 *    audioSubBass -> expands strip width breathing amplitude
 *    audioChromaHue-> steers the continuous non-orientable rainbow palette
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
uniform float speedP;      ///< Speed knob, 0..1.
uniform float stripWidthP; ///< Strip width knob, 0.4..0.9.
uniform float radiusP;     ///< Radius knob, 0..1.
uniform float glowP;       ///< Glow / afterglow knob, 0..1.
uniform float hueP;        ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  Parametric Möbius Strip surface point: r(u, v)
 *
 * @param u      Angle around (radians). (in)
 * @param v      Position across, -1..1. (in)
 * @param rBase  Radius of the centre circle. (in)
 * @param w      Half width. (in)
 *
 * @return
 *   The point.
 **/
vec3 mobiusPoint( float u, float v, float rBase, float w )
{
    float u_half = u * 0.5;
    float rad = rBase + v * w * cos( u_half );
    return vec3( rad * cos( u ), rad * sin( u ), v * w * sin( u_half ) );
}

/**  Signed distance to the Möbius RIBBON.
 *
 * @param p      The point. (in)
 * @param rB     Radius of the centre circle. (in)
 * @param halfW  Half width of the ribbon. (in)
 * @param thick  Thickness. (in)
 * @param along  Receives the position across the ribbon. (out)
 * @param uOut   Receives the angle around. (out)
 *
 * @return
 *   The signed distance.
 *
 * The march used to measure distance to mobiusPoint(u, v = 0), but BOTH the
 * width term and the twist term carry a factor of v, so at v = 0 they vanish
 * identically and mobiusPoint collapses to (rB*cos u, rB*sin u, 0) -- a plain
 * flat circle. What got raymarched was therefore a thin torus around that
 * circle, with no width and no half-twist: `stripWidthP` provably could not
 * affect a single pixel (the hit mask was bit-identical for stripWidthP 0.4 /
 * 0.65 / 0.9), and because a torus is rotationally symmetric about z while the
 * camera frame was built from the track itself, flying along the track just
 * rotated the whole configuration onto itself -- the image was very nearly
 * INVARIANT, which is why a "roller drive" barely moved.
 *
 * So build the real surface instead. At angle u the ribbon is a segment of
 * half-width halfW through the centre circle, rotated by u/2 in the local
 * (radial, z) plane.
 **/
float mobiusSDF( vec3 p, float rB, float halfW, float thick,
                 out float along, out float uOut )
{
    float u = atan( p.y, p.x );
    float rr = length( p.xy ) - rB; // radial offset from the centre circle
    float zz = p.z;
    float c = cos( u * 0.5 ), s = sin( u * 0.5 );

    along = rr * c + zz * s;         // coordinate across the ribbon's width
    float across = -rr * s + zz * c; // signed offset off the ribbon's face
    uOut = u;

    // abs(along) is what makes this single-valued -- and what makes it a
    // Möbius strip rather than a cylinder. Going once around (u -> u + 2pi)
    // advances u/2 by pi and so FLIPS the width axis; the segment is symmetric
    // about its centre, so the flipped segment coincides with itself and the
    // half-twist closes up seamlessly. It also keeps the estimate continuous
    // across the atan() branch cut at u = +-pi, where c and s change sign.
    vec2 q = vec2( max( abs( along ) - halfW, 0.0 ), across );
    return ( length( q ) - thick ) * 0.6; // 0.6: Lipschitz safety for the twist
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution.xy ) / min( resolution.x, resolution.y );

    float spd = ( speedP > 0.01 ) ? speedP : 1.0;
    float rB = ( radiusP > 0.01 ) ? radiusP : 2.2;
    float s_w = ( stripWidthP > 0.01 ) ? stripWidthP : 0.65;
    float glw = ( glowP > 0.01 ) ? glowP : 1.0;

    // Steady base rate from `time` plus the pre-integrated audio advance, the
    // same split the rest of the Scene2D family uses. `spd` is a per-activation
    // constant, never an audio value, so this stays anti-flicker safe. Driving
    // the ride from audioAdvance alone swept u_cam through barely a fifth of a
    // radian over a whole quiet probe -- a crawl, not a roller drive.
    float t = time * 0.30 * spd + audioAdvance * 0.35 * spd;

    // Track progression parameter u
    float u_cam = t * 0.6;

    // Local ribbon frame on the centre circle: T runs along the track and N is
    // the ribbon's face normal, tilting with u_cam/2 -- the half-twist. (The
    // strip's width axis falls out as `right` below, since cross(T, N) is
    // exactly it.)
    float ch = cos( u_cam * 0.5 ), sh = sin( u_cam * 0.5 );
    vec3  track_pos = vec3( rB * cos( u_cam ), rB * sin( u_cam ), 0.0 );
    vec3  T = vec3( -sin( u_cam ), cos( u_cam ), 0.0 );
    vec3  N = vec3( -cos( u_cam ) * sh, -sin( u_cam ) * sh, ch );
    // (03.12.2026: the frame follows the slow swell, V7d)

    // Strip width breathes with sub-bass. Note the camera clearance below is
    // measured along N, perpendicular to the face, so widening the ribbon
    // cannot pull the surface toward the camera.
    float       halfW = s_w * ( 1.0 + 0.25 * audioSwell );
    const float thick = 0.035;

    // Chase-cam: ride ABOVE the ribbon's face and look ALONG the tangent, so
    // the strip recedes into the distance as a ribbon. Riding the centreline
    // itself put the camera ON the surface being marched, so the very first
    // step trivially hit for every pixel; the earlier lateral nudge of 0.35
    // only grazed a 0.06-radius tube and still filled half the frustum with
    // the inside face. Clearance here is cam_h - thick >= 0.59 for every
    // stripWidthP in range -- well clear of the surface, and two orders of
    // magnitude inside the march's 12.0 distance budget, so the offset can
    // never overshoot the far plane and blank the scene.
    float cam_h = 0.35 + 0.70 * s_w;
    vec3  ro = track_pos + N * cam_h;

    vec3 fwd = normalize( T - N * 0.20 ); // slight downward tilt onto the strip
    vec3 right = normalize( cross( fwd, N ) );
    vec3 up = cross( right, fwd );

    vec3 rd = normalize( uv.x * right + uv.y * up + ( 1.25 + 0.2 * sin( audioSwell * 2.0 ) ) * fwd );

    // Raymarching through Möbius strip ribbon
    float tot_dist = 0.0;
    float min_track_dist = 1e4;
    vec3  hit_col = vec3( 0.0 );
    bool  hit = false;

    for ( int i = 0; i < 48; ++i )
    {
        vec3 p = ro + rd * tot_dist;

        float along, u_raw;
        float d_ribbon = mobiusSDF( p, rB, halfW, thick, along, u_raw );

        // abs(), and never the camera sample at i == 0. min_track_dist was
        // min'd over the SIGNED distance, so any ray that crossed into the
        // ribbon drove it negative and exp(-negative * 36) blew the glow past
        // 1.0 -- that was the near-white wedge. And a closest-approach
        // distance is ~0 by construction on every ray that hit, so it is only
        // a meaningful signal on rays that MISSED (see the hit test below).
        if ( i > 0 )
            min_track_dist = min( min_track_dist, abs( d_ribbon ) );

        if ( d_ribbon < 0.004 )
        {
            hit = true;
            // The camera changes sides with every round, and the colours turn with it, half a circle in a round.  (They
            // changed at one stroke until 25.12.2026, when the round was full.)
            float side_hue = 0.25 - 0.25 * cos( 0.5 * u_cam );

            // Texture runs ALONG the track and ACROSS the strip's width, so the
            // photo now actually wraps the ribbon instead of being sliced by a
            // world-space z plane.  There and back in both directions: after one round the strip's width lies the
            // other way round, and only what is the same on both halves goes on there.
            vec2 sample_uv = vec2( abs( fract( u_raw / 6.2831853 ) * 2.0 - 1.0 ),
                                   clamp( abs( along ) / halfW, 0.0, 1.0 ) );
            vec3 tex_col = img( sample_uv );
            vec3 pal_col = imgPalette( u_raw / 6.2831853 + side_hue );

            // Depth fog: without it the strip reads as one evenly lit slab
            // rather than a ribbon running away from the camera.
            float fog = exp( -tot_dist * 0.16 );
            hit_col = mix( tex_col, pal_col, 0.5 ) * ( 0.20 + 0.95 * fog );
            break;
        }

        // Far plane: fall through to the background, rather than shading the
        // miss with ribbon texture as if it were a hit.
        if ( tot_dist > 12.0 )
            break;

        tot_dist += max( 0.004, d_ribbon * 0.8 );
    }

    // Glowing laser track rails -- silhouette haloes along the strip's edges,
    // on the rays that missed it.
    float rail_glow = hit ? 0.0 : exp( -max( min_track_dist, 0.0 ) * ( 24.0 + 12.0 * audioCentroid ) ) * glw;
    vec3  rail_tint = vec3( 1.3, 1.1, 1.8 ) * rail_glow * ( 1.0 + 2.5 * audioKick );

    vec3 bg_col = imgPalette( length( uv ) * 0.4 + 0.2 ) * ( 0.2 + 0.15 * audioLevel );
    vec3 final_col = mix( bg_col, hit_col, clamp( length( hit_col ), 0.0, 1.0 ) );
    final_col += rail_tint;

    final_col = pow( max( final_col, 0.0 ), vec3( 0.88 ) );
    // The light above white is kept (block L, 16-bit intermediates); an 8-bit target cuts it at 1.
    fragColor = vec4( clamp( final_col, 0.0, 3.0 ), 1.0 );
}
