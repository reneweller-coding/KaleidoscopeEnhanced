#version 330 core
/*****************************************************************************\
 *                              ChromeDreams.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Adapted from "Chrome Dreams" by \@kishimisu (2022) — https://www.shadertoy.com/view/ctX3RM
 *
 *  Original licensed CC BY-NC-SA 4.0 (attribution kept per the licence).
 *
 *  Rotations + space repetition into a chromatic tunnel of tori.  Adapted to our
 *  engine, and COLOURED BY THE IMAGE: each depth takes its colour from a slowly-
 *  drifting crop of the source picture (imgPal), so the palette is the image
 *  itself and keeps changing.  Audio-reactive & jump-free (scroll via
 *  audioAdvance, spin via audioPhase; beats brighten; centroid/valence grade).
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
uniform float audioSwell;    ///< slow loudness swell -> torus thickness breathes
uniform float audioBarPhase; ///< 0..1 per bar -> image palette wanders per bar

// Per-activation variety (re-rolled each activation; 0 = default):
uniform float ringP;    ///< torus ring radius     (0 -> 0.2; 0.12 = tight, 0.30 = wide)
uniform float stretchP; ///< torus y-stretch max   (0 -> 0.2; 0.10 = discs, 0.35 = barrels)
uniform float stripeP;  ///< colour stripe frequency (0 -> 6.0; 4 = broad, 9 = fine)
uniform float travP;    ///< scroll speed multiplier (0 -> 1.0)
uniform int   kSides;   ///< >=2: weave a spinning n-fold image rosette in (0 = off)
uniform float rosetteP; ///< rosette strength      (0 -> 0.22)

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

/**  2D rotation matrix.
 *
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The rotation matrix.
 **/
mat2 crot( float a )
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

/**  The original's a(a,b,f,o) animated-mix macro.
 *
 * @param A  Value at the wave's low end. (in)
 * @param B  Value at its high end. (in)
 * @param f  Frequency of the wave. (in)
 * @param o  Phase offset. (in)
 *
 * @return
 *   The mixed value.
 **/
float amix( float A, float B, float f, float o )
{
    return mix( A, B, sin( o + ( time * 0.4 ) * f ) * 0.5 + 0.5 );
}

/**  A colour of the photo along a slowly wandering arc (palette lookup).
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
    vec2 iuv = cc + 0.24 * vec2( cos( x ), sin( x * 1.31 ) );
    // The photo at a coarse mip (~64 texels), folded back at its borders (since 04.12.2026): a torus at one depth
    // takes one point of the photo, the point runs up to a fiftieth of the photo a frame on the bar's swing, and at
    // full detail every fine line it crossed darkened the whole near torus for a frame or two; fract() jumped it to the
    // photo's other side at a border -- 3 flickering frames and 13 of a blinking tile in 22 s on the bench with the
    // event piece
    vec2 fuv = 1.0 - abs( 1.0 - mod( iuv, 2.0 ) );
    return ( interpolation * textureLod( tex0, fuv, 4.0 ) + ( 1.0 - interpolation ) * textureLod( tex1, fuv, 4.0 ) )
        .rgb;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  r = resolution;
    float e = time * 0.4;
    // Per-activation character (constant during the scene); torus thickness
    // breathes slowly with the swell (loudness -> size).
    float ring_v = ( ringP <= 0.001 ) ? 0.2 : ringP;
    float stretch_v = ( stretchP <= 0.001 ) ? 0.2 : stretchP;
    float stripe_v = ( stripeP <= 0.01 ) ? 6.0 : stripeP;
    float trav_v = ( travP <= 0.01 ) ? 1.0 : travP;
    float thick_mul = 1.0 + 0.12 * audioSwell;
    float e_adv = ( e + audioAdvance * 1.5 ) * trav_v; // forward scroll (jump-free)

    float c = 0.0, d = 3.0;
    for ( int o = 0; o < 200; ++o )
    {
        if ( d <= 0.001 )
            break;
        vec3 p = abs( 0.7 * c * normalize( vec3( ( 2.0 * gl_FragCoord.xy - r ) / r.y, 1.0 ) ) );
        p.xy = p.xy * crot( e + audioPhase * 0.1 );
        p.zy += e_adv + c * 0.2;
        p = fract( p ) - 0.5;
        p.xy = p.xy * crot( c );
        p.xz = p.xz * crot( e );
        p.y = max( abs( p.y ) - amix( 0.0, stretch_v, 1.0, 0.0 ), 0.0 );
        c += d = ( length( vec2( length( p.xy ) - ring_v, p.z ) )
                   - amix( 0.04, 0.1, 0.5, 4.0 ) * thick_mul - c * 0.01 )
                 * 0.5;
    }

    vec3 base = 1.2 * ( cos( c * stripe_v + 0.8 * vec3( 0.0, 1.0 + c * 0.04, 2.0 ) ) + 0.2 ) / exp( c * 0.14 );
    // Image crop drives the colour; the crop index wanders once per bar
    // (continuous across the bar wrap).
    base *= 0.35 + 1.4 * imgPal( c * 0.5 + 0.6 * sin( audioBarPhase * 6.28318 ) );
    vec3 col = max( base, 0.0 );

    // (03.12.2026: the drums' and the drop's gain of the whole frame at 40 % -- the recheck of the catalogue bench)
    col *= 1.0 + 0.16 * audioBeat + 0.12 * audioOnset;
    col *= mix( vec3( 0.75, 0.85, 1.20 ), vec3( 1.25, 1.05, 0.75 ), audioCentroid );
    float lum = dot( col, vec3( 0.299, 0.587, 0.114 ) );
    col = mix( vec3( lum ), col, 0.6 + 0.6 * audioValence );

    // Per-activation: a spinning n-fold kaleidoscopic image rosette woven into
    // the chrome tunnel (squared -> only its bright parts, keeps the depth).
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
