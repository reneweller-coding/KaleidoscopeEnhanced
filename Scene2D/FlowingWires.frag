#version 330 core
/*****************************************************************************\
 *                              FlowingWires.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Adapted from "Flowing Wires" by \@kishimisu (2023) — https://www.shadertoy.com/view/DsBczR
 *
 *  Original licensed CC BY-NC-SA 4.0 (attribution kept per the licence).
 *
 *  A 3D truchet pattern raymarched into interlocking glowing wire loops.
 *  Adapted to our engine:
 *    * Shadertoy -> ours (gl_FragCoord/resolution/time, GLSL 1.20; round() -> floor(x+.5),
 *      the mat2(cos(a+vec4(0,33,11,0))) trick -> a proper rotation).
 *    * IMAGE-FORWARD: the source image colours the glow and drifts through as a
 *      faint nebula.
 *    * Audio-reactive & JUMP-FREE: forward travel from the host-integrated
 *      audioAdvance, spin from audioPhase (never time*audio); beats/onsets brighten
 *      the wires, centroid/valence grade the palette.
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
uniform float audioSwell;    ///< slow loudness swell -> wire thickness breathes
uniform float audioBarPhase; ///< 0..1 per bar -> gentle per-bar hue sweep

// Per-activation variety (re-rolled each activation; 0 = default):
uniform float snapP;    ///< truchet snap density   (0 -> 3.8; 2.8 = chunky, 5.2 = fine)
uniform float glowP;    ///< wire glow sharpness    (0 -> 50; 35 = fat, 65 = thin)
uniform float travP;    ///< flight speed multiplier (0 -> 1.0)
uniform int   kSides;   ///< >=2: weave a spinning n-fold image rosette in (0 = off)
uniform float rosetteP; ///< rosette strength       (0 -> 0.22)

/**  2D rotation matrix.
 *
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The rotation matrix.
 **/
mat2 rot( float a )
{
    float c = cos( a ), s = sin( a );
    return mat2( c, -s, s, c );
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

/**  Distance to one truchet wire loop + accumulate its glow into O.
 *
 * @param p      The point (cell coordinates). (in)
 * @param t      The scene's time. (in)
 * @param T      Snap phase. (in)
 * @param snapV  Snaps per turn. (in)
 * @param glowV  Strength of the glow. (in)
 * @param O      Glow accumulator; the loop's glow is added. (in,out)
 *
 * @return
 *   The distance.
 *
 * Returns the distance (used by the raymarcher).
 **/
float wire( vec3 p, float t, float T, float snapV, float glowV, inout vec4 O )
{
    vec3 q = p;
    q.xy += 0.5;
    float d = length( vec2( length( q.xy ) - 0.5, q.z ) ) - 0.01;            // torus
    float ang = floor( ( atan( q.y, q.x ) - T ) * snapV + 0.5 ) / snapV + T; // truchet snap
    q.yx = rot( ang ) * q.yx;
    q.x -= 0.5;
    // (the glow fades in over the first two cells along the ray since 05.12.2026: a wire near the camera was a broad
    // bright band that crossed the edge of the frame within two or three frames as the flight and the spin passed it
    // -- 17-20 tile frames on the catalogue bench with the event piece, 12 with the first cell faded; near things
    // fade, nothing reaches the eye)
    O += ( sin( t + T ) * 0.1 + 0.1 ) * ( 1.0 + cos( t + T * 0.5 + vec4( 0.0, 1.0, 2.0, 0.0 ) ) )
         / ( 0.5 + pow( length( q ) * glowV, 1.3 ) ) * smoothstep( 0.5, 2.0, t );
    return d;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  R = resolution;
    vec2  F = 2.0 * gl_FragCoord.xy - R; // centred pixel coords
    float T = time;
    // Per-activation character (constant during the scene):
    float snapV = ( snapP <= 0.01 ) ? 3.8 : snapP;
    float trav_v = ( travP <= 0.01 ) ? 1.0 : travP;
    // Wire glow width breathes with the slow swell (loudness -> size).
    float glowV = ( ( glowP <= 0.01 ) ? 50.0 : glowP ) * ( 1.0 - 0.12 * audioSwell );
    float trav = ( time + audioAdvance * 3.0 ) * trav_v; // forward travel (jump-free)

    vec4  O = vec4( 0.0 );
    float t = 0.0;
    for ( int i = 0; i < 28; ++i )
    {
        vec3 p = t * normalize( vec3( rot( t * 0.1 ) * F, R.y ) );
        p.zx = rot( T / 4.0 + audioPhase * 0.05 ) * p.zx; // camera spin
        p.zy = rot( T / 3.0 ) * p.zy;
        p.x += trav; // fly forward
        vec3  pf = fract( p ) - 0.5;
        float d1 = wire( pf, t, T, snapV, glowV, O );
        float d2 = wire( vec3( -pf.y, pf.z, pf.x ), t, T, snapV, glowV, O );
        float d3 = wire( -vec3( pf.z, pf.x, pf.y ), t, T, snapV, glowV, O );
        t += min( min( d1, d2 ), d3 );
    }

    vec3 col = O.rgb;
    // (03.12.2026: the drums' gain of the whole frame at 40 % -- the recheck of the catalogue bench)
    col *= 1.0 + 0.12 * audioBeat + 0.08 * audioOnset; // beat glow (half of it since 04.12.2026: the whole frame)

    // Mood grade.
    col *= mix( vec3( 0.70, 0.85, 1.25 ), vec3( 1.30, 1.05, 0.70 ), audioCentroid );
    float lum = dot( col, vec3( 0.299, 0.587, 0.114 ) );
    col = mix( vec3( lum ), col, 0.6 + 0.6 * audioValence );

    // Image-forward: the picture colours the wires + drifts as a faint nebula.
    // The hue additionally sweeps gently once per bar (continuous across the
    // bar wrap because sin(2*pi*0) == sin(2*pi*1)).
    float himg = dot( imgPal( dot( col, vec3( 0.333 ) ) * 6.0
                              + length( gl_FragCoord.xy / resolution - 0.5 ) * 4.0 ),
                      vec3( 0.333 ) );
    col = hueRot( col, ( himg - 0.5 ) * 3.0 + time * 0.05
                           + 0.45 * sin( audioBarPhase * 6.28318 ) );

    // Per-activation: a spinning n-fold kaleidoscopic image rosette woven into
    // the wires (squared -> only its bright parts, keeps the depth).
    if ( kSides >= 2 )
    {
        float ka = time * 0.02 + audioPhase * 0.04;
        vec2  kp = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;
        kp = mat2( cos( ka ), sin( ka ), -sin( ka ), cos( ka ) ) * kp;
        vec3  ros = img( 1.0 - abs( fract( 0.5 * ( kaleido( kp, float( kSides ) ) * 0.8 + 0.5 ) ) * 2.0 - 1.0 ) );
        float ros_w = ( rosetteP <= 0.001 ) ? 0.22 : rosetteP;
        col += ros * ros * ros_w * ( 0.7 + 0.28 * audioLevel ); // (0.6 + 0.4 until 04.12.2026)
    }

    // (the level lifts the whole frame by a fifth, not by half, since 04.12.2026: the fast loudness on the whole
    // picture -- 23 frames of a blinking tile in 22 s on the bench with the event piece)
    col *= 0.95 + 0.2 * audioLevel;

    fragColor = vec4( col, 1.0 );
}
