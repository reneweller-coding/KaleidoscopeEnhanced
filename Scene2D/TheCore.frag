#version 330 core
/*****************************************************************************\
 *                              TheCore.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Adapted from "The Core" by \@kishimisu (2023) — https://www.shadertoy.com/view/cdy3Dd
 *
 *  Original licensed CC BY-NC-SA 4.0 (attribution kept per the licence).
 *
 *  A glowing warm "core" seen down a twisting, domain-repeating tunnel of tubes.
 *  Adapted to our engine: image-forward (the picture colours the glow + drifts as
 *  a faint nebula), audio-reactive & jump-free (tunnel scroll via audioAdvance,
 *  twist via audioPhase; beats brighten; centroid/valence grade).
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
uniform float audioCentroid; ///< Spectral centroid (brightness of the sound), 0..1.
uniform float audioValence;  ///< Mood valence: 0 dark .. 1 bright.
uniform float audioSwell;    ///< slow loudness swell -> tube thickness breathes
uniform float audioBass;     ///< slew-limited bass -> the core itself pumps
uniform float audioBarPhase; ///< 0..1 per bar -> gentle per-bar hue sweep

// Per-activation variety (re-rolled each activation; 0 = default):
uniform float coreP;    ///< core sphere radius  (0 -> 1.0; 0.6 = distant star, 1.6 = looming sun)
uniform float twistP;   ///< tunnel twist amount (0 -> 0.3; 0.15 = calm, 0.5 = corkscrew)
uniform float tubeP;    ///< tube radius         (0 -> 0.1; 0.06 = wires, 0.16 = pillars)
uniform int   kSides;   ///< >=2: weave a spinning n-fold image rosette in (0 = off)
uniform float rosetteP; ///< rosette strength    (0 -> 0.22)

/**  2D rotation matrix.
 *
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The rotation matrix.
 **/
mat2 rotm( float a )
{
    return mat2( cos( a ), -sin( a ), sin( a ), cos( a ) );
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
    vec2  c = resolution;
    vec2  o = 2.0 * gl_FragCoord.xy - c;
    float m = time * 0.5;
    float m_adv = m + audioAdvance * 0.5; // tunnel scroll (jump-free)

    // Per-activation character (constant during the scene).  The core radius
    // additionally PUMPS with the (slew-limited) bass — the heart of the tunnel
    // beats with the music; tubes breathe slowly with the swell.
    // (the core's radius on the slow swell, here and in the preset's formula for coreP, which had put it on the drop:
    // the core is the picture's middle -- found in the source on 03.12.2026, V7d)
    float core_r = ( ( coreP <= 0.01 ) ? 1.0 : coreP ) * ( 1.0 + 0.12 * audioSwell );
    float twist_v = ( twistP <= 0.001 ) ? 0.3 : twistP;
    float tube_r = ( ( tubeP <= 0.001 ) ? 0.1 : tubeP ) * ( 1.0 + 0.15 * audioSwell );

    vec4  O = vec4( 0.0 );
    float t = 0.0, d;
    for ( int e = 0; e < 100; ++e )
    {
        vec3 r = t * normalize( vec3( abs( o / c.y ), 1.0 ) ); // mirrored ray
        d = length( r - vec3( 0.0, 0.0, 15.0 ) ) - core_r;     // the core sphere
        O += vec4( 0.2, 0.1, 0.04, 0.0 ) / ( 1.0 + max( d, -0.09 ) / 0.1 );

        r.z += m_adv;
        float ang = sin( r.z ) * sin( m ) * twist_v + audioPhase * 0.05;
        r.xy = fract( r.xy * rotm( ang ) ) - 0.5; // twist + fold into tubes
        t += d = min( d, length( r.xy ) - tube_r );

        O += 0.032
             * smoothstep(
                 0.0, 1.0,
                 cos( t * 0.1 * ( sin( m ) + 20.0 ) + vec4( 0.0, 1.0, 2.0, 0.0 ) * ( 0.15 + length( r.xy ) * 2.0 ) - m )
                     - 0.6 )
             / ( 1.0 + d ) / exp( t * 0.1 );
    }

    vec3 col = max( O.rgb, 0.0 );
    col = col / ( 1.0 + 0.3 * col ); // soft highlight knee (no white-out)
    // (03.12.2026: the drums' and the drop's gain of the whole frame at 40 % -- the recheck of the catalogue bench)
    col *= 1.0 + 0.24 * audioBeat + 0.12 * audioOnset;

    // Mood grade.
    col *= mix( vec3( 0.70, 0.85, 1.25 ), vec3( 1.30, 1.05, 0.70 ), audioCentroid );
    float lum = dot( col, vec3( 0.299, 0.587, 0.114 ) );
    col = mix( vec3( lum ), col, 0.6 + 0.6 * audioValence );

    // Image-forward: the picture colours the glow + drifts as a faint nebula;
    // the hue sweeps gently once per bar (continuous across the bar wrap).
    vec2  uv = gl_FragCoord.xy / resolution;
    float himg = dot( imgPal( dot( col, vec3( 0.333 ) ) * 6.0
                              + length( gl_FragCoord.xy / resolution - 0.5 ) * 4.0 ),
                      vec3( 0.333 ) );
    col = hueRot( col, ( himg - 0.5 ) * 3.0 + time * 0.05
                           + 0.45 * sin( audioBarPhase * 6.28318 ) );

    // Per-activation: a spinning n-fold kaleidoscopic image rosette woven into
    // the tunnel (squared -> only its bright parts, keeps the depth).
    if ( kSides >= 2 )
    {
        float ka = time * 0.02 + audioPhase * 0.04;
        vec2  kp = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;
        kp = mat2( cos( ka ), sin( ka ), -sin( ka ), cos( ka ) ) * kp;
        vec3  ros = img( 1.0 - abs( fract( 0.5 * ( kaleido( kp, float( kSides ) ) * 0.8 + 0.5 ) ) * 2.0 - 1.0 ) );
        float ros_w = ( rosetteP <= 0.001 ) ? 0.22 : rosetteP;
        col += ros * ros * ros_w * ( 0.6 + 0.4 * audioLevel );
    }

    fragColor = vec4( col, 1.0 );
}
