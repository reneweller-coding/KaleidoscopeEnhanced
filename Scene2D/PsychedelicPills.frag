#version 330 core
/*****************************************************************************\
 *                              PsychedelicPills.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Adapted from "Psychedelic Pills" by \@kishimisu (2022) — https://www.shadertoy.com/view/csfSRN
 *
 *  Original licensed CC BY-NC-SA 4.0 (attribution kept per the licence).
 *
 *  Raymarched capsules ("pills") in a repeating domain with psychedelic colours.
 *  (The original's antialiasing template is dropped -> a single sample.)  Adapted
 *  to our engine: image-forward (the picture colours the pills + drifts as a faint
 *  nebula), audio-reactive & jump-free (scroll via audioAdvance, spin via
 *  audioPhase; beats brighten; centroid/valence grade).
 *
 *  @author kishimisu (the original shader, CC BY-NC-SA 4.0), René Weller (adaptation)
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioBeat;      ///< Beat envelope, 0..1.
uniform float audioOnset;     ///< Onset envelope (any instrument), 0..1.
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioCentroid;  ///< Spectral centroid (brightness of the sound), 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioSwell;     ///< slow loudness swell -> pill size breathes
uniform float audioBarPhase;  ///< 0..1 per bar -> gentle per-bar hue sweep

// Per-activation variety (re-rolled each activation; 0 = default):
uniform float pillP;    ///< pill size        (0 -> 0.1; 0.07 = grains, 0.14 = boulders)
uniform float wobbleP;  ///< pill length wobble (0 -> 0.25; 0.15 = calm, 0.35 = snakes)
uniform float spinP;    ///< domain spin rate multiplier (0 -> 1.0)
uniform int   kSides;   ///< >=2: weave a spinning n-fold image rosette in (0 = off)
uniform float rosetteP; ///< rosette strength (0 -> 0.22)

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
    vec2  r = resolution;
    vec2  v = ( 2.0 * gl_FragCoord.xy - r ) / r.y;
    float e = time * 0.4 + 0.8;
    float scroll = e + audioAdvance * 0.6; // forward scroll (jump-free)

    // Per-activation character (constant during the scene); pill size breathes
    // slowly with the swell (loudness -> size).
    float wob_v = ( wobbleP <= 0.001 ) ? 0.25 : wobbleP;
    float pill_v = ( ( pillP <= 0.001 ) ? 0.1 : pillP ) * ( 1.0 + 0.12 * audioSwell );
    float spin_v = ( spinP <= 0.01 ) ? 1.0 : spinP;

    float p = 0.0, h = 3.0, c, y;
    for ( int s = 0; s < 200; ++s )
    {
        if ( !( abs( h ) > 0.001 && p < 40.0 ) )
            break;
        vec3 o = p * normalize( vec3( 1.0, v ) );
        c = sin( e + p * 0.5 ) * wob_v;
        y = c + wob_v;
        o.x += scroll;
        o.y = abs( o.y );
        o = fract( o ) - 0.5;
        o.xy = o.xy * rotm( e * spin_v + audioPhase * 0.1 );
        o.y += y / 2.0;
        o.y -= clamp( o.y, 0.0, y );
        p += h = ( length( o ) - pill_v * ( 0.75 + p * 0.1 + c ) ) * 0.8;
    }

    vec3 col = exp( -p * 0.15 - 0.5 * length( v ) )
               * ( imgPalette( p * 1.337 ) * 2.2 + 0.2 );
    col = max( col, 0.0 );
    // (03.12.2026: the drums' and the drop's gain of the whole frame at 40 % -- the recheck of the catalogue bench)
    col *= 1.0 + 0.2 * audioBeat + 0.12 * audioOnset;

    // Mood grade.
    col *= mix( vec3( 0.70, 0.85, 1.25 ), vec3( 1.30, 1.05, 0.70 ), audioCentroid );
    float lum = dot( col, vec3( 0.299, 0.587, 0.114 ) );
    col = mix( vec3( lum ), col, 0.6 + 0.6 * audioValence );

    // Image-forward: the picture colours the pills + drifts as a faint nebula;
    // the hue sweeps gently once per bar (continuous across the bar wrap).
    float himg = dot( imgPal( dot( col, vec3( 0.333 ) ) * 6.0
                              + length( gl_FragCoord.xy / resolution - 0.5 ) * 4.0 ),
                      vec3( 0.333 ) );
    col = hueRot( col, ( himg - 0.5 ) * 3.0 + time * 0.05
                           + 0.45 * sin( audioBarPhase * 6.28318 ) );

    // Per-activation: a spinning n-fold kaleidoscopic image rosette woven into
    // the pill field (squared -> only its bright parts, keeps the depth).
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
