#version 330 core
/*****************************************************************************\
 *                              CalabiYauManifoldKaleido.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CALABI-YAU MANIFOLD KALEIDO: 2D cross-section through a 6D Calabi-Yau compactification (Quintic Threefold in
 *  CP4) from superstring theory.
 *
 *  Organic multi-curved complex polynomial manifolds folding like a transcendent cosmic lotus with moduli-space
 *  morphing.
 *
 *  Audio Reactivity:
 *    audioAdvance -> drives continuous navigation through Calabi-Yau moduli space psi
 *    audioKick    -> flashes manifold singularity nodes & triggers dimensional burst
 *    audioCentroid-> sharpens complex polynomial curve contours & string tension
 *    audioSubBass -> expands compactification breathing volume
 *    audioChromaHue-> rotates the superstring vacuum spectrum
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
uniform float speedP;  ///< Speed knob, 0..1.
uniform float moduliP; ///< Moduli knob, 0.7..1.5.
uniform float petalsP; ///< Petals knob, 4..8.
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

/**  Complex power helper: z^n
 *
 * @param z  The complex number. (in)
 * @param n  The exponent. (in)
 *
 * @return
 *   z^n.
 **/
vec2 cPow( vec2 z, float n )
{
    float r = length( z );
    float a = atan( z.y, z.x );
    return vec2( cos( a * n ), sin( a * n ) ) * pow( r, n );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution.xy ) / min( resolution.x, resolution.y );

    float spd = ( speedP > 0.01 ) ? speedP : 1.0;
    float psi_mod = ( moduliP > 0.01 ) ? moduliP : 1.0;
    float n_petals = ( petalsP > 1.0 ) ? floor( petalsP + 0.5 ) : 5.0; // whole, or one petal is cut off
    float glw = ( glowP > 0.01 ) ? glowP : 1.0;

    float t = time * 0.30 * spd + audioAdvance * 0.24 * spd; // Zeit-Basis:
    // (03.12.2026: the frame follows the slow swell, V7d)
    // audioAdvance alone stands still in quiet music ("looks like a still picture").

    // Moduli space deformation parameter psi
    float psi = ( 0.85 + 0.4 * sin( t * 0.35 ) + 0.2 * audioSwell ) * psi_mod;

    // 5-Fold / multi-fold symmetry fold in complex plane
    float a = atan( uv.y, uv.x );
    float r = length( uv ) * ( 2.2 + 0.3 * sin( audioSwell * 2.0 ) );
    float seg = 6.2831853 / n_petals;
    a = mod( a + seg * 0.5, seg ) - seg * 0.5;
    a = abs( a );
    vec2 z = vec2( cos( a ), sin( a ) ) * r;

    // Calabi-Yau quintic polynomial evaluation: z1^5 + z2^5 - 5*psi*z1*z2 = 0
    vec2 z5 = cPow( z, 5.0 );
    vec2 term_inter = z * psi * 2.5;
    vec2 f_val = z5 - term_inter + vec2( cos( t * 0.5 ), sin( t * 0.5 ) ) * 0.3;

    // Sub-bass inflates the compactification radius itself, so the whole
    // manifold shell breathes outward rather than merely getting brighter.
    float d_manifold = abs( length( f_val ) - 0.7 * ( 1.0 + 0.4 * audioSubBass ) );

    // Glowing string manifold contour bands
    float string_glow = exp( -d_manifold * ( 12.0 + 8.0 * audioCentroid ) ) * glw;

    // Multi-scale string vibrations
    float string_vib = sin( length( z5 ) * 8.0 - t * 4.0 );
    float node_flash = smoothstep( 0.85, 1.0, abs( string_vib ) ) * ( 1.0 + 2.5 * audioKick );

    // Sample distorted background texture
    vec2 sample_uv = 1.0 - abs( fract( 0.5 * ( z * 0.3 + f_val * 0.1 + 0.5 ) ) * 2.0 - 1.0 ); // there and back: no edge
    vec3 tex_col = img( sample_uv );

    // Superstring spectrum palette
    vec3 pal_a = imgPalette( d_manifold * 0.2 + t * 0.05 );
    vec3 pal_b = imgPalette( d_manifold * 0.2 + 0.5 );
    vec3 col = mix( pal_a, pal_b, 0.5 + 0.5 * sin( a * n_petals ) );

    col = mix( col, tex_col, 0.35 + 0.15 * audioValence );

    // Add glowing string filaments and kick node flashes
    vec3 string_tint = vec3( 1.3, 1.1, 1.8 ) * string_glow * ( 1.0 + 2.5 * audioKick );
    col += string_tint + vec3( 1.5, 1.4, 1.9 ) * node_flash * 0.6;

    // Center compactification singularity flare
    float center_bloom = exp( -r * 4.0 ) * ( 0.8 + 1.5 * audioKick );
    col += imgPalette( 0.85 ) * center_bloom;

    col = pow( max( col, 0.0 ), vec3( 0.88 ) );
    // Highlights x0.8 before the clamp (17.10.2026): 8 % of the frame was bright, colourless and flat -- values
    // above 1 clipped to one plateau, which the soft knee and the auto exposure turned into a flat grey.  The
    // auto exposure lifts the frame back; the highlights keep their gradation.
    const float HiK = 0.8;
    fragColor = vec4( clamp( col * HiK, 0.0, 1.0 ), 1.0 );
}
