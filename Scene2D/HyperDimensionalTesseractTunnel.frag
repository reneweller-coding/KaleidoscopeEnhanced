#version 330 core
/*****************************************************************************\
 *                              HyperDimensionalTesseractTunnel.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  HYPER DIMENSIONAL TESSERACT TUNNEL: 100% viewport-filling 4D hypercube lattice rotating simultaneously across
 *  all 6 orthogonal Euclidean planes (XY, XZ, XW, YZ, YW, ZW) and projected into a 3D perspective warp tunnel.
 *
 *  Infinite recursive interior mirror reflections, glowing neon hyper-edges, multi-angle photo texturing on 4D
 *  hyper-faces, and hyperspace warp flow.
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

uniform float speedP;  ///< Speed knob, 0..1.
uniform float rot4DP;  ///< 4D rotation knob (speed of the rotation in four dimensions).
uniform float mirrorP; ///< Mirror knob, 0.5..2.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  4D Rotation matrix helper
 *
 * @param p   The 4-vector. (in)
 * @param a1  Angle in the xw plane. (in)
 * @param a2  Angle in the second plane. (in)
 * @param a3  Angle in the third plane. (in)
 *
 * @return
 *   The rotated 4-vector.
 **/
vec4 rot4D( vec4 p, float a1, float a2, float a3 )
{
    // XW plane rotation
    float c1 = cos( a1 ), s1 = sin( a1 );
    p.xw = vec2( p.x * c1 - p.w * s1, p.x * s1 + p.w * c1 );

    // YW plane rotation
    float c2 = cos( a2 ), s2 = sin( a2 );
    p.yw = vec2( p.y * c2 - p.w * s2, p.y * s2 + p.w * c2 );

    // ZW plane rotation
    float c3 = cos( a3 ), s3 = sin( a3 );
    p.zw = vec2( p.z * c3 - p.w * s3, p.z * s3 + p.w * c3 );

    return p;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float spd = ( speedP > 0.0 ) ? speedP : 1.0;
    float r4d = ( rot4DP > 0.0 ) ? rot4DP : 1.0;
    float mir = ( mirrorP > 0.0 ) ? mirrorP : 1.0;
    float hue = ( hueP > 0.0 ) ? hueP : 0.0;

    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;

    // Polar hyperspace coordinates
    float r = length( uv );
    float angle = atan( uv.y, uv.x );

    // Continuous forward hyperspace flight
    float z = ( 1.0 / ( r + 0.08 ) ) * ( 0.8 + 0.3 * audioSwell ) + ( time * 0.8 * spd + audioAdvance * 0.4 );

    // Tunnel twist
    angle += sin( z * 0.4 ) * 0.5 + audioPhase * 0.2;

    // 4D embedding: construct a 4D position from tunnel coordinates
    vec4 p4 = vec4(
        // the tube's radius and its fourth coordinate with the swell (on the bass and the mids the tunnel pumped)
        cos( angle ) * ( 1.2 + 0.4 * clamp( audioSwell, 0.0, 1.0 ) ),
        sin( angle ) * ( 1.2 + 0.4 * clamp( audioSwell, 0.0, 1.0 ) ),
        // (a triangle wave since 04.12.2026: mod( z, 4.0 ) - 2.0 cut a ring into the tunnel at every period, and the
        // ring ran outward ever faster -- some ten pixels a frame at the frame's corners, 12 frames of a blinking
        // tile in 22 s on the bench with the event piece)
        abs( mod( z, 8.0 ) - 4.0 ) - 2.0,
        sin( z * 0.8 + time * 0.5 ) * ( 1.0 + 0.5 * clamp( audioSwell, 0.0, 1.0 ) ) );

    // Multi-plane 4D rotations (continuous + kick hyper-flips)
    // A softly started quarter turn instead of a floor() snap + a jerk on the
    // kick -- the two together were the reported discontinuity.
    float fb = time * 0.5;
    float flip = ( floor( fb ) + smoothstep( 0.7, 1.0, fract( fb ) ) ) * 1.5707963
                 + 0.15 * sin( audioPhase );
    float a_xw = time * 0.3 * r4d + flip;
    float a_yw = time * 0.4 * r4d + audioAdvance * 0.2;
    float a_zw = time * 0.25 * r4d;
    p4 = rot4D( p4, a_xw, a_yw, a_zw );

    // 4D Tesseract hyper-edge lattice distance
    vec4  ap4 = abs( p4 );
    float max1 = max( max( ap4.x, ap4.y ), max( ap4.z, ap4.w ) );
    float edge_dist = abs( max1 - 1.2 * mir );

    // Hyper-edge neon glow
    float hyper_edge = exp( -edge_dist * 18.0 );
    float sub_edge = exp( -abs( ap4.x - ap4.y ) * 12.0 ) * exp( -abs( ap4.z - ap4.w ) * 12.0 );

    // Multi-angle photo texturing projected onto 4D cell faces
    vec2 cell_uv1 = vec2( p4.x, p4.y ) * 0.4 + 0.5;
    vec2 cell_uv2 = vec2( p4.z, p4.w ) * 0.4 + 0.5;
    // (mirrored, not wrapped, since 04.12.2026: fract( z * 0.2 ) was a seam round the tunnel that ran outward like the
    // ring above)
    vec2 cell_uv3 = vec2( abs( fract( angle / 6.2831853 ) * 2.0 - 1.0 ), 1.0 - abs( fract( z * 0.1 ) * 2.0 - 1.0 ) );

    vec3 photo1 = img( 1.0 - abs( fract( cell_uv1 * 0.5 ) * 2.0 - 1.0 ) );
    vec3 photo2 = img( 1.0 - abs( fract( cell_uv2 * 0.5 ) * 2.0 - 1.0 ) );
    vec3 photo3 = img( cell_uv3 );
    vec3 photo_mix = ( photo1 + photo2 + photo3 * 1.5 ) * 0.45;

    // 4D depth chromatic coloring
    vec3 neon_cyan = vec3( 0.0, 0.9, 1.0 );
    vec3 neon_magenta = vec3( 1.0, 0.05, 0.6 );
    vec3 neon_gold = vec3( 1.0, 0.8, 0.2 );

    float blend_4d = p4.w * 0.5 + 0.5;
    vec3  hyper_color = mix( neon_cyan, neon_magenta, clamp( blend_4d, 0.0, 1.0 ) );
    hyper_color = mix( hyper_color, neon_gold, hyper_edge * 0.6 );

    // Viewport-filling volumetric warp tunnel shading
    // (the level, the kick: 0.8 + 0.6 and 1.0 + 1.8 until 04.12.2026 -- the whole frame by three quarters on the fast
    // level, the edges to 2.8 times their light on a kick; rule V7d)
    vec3 col = photo_mix * ( 0.9 + 0.2 * audioLevel );
    col += hyper_color * ( hyper_edge * 2.5 + sub_edge * 1.5 ) * ( 1.0 + 0.4 * audioKick );

    // Hyperspace central vanishing singularity
    float core_glow = exp( -r * 3.5 ) * ( 0.6 + 0.24 * audioKick ); // (2.0 until 04.12.2026)
    col += vec3( 1.0, 0.95, 1.0 ) * core_glow;

    // Tunnel wall vignetting & depth falloff
    col *= smoothstep( 0.0, 0.15, r ); // Clean center transition
    col = hueRot( col, audioChromaHue + hue );
    col = pow( max( col, 0.0 ), vec3( 0.88 ) ); // Contrast boost

    // Catalogue review: soft-knee exposure — hot audio compresses
    // instead of clipping the whole frame to white.
    vec3 cat_tone = ( col ) * 0.45;
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( cat_tone, 1.0 );
}
