#version 330 core
/*****************************************************************************\
 *                              RiemannSphereInfinityFlight.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  RIEMANN SPHERE INFINITY FLIGHT: Stereographic conformal flight on the Riemann number sphere (S^2).
 *
 *  Dynamic continuous plunge from zero (South Pole) to infinity (North Pole) via Möbius automorphisms f(z) =
 *  (az+b)/(cz+d).
 *
 *  Audio Reactivity:
 *    audioAdvance -> drives continuous conformal flight pole trajectory
 *    audioKick    -> flashes polar singularities & spacetime expansion burst
 *    audioCentroid-> modulates stereographic grid resolution & latitude rings
 *    audioSubBass -> expands spherical metric curvature breathing
 *    audioChromaHue-> rotates the global conformal rainbow spectrum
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
uniform float audioBassSlow;  ///< The low band over about a second, 0..1: geometry may follow it (rule V7d).
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioMid;       ///< Mid band level, 0..1.
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioFlux;      ///< Spectral flux (how fast the spectrum changes), 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

// Per-activation variety
uniform float speedP; ///< Speed knob, 0..1.
uniform float warpP;  ///< Warp knob, 0.7..1.5.
uniform float gridP;  ///< Grid knob, 0..1.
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

/**  Complex arithmetic helpers
 *
 * @param a  One complex number. (in)
 * @param b  The other. (in)
 *
 * @return
 *   The product a b.
 **/
vec2 cMul( vec2 a, vec2 b )
{
    return vec2( a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x );
}
/**  Complex division
 *
 * @param a  The numerator. (in)
 * @param b  The denominator. (in)
 *
 * @return
 *   The quotient a / b.
 **/
vec2 cDiv( vec2 a, vec2 b )
{
    return vec2( dot( a, b ), a.y * b.x - a.x * b.y ) / max( 1e-6, dot( b, b ) );
}

/**  Inverse stereographic projection: maps complex plane z to 3D unit sphere point (X, Y, Z)
 *
 * @param z  The complex number. (in)
 *
 * @return
 *   The point on the unit sphere.
 **/
vec3 inverseStereographic( vec2 z )
{
    float r2 = dot( z, z );
    return vec3( 2.0 * z.x, 2.0 * z.y, r2 - 1.0 ) / ( r2 + 1.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution.xy ) / min( resolution.x, resolution.y );

    float spd = ( speedP > 0.01 ) ? speedP : 1.0;
    float wrp = ( warpP > 0.01 ) ? warpP : 1.0;
    float glw = ( glowP > 0.01 ) ? glowP : 1.0;

    float t = time * 0.180 * spd + audioAdvance * 0.180 * spd;
    // Time base + music push: audioAdvance ALONE stands still in quiet
    // music (the reported "looks like a still picture" class).

    // Logarithmic scale plunge along imaginary/real axes
    vec2 z = uv * ( 1.8 + 0.3 * sin( audioSwell * 2.0 ) );

    // Dynamic Möbius automorphism coefficients: f(z) = (az + b) / (cz + d)
    vec2 a_mob = vec2( cos( t * 0.4 ), sin( t * 0.4 ) );
    // (the Moebius map of the whole frame on the slow low band: on the sub-bass the frame warped with every note --
    // rule V7d; four jumps on the catalogue bench with the event piece, 04.12.2026)
    vec2 b_mob = vec2( sin( t * 0.5 ), cos( t * 0.3 ) ) * ( 0.6 + 0.4 * audioBassSlow ) * wrp;
    vec2 c_mob = vec2( cos( t * 0.35 ), -sin( t * 0.45 ) ) * 0.5;
    vec2 d_mob = vec2( 1.0, 0.0 );

    vec2 num = cMul( a_mob, z ) + b_mob;
    vec2 den = cMul( c_mob, z ) + d_mob;
    vec2 w = cDiv( num, den );

    // Map transformed complex plane to 3D Riemann Sphere
    vec3 sphere_pt = inverseStereographic( w );

    // Spherical coordinates: latitude theta, longitude phi
    float theta = acos( clamp( sphere_pt.z, -1.0, 1.0 ) ); // 0 = North Pole, pi = South Pole
    float phi = atan( sphere_pt.y, sphere_pt.x );

    // Glowing coordinate grid lines (meridians and parallels). Brightness
    // multiplies only the phi/theta wave numbers -- both are bounded angles,
    // so a finer grid stays a pure spatial refinement and never touches the
    // t-driven drift phase added next to them.
    float grid_res = 1.0 + 0.6 * audioSwell; // (on the centroid until 04.12.2026: the grid rescaled from frame to
                                             // frame)
    // (24 meridians or 38, the swell fading the finer ones in: a number in between does not close round the sphere)
    float meridians = mix( smoothstep( 0.88, 1.0, abs( sin( phi * 12.0 + t * 2.0 ) ) ),
                           smoothstep( 0.88, 1.0, abs( sin( phi * 19.0 + t * 2.0 ) ) ), clamp( audioSwell, 0.0, 1.0 ) );
    float parallels = abs( sin( theta * 16.0 * grid_res - t * 3.0 ) );
    float grid = min( meridians, smoothstep( 0.88, 1.0, parallels ) );

    // Sample texture in spherical Mercator projection
    // (there and back round the sphere: the photo's edges would meet in a line)
    vec2 sample_uv = vec2( abs( phi ) / 3.14159265, theta / 3.14159265 );
    vec3 tex_col = img( sample_uv );

    // Conformal palette coloring
    vec3 pal_a = imgPalette( theta / 3.14159265 + t * 0.05 );
    vec3 pal_b = imgPalette( phi / 6.2831853 + 0.5 );
    vec3 col = mix( pal_a, pal_b, 0.5 + 0.5 * sin( theta * 4.0 + phi * 2.0 ) );

    col = mix( col, tex_col, 0.4 + 0.15 * audioValence );

    // Glowing coordinate lines and singular pole flashes
    float pole_glow = ( exp( -theta * 6.0 ) + exp( -( 3.14159265 - theta ) * 6.0 ) )
                      * ( 1.0 + 0.4 * audioKick ); // (04.12.2026: the drums' light at 40 % of the rest -- the poles on
                                                   // the catalogue bench with the event piece)
    col += vec3( 1.3, 1.1, 1.7 ) * grid * glw * ( 0.9 + 0.4 * audioLevel ); // (1.5 times the level until 04.12.2026)
    col += imgPalette( 0.85 ) * pole_glow;

    col = pow( max( col, 0.0 ), vec3( 0.88 ) );
    fragColor = vec4( clamp( col, 0.0, 1.0 ), 1.0 );
}
