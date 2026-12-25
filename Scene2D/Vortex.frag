#version 330 core
/*****************************************************************************\
 *                              Vortex.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Adapted from "Vortex" by \@kishimisu (2024) — https://www.shadertoy.com/view/MX33Dr
 *
 *  Original licensed CC BY-NC-SA 4.0 (attribution kept per the licence).
 *
 *  A kaleidoscopic raymarched vortex/tunnel.  Reconstructed from the code-golfed
 *  original and adapted to our engine: image-forward (the picture colours the
 *  vortex + drifts as a faint nebula), audio-reactive & jump-free (forward travel
 *  via audioAdvance, spin via audioPhase; beats brighten; valence grades).
 *
 *  @author kishimisu (the original shader, CC BY-NC-SA 4.0), René Weller (adaptation)
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float audioAdvance;  ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                             ///< backwards).
uniform float audioPhase;    ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioBeat;     ///< Beat envelope, 0..1.
uniform float audioOnset;    ///< Onset envelope (any instrument), 0..1.
uniform float audioLevel;    ///< Overall loudness, 0..1.
uniform float audioValence;  ///< Mood valence: 0 dark .. 1 bright.
uniform float audioBarPhase; ///< 0..1 per bar -> gentle per-bar hue sweep

// Per-activation variety (re-rolled each activation; 0 = default):
uniform int   sectorsP; ///< mirror sector count   (0 -> 10; 6 = broad, 16 = fine)
uniform float curveP;   ///< tunnel bend           (0 -> 0.09; 0.04 = straight, 0.14 = swoop)
uniform float travP;    ///< scroll speed multiplier (0 -> 1.0)
uniform int   kSides;   ///< >=2: weave a spinning n-fold image rosette in (0 = off)
uniform float rosetteP; ///< rosette strength      (0 -> 0.22)

/**  Original's mat2(cos(vec4(0,11,33,0)+a)) ≈ a proper rotation by a.
 *
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The rotation matrix.
 **/
mat2 rotv( float a )
{
    return mat2( cos( a ), sin( a ), -sin( a ), cos( a ) );
}

/**  n-fold kaleidoscopic mirror fold of a centred coordinate.
 *
 * @param p      The coordinate (centred). (in)
 * @param sides  Number of mirrors. (in)
 *
 * @return
 *   The folded coordinate.
 **/
vec2 kaleido( vec2 p, float sides )
{
    float a = atan( p.y, p.x );
    float r = length( p );
    float seg = 3.14159265 / sides;
    a = mod( a + 3.14159265, 2.0 * seg ) - seg;
    a = abs( a );
    return vec2( cos( a ), sin( a ) ) * r;
}
/**  The photo at a coordinate: the cross-fade of tex0 and tex1.
 *
 * @param uv  Coordinate in the photo, 0..1. (in)
 *
 * @return
 *   The cross-faded photo colour (RGB).
 **/
vec3 img( vec2 uv )
{
    return ( interpolation * texture( tex0, uv )
             + ( 1.0 - interpolation ) * texture( tex1, uv ) )
        .rgb;
}

/**  Colour from a slowly-drifting crop of the picture, indexed by a scalar so the palette comes from the image and
 * keeps changing over time + with the harmony.
 *
 * @param x  Position along the arc (radians). (in)
 *
 * @return
 *   The photo's colour there (RGB).
 **/
vec3 imgPal( float x )
{
    vec2 cc = vec2( 0.5 )
              + 0.32 * vec2( cos( time * 0.045 + audioPhase * 0.12 ), sin( time * 0.033 + audioPhase * 0.09 ) );
    return img( 1.0 - abs( fract( 0.5 * ( cc + 0.24 * vec2( cos( x ), sin( x * 1.31 ) ) ) ) * 2.0 - 1.0 ) );
}

