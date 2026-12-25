#version 330 core
/*****************************************************************************\
 *                              InfinitePsychedelicDrosteVortex.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  INFINITE PSYCHEDELIC DROSTE VORTEX: Dual counter-rotating logarithmic Droste spiral infinite zoom with seamless
 *  multi-octave blending, conformal Möbius twist, and deep inward/outward recursive photo reflections.
 *
 *  Audio Reactivity:
 *    audioAdvance -> drives continuous infinite logarithmic zoom progression
 *    audioKick    -> flashes spiral octave transition boundaries & ripple burst
 *    audioCentroid-> modulates Droste spiral twist angle (alpha)
 *    audioSubBass -> expands spiral vortex breathing
 *    audioChromaHue-> rotates the chromatic spiral palette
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
uniform float speedP;       ///< Speed knob, 0..1.
uniform float spiralTwistP; ///< Spiral twist knob, 0.7..1.5.
uniform float octavesP;     ///< Octaves knob, 0.8..1.4.
uniform float glowP;        ///< Glow / afterglow knob, 0..1.
uniform float hueP;         ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  Weight that closes atan's cut: 0 over most of the circle, 1 at a = pi (see main()).
 *
 * @param a  The angle, -pi..pi. (in)
 *
 * @return
 *   The weight, 0..1.
 **/
float seamW( float a )
{
    return smoothstep( 2.5, 3.14159265, a );
}

/**  The vortex at an angle: everything main() draws after the angle is known.
 *
 * @param a     The angle (atan), or that angle minus a turn near the cut. (in)
 * @param uv    As in main(). (in)
 * @param r     As in main(). (in)
 * @param spd   As in main(). (in)
 * @param twst  As in main(). (in)
 * @param glw   As in main(). (in)
 * @param t     As in main(). (in)
 *
 * @return
 *   The colour before main()'s finish.
 **/
vec3 vortexAt( float a, vec2 uv, float r, float spd, float twst, float glw, float t )
{

    // Logarithmic conformal Droste mapping: w = ln(r) + i * theta
    float ln_r = log( r );

    // Spiral twist angle alpha modulated by audio
    float alpha = ( 0.75 + 0.25 * sin( t * 0.3 ) + 0.2 * audioCentroid ) * twst;

    // Dual spiral stream parameters: stream 1 (zooming in), stream 2 (zooming out)
    float zoom_phase1 = mod( ln_r * 0.5 - t * 0.6 + a * alpha * 0.159155, 1.0 );
    float zoom_phase2 = mod( -ln_r * 0.5 - t * 0.4 - a * alpha * 0.159155, 1.0 );

    // Multi-octave blending for seamless infinite zoom
    vec3  col_acc = vec3( 0.0 );
    float weight_acc = 0.0;
    // (03.12.2026: the frame follows the slow swell, V7d)

    // Sub-bass swells the radius of the recursive sample ring, so the whole
    // vortex breathes wider on drones while the zoom phase stays untouched.
    float vortex_scale = 0.35 * ( 1.0 + 0.32 * audioSwell );

    for ( int k = -1; k <= 1; ++k )
    {
        float f1 = zoom_phase1 + float( k );
        float w1 = exp( -4.0 * ( f1 - 0.5 ) * ( f1 - 0.5 ) );

        // Coordinate in exponential spiral space
        float rad1 = exp( f1 * 2.0 );
        float ang1 = a + f1 * alpha * 6.2831853 + t * 0.2;
        vec2  uv1 = vec2( 0.5 ) + vec2( cos( ang1 ), sin( ang1 ) ) * rad1 * vortex_scale;

        vec3 sample1 = img( 1.0 - abs( fract( 0.5 * ( uv1 ) ) * 2.0 - 1.0 ) );
        vec3 pal1 = imgPalette( f1 * 0.3 + a / 6.2831853 );
        col_acc += mix( sample1, pal1, 0.4 ) * w1;
        weight_acc += w1;

        // Counter-stream
        float f2 = zoom_phase2 + float( k );
        float w2 = exp( -4.0 * ( f2 - 0.5 ) * ( f2 - 0.5 ) ) * 0.6;
        float rad2 = exp( f2 * 2.0 );
        float ang2 = -a - f2 * alpha * 6.2831853 - t * 0.15;
        vec2  uv2 = vec2( 0.5 ) + vec2( cos( ang2 ), sin( ang2 ) ) * rad2 * vortex_scale;

        vec3 sample2 = img( 1.0 - abs( fract( 0.5 * ( uv2 ) ) * 2.0 - 1.0 ) );
        vec3 pal2 = imgPalette( f2 * 0.3 + 0.5 - a / 6.2831853 );
        col_acc += mix( sample2, pal2, 0.4 ) * w2;
        weight_acc += w2;
    }

    vec3 final_col = col_acc / max( 0.001, weight_acc );

    // Glowing spiral branch ribs
    float spiral_rib = abs( sin( ln_r * 6.0 - a * 4.0 * alpha + t * 4.0 ) );
    float rib_glow = smoothstep( 0.85, 1.0, spiral_rib ) * glw * ( 1.0 + 2.5 * audioKick );
    final_col += vec3( 1.3, 1.1, 1.7 ) * rib_glow * 0.6;

    // Center singularity flash
    float center_bloom = exp( -r * 8.0 ) * ( 1.0 + 2.0 * audioKick );
    final_col += imgPalette( 0.8 ) * center_bloom;

    return final_col;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution.xy ) / min( resolution.x, resolution.y );

    float spd = ( speedP > 0.01 ) ? speedP : 1.0;
    float twst = ( spiralTwistP > 0.01 ) ? spiralTwistP : 1.0;
    float glw = ( glowP > 0.01 ) ? glowP : 1.0;

    float t = time * 0.210 * spd + audioAdvance * 0.210 * spd;
    // Time base + music push: audioAdvance ALONE stands still in quiet
    // music (the reported "looks like a still picture" class).

    float r = max( 1e-5, length( uv ) );
    // atan's branch cut = the visible Droste seam. atan(y,x) puts it on
    // the LEFT half-axis (mid-screen); this argument order puts it at the
    // BOTTOM, where the eye forgives it. (Fully removing it would need
    // integer-quantised twist alpha -- the classic Escher condition --
    // which would kill the continuous audio modulation of the spiral.)
    float a = atan( -uv.x, uv.y );

    // The cut closed (17.10.2026): the spiral's twist glides with the music, so it cannot be a whole number of
    // turns, and its pattern does not meet itself where atan jumps (the bottom half axis).  Just before the jump
    // the vortex is mixed into the same vortex a turn back, which is what the other side shows.
    vec3  final_col = vortexAt( a, uv, r, spd, twst, glw, t );
    float seam_w = seamW( a );
    if ( seam_w > 0.0 )
        final_col = mix( final_col, vortexAt( a - 6.2831853, uv, r, spd, twst, glw, t ), seam_w );

    final_col = pow( max( final_col, 0.0 ), vec3( 0.86 ) );
    // Highlights x0.6 before the clamp (17.10.2026): 22 % of the frame was bright, colourless and flat -- values
    // above 1 clipped to one plateau, which the soft knee and the auto exposure turned into a flat grey.  The
    // auto exposure lifts the frame back; the highlights keep their gradation.
    const float HiK = 0.6;
    fragColor = vec4( clamp( final_col * HiK, 0.0, 1.0 ), 1.0 );
}
