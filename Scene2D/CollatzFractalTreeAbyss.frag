#version 330 core
/*****************************************************************************\
 *                              CollatzFractalTreeAbyss.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  COLLATZ FRACTAL TREE ABYSS: Analytic complex continuation of the Collatz (3n+1) map f(z) = (1 + 4z -
 *  (1+2z)cos(pi*z))/4.
 *
 *  Infinite fractal spires, needle feathers, and high-voltage spiky branching forests.
 *
 *  Audio Reactivity:
 *    audioAdvance -> drives continuous complex plane zoom & spire navigation
 *    audioKick    -> flashes Collatz parity branch singularity nodes
 *    audioCentroid-> sharpens transcendental cosine needle oscillations
 *    audioBassSlow   -> expands branch needle thickness breathing
 *    audioChromaHue-> rotates the spiky needle forest spectrum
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
uniform float sceneAdvance;   ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float sceneTime;      ///< Seconds since this scene was activated.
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
uniform float speedP;  ///< Speed knob, 0..1.
uniform float zoomP;   ///< Zoom knob, 0..1.
uniform float needleP; ///< Needle knob, 0.7..1.4.
uniform float glowP;   ///< Glow / afterglow knob, 0..1.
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
/**  Complex cosine.
 *
 * @param z  The complex argument. (in)
 *
 * @return
 *   cos z.
 **/
vec2 cCos( vec2 z )
{
    return vec2( cos( z.x ) * cosh( z.y ), -sin( z.x ) * sinh( z.y ) );
}

/**  Complex analytic Collatz map: f(z) = (1 + 4z - (1 + 2z)*cos(pi*z)) / 4
 *
 * @param z  The complex number. (in)
 *
 * @return
 *   f(z).
 **/
vec2 collatzMap( vec2 z )
{
    float pi = 3.14159265;
    vec2  pi_z = z * pi;
    vec2  cos_pi_z = cCos( pi_z );
    vec2  term1 = vec2( 1.0, 0.0 ) + 4.0 * z;
    vec2  term2 = cMul( vec2( 1.0, 0.0 ) + 2.0 * z, cos_pi_z );
    return ( term1 - term2 ) * 0.25;
}