/**  Hue rotation around the luminance axis (keeps brightness + saturation).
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  res = resolution;
    float r = time;
    // Per-activation character (constant during the scene):
    float trav_v = ( travP <= 0.01 ) ? 1.0 : travP;
    float curve_v = ( curveP <= 0.001 ) ? 0.09 : curveP;
    float seg = 3.14159265 / float( ( sectorsP >= 2 ) ? sectorsP : 10 );
    // Repeat cell length.
    // (a fixed cell since 04.12.2026: scaled by the swell, the lattice of dots moved its far cells by whole cells for
    // a small change -- the dots at the frame's rim blinked, 44 tile frames on the catalogue bench with the event
    // piece)
    float cell_l = 0.2;
    // forward scroll (jump-free) -- at half the pace since 04.12.2026: a cell is 0.2 long, and at 5 to 12 cells a
    // second the nearest beads moved by their own size from frame to frame, a strobe in the frame's corners
    float adv = ( time * 0.5 + audioAdvance * 1.0 ) * trav_v;
    vec4  O = vec4( 0.0 );
    float t = 0.1, x = 0.0;

    for ( int e = 0; e < 40; ++e )
    {
        // Ray position (screen coord rotated over time + gentle audio spin).
        vec3 o = t * normalize( vec3( ( 2.0 * gl_FragCoord.xy - res ) * rotv( r * 0.15 + audioPhase * 0.08 ), res.y ) );
        o.y += t * t * curve_v;
        o.z = mod( o.z + adv, cell_l ) - 0.5 * cell_l;
        x = t * 0.06 - r * 0.2;
        // Kaleidoscopic angular snap (per-activation sector count).
        o.xy = o.xy * rotv( floor( ( atan( o.y, o.x ) - x ) / seg + 0.5 ) * seg + x );
        o.x = fract( o.xy ).x - 0.8;
        t += x = length( o ) * 0.5 - 0.014;
        // (the nearest beads faded since 04.12.2026: the cells scroll a quarter of their length a frame, and the
        // nearest -- the largest on the screen -- leapt across the frame's corners: 19 to 90 frames of a blinking tile
        // in 22 s there on the bench with the event piece)
        O += ( 1.0 + cos( t * 0.5 + r + vec4( 0.0, 1.0, 2.0, 0.0 ) ) )
             * ( 0.3 + sin( 3.0 * t + r * 5.0 ) / 4.0 )
             / ( 8.0 + x * 4e2 ) * smoothstep( 0.15, 0.9, t );
    }

    vec3 col = max( O.rgb, 0.0 );
    // (03.12.2026: the drums' and the drop's gain of the whole frame at 40 % -- the recheck of the catalogue bench)
    col *= 1.0 + 0.2 * audioBeat + 0.12 * audioOnset;

    // Mood grade.
    // (warm or cool by the valence, which moves over seconds; on the centroid the whole frame changed its tint from
    // frame to frame -- 04.12.2026)
    col *= mix( vec3( 0.70, 0.85, 1.25 ), vec3( 1.30, 1.05, 0.70 ), clamp( audioValence, 0.0, 1.0 ) );
    float lum = dot( col, vec3( 0.299, 0.587, 0.114 ) );
    col = mix( vec3( lum ), col, 0.6 + 0.6 * audioValence );

    // Image-forward: picture colours the vortex + faint nebula; the hue sweeps
    // gently once per bar (continuous across the bar wrap).
    vec2 uv = gl_FragCoord.xy / resolution;
    // (The photo's hue cue read at a third of the brightness and turning by a third of a radian a unit, since
    // 04.12.2026: at six times the brightness and three radians a unit, a bead a little brighter or darker turned its
    // colour by up to a radian and a half -- the frame's corners swung every three or four frames, 39 to 121 frames
    // of a blinking tile in 22 s on the bench with the event piece.)
    float himg = dot( imgPal( dot( col, vec3( 0.333 ) ) * 2.0
                              + length( gl_FragCoord.xy / resolution - 0.5 ) * 4.0 ),
                      vec3( 0.333 ) );
    col = hueRot( col, ( himg - 0.5 ) * 1.0 + time * 0.05
                           + 0.45 * sin( audioBarPhase * 6.28318 ) );

    // Per-activation: a spinning n-fold kaleidoscopic image rosette woven into
    // the vortex (squared -> only its bright parts, keeps the depth).
    if ( kSides >= 2 )
    {
        float ka = time * 0.02 + audioPhase * 0.04;
        vec2  kp = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;
        kp = mat2( cos( ka ), sin( ka ), -sin( ka ), cos( ka ) ) * kp;
        vec3  ros = img( 1.0 - abs( fract( 0.5 * ( kaleido( kp, float( kSides ) ) * 0.8 + 0.5 ) ) * 2.0 - 1.0 ) );
        float ros_w = ( rosetteP <= 0.001 ) ? 0.22 : rosetteP;
        col += ros * ros * ros_w * ( 0.7 + 0.28 * audioLevel ); // (0.6 + 0.4 until 04.12.2026)
    }

    fragColor = vec4( col, 1.0 );
}