// Its flight runs on the scene clocks (sceneTime, sceneAdvance): on `time` and `audioAdvance`, counted since the
// program started, a run with the clocks a day ahead found it collapsed (17.10.2026).
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution.xy ) / min( resolution.x, resolution.y );

    float spd = ( speedP > 0.01 ) ? speedP : 1.0;
    float zm = ( zoomP > 0.01 ) ? zoomP : 1.0;
    float ndl = ( needleP > 0.01 ) ? needleP : 1.0;
    float glw = ( glowP > 0.01 ) ? glowP : 1.0;

    float t = sceneTime * 0.150 * spd + sceneAdvance * 0.150 * spd;
    // Time base + music push: audioAdvance ALONE stands still in quiet
    // music (the reported "looks like a still picture" class).

    // Zoom into Collatz fractal spire boundary. The old base multiplier
    // (2.2) kept |z| under ~0.4 at screen edges even at zoomProg=0 -- well
    // inside this map's basin of convergence, so almost every pixel just
    // spirals toward a fixed point without ever crossing r2>64. iter_count
    // then hits the "never escaped" fallback (=24) for nearly the whole
    // frame, and only the weak trap term was left to vary the flat wash.
    // A smaller base multiplier widens the visible |z| range enough to
    // actually reach the escape boundary.
    // exp(mod(t * 0.6, 5.0)) snapped from e^5 (148x) back to e^0 every ~8.3 s
    // -- a hard cut. A raised cosine over the same period dives in and eases
    // back out instead: continuous in value AND velocity (the derivative
    // vanishes at both turns), so no seam anywhere.
    float cyc = fract( t * 0.6 / 5.0 );
    float zc = 0.5 - 0.5 * cos( 6.2831853 * cyc ); // 0..1..0
    float zoom_level = exp( zc * 5.0 ) * ( 0.55 * zm );
    vec2  z = uv / zoom_level;

    // Translation along the real axis, at the old 0.2 on average but fast when the view is wide and at rest when it is
    // deep: its rate is (2/3)( 1 + cos )^2 of the dive's phase.  At 0.2 throughout the view crossed two or three
    // frame widths a second at 80 times the zoom, the tree ran out of the frame, and the frame stood a plain grey
    // between its branches -- 15 flat frames and 4 jumps on the catalogue bench, 03.12.2026.
    float pan = t * 0.6 / 5.0 + 0.21220659 * sin( 6.2831853 * cyc ) + 0.026525824 * sin( 12.5663706 * cyc );
    z.x += pan * 1.6666667;

    float iter_count = 0.0;
    // The interior is the points that never escaped, said by a flag: it was iter_count >= 23.5 with the fallback
    // count 24.0, the modulation moved that constant (+-20 %), and the whole interior -- the abyss's colour and the
    // needles held back in it -- switched in one frame when it crossed 23.5 (the recheck of the catalogue bench,
    // 03.12.2026).
    bool  escaped = false;
    float trap = 1e5;

    for ( int i = 0; i < 24; ++i )
    {
        z = collatzMap( z );

        float r2 = dot( z, z );
        trap = min( trap, abs( z.y ) + abs( sin( z.x * 3.14159 ) ) );

        if ( r2 > 64.0 )
        {
            // Smooth (fractional) escape count: the integer count painted a
            // hard concentric stripe per iteration on every exterior shell.
            iter_count = float( i ) - log2( max( 1.0, log2( r2 ) / 6.0 ) );
            escaped = true;
            break;
        }
    }

    if ( !escaped )
        iter_count = 24.0;

    // Sample texture on chaotic coordinate
    vec2 sample_uv = 1.0 - abs( fract( 0.5 * ( z * 0.25 + 0.5 ) ) * 2.0 - 1.0 );
    vec3 tex_col = img( sample_uv );

    // Glowing spiky needle lines. Deep interior points (the ones that never
    // escape, iter_count==24) also tend to spiral toward the real axis where
    // trap approaches 0 -- the same near-zero trap this glow was meant to
    // reserve for actual boundary needles -- so exp(-trap*K) saturates to
    // ~1 across the ENTIRE non-escaping interior, not just its filigree
    // edge, and flooded the whole centre with full-strength white tint.
    // Sub-bass divides the falloff constant rather than adding light: a smaller
    // exponent widens the trap band each needle occupies, so the filigree
    // breathes THICKER on drones without raising its peak brightness.
    float needle_glow = exp( -trap * ( 20.0 + 10.0 * audioCentroid ) * ndl / ( 1.0 + 0.45 * audioBassSlow ) ) * glw;
    if ( !escaped )
        needle_glow *= 0.15;
    // The interior was one flat colour field (iter_count pinned at 24 makes
    // the palette constant).  Carve concentric potential bands out of the
    // orbit trap so the abyss reads as DEPTH instead of a blob.
    float abyss_band = 1.0;
    if ( !escaped )
        abyss_band = 0.13
                     + 0.55
                           * pow( 0.5 + 0.5 * sin( length( z ) * 7.0 + trap * 30.0 - t * 1.6 + audioPhase * 0.25 ),
                                  2.0 );

    // Palette mixing
    // Slow palette sweep, no per-iteration sin flip -- both were stripe
    // factories on top of the integer count.
    vec3 pal_a = imgPalette( iter_count * 0.03 + trap * 0.12 );
    vec3 pal_b = imgPalette( iter_count * 0.03 + 0.5 );
    vec3 col = mix( pal_a, pal_b, 0.5 + 0.5 * sin( iter_count * 0.25 + t ) );

    col = mix( col, tex_col, 0.35 + 0.15 * audioValence );
    col *= abyss_band;

    // Add glowing spiky tree needles and kick flash
    // (03.12.2026: the drums' light at 40 %, the catalogue bench counted it as flicker or a jump)
    vec3 needle_tint = vec3( 1.2, 1.4, 1.8 ) * needle_glow * ( 1.0 + 1.0 * audioKick );
    col += needle_tint;

    col = pow( max( col, 0.0 ), vec3( 0.88 ) );
    vec3 cat_tone = clamp( col, 0.0, 1.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( cat_tone, 1.0 );
}
