#version 330 core
/*****************************************************************************\
 *                              LyapunovSpaceBioLoom.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  LYAPUNOV SPACE BIO LOOM: Quasi-periodic Lyapunov exponent fractal space with dynamic sequence switching,
 *  bio-luminescent cellular stability zones, and 3D embossed normal relief.
 *
 *  Audio Reactivity:
 *    audioAdvance -> drives continuous navigation through (A, B) parameter space
 *    audioKick    -> flashes chaotic Lyapunov boundary nodes & stability burst
 *    audioCentroid-> modulates forced sequence order & fine cellular ridges
 *    audioSubBass -> expands cellular basin breathing
 *    audioChromaHue-> rotates the bio-luminescent stability spectrum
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
uniform float zoomP;   ///< Zoom knob, 0..1.
uniform float reliefP; ///< Relief knob, 0..1.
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

/**  Compute Lyapunov exponent for sequence "ABABBA" at parameters (A, B)
 *
 * @param ab  The parameters (A, B). (in)
 * @param t   Phase. (in)
 *
 * @return
 *   The Lyapunov exponent.
 **/
float calcLyapunov( vec2 ab, float t )
{
    // (mirrored at 4: above it the logistic map runs away, and the frame ended there in a plain grey strip)
    ab = 4.0 - abs( 4.0 - ab );
    float a_param = ab.x;
    float b_param = ab.y;
    float x = 0.5;
    float lambda = 0.0;

    // 24 Iterations over 6-step repeating sequence
    for ( int i = 0; i < 24; ++i )
    {
        int   seq_idx = i % 6;
        float r = ( seq_idx == 0 || seq_idx == 2 || seq_idx == 5 ) ? a_param : b_param;

        // Logistic map step: x_{n+1} = r * x_n * (1 - x_n)
        x = r * x * ( 1.0 - x );
        float deriv = abs( r * ( 1.0 - 2.0 * x ) );
        lambda += log( max( 0.001, deriv ) );
    }

    return lambda / 24.0;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution.xy ) / min( resolution.x, resolution.y );

    float spd = ( speedP > 0.01 ) ? speedP : 1.0;
    float zm = ( zoomP > 0.01 ) ? zoomP : 1.0;
    float rel = ( reliefP > 0.01 ) ? reliefP : 1.2;
    float glw = ( glowP > 0.01 ) ? glowP : 1.0;

    float t = time * 0.25 * spd + audioAdvance * 0.20 * spd; // Zeit-Basis:
    // audioAdvance alone stands still in quiet music ("looks like a still picture").

    // Zoom into classic Lyapunov bio-space cusp around (3.8, 3.8)
    vec2 ab_center = vec2( 3.6, 3.6 );
    // Sub-bass magnifies the (A,B) window, so each cellular stability basin
    // swells across more screen area -- the basins breathe, the light doesn't.
    float zoom_level = ( 1.5 + 0.3 * sin( audioSwell * 2.0 ) ) * zm * ( 1.0 + 0.12 * audioSwell );
    vec2  ab = ab_center + uv / zoom_level;

    // Calculate Lyapunov exponent
    float lambda = calcLyapunov( ab, t );

    // 3D Embossed surface normal for plastic depth
    float eps = 0.006;
    float l_x = calcLyapunov( ab + vec2( eps, 0.0 ), t );
    float l_y = calcLyapunov( ab + vec2( 0.0, eps ), t );
    vec3  normal = normalize( vec3( ( l_x - lambda ) * rel, ( l_y - lambda ) * rel, eps * 2.0 ) );

    // Specular lighting
    vec3  light_dir = normalize( vec3( cos( t * 0.5 ), sin( t * 0.5 ), 1.2 ) );
    float diff = max( 0.0, dot( normal, light_dir ) );
    float spec = pow( max( 0.0, dot( normal, normalize( light_dir + vec3( 0, 0, 1 ) ) ) ), 20.0 );

    // Sample texture mapped across Lyapunov coordinates
    vec2 sample_uv = 1.0 - abs( fract( 0.5 * ( ab * 0.5 + 0.5 ) ) * 2.0 - 1.0 );
    vec3 tex_col = img( sample_uv );

    // Color: Stable (lambda < 0) vs Chaotic (lambda > 0)
    vec3 pal_stable = imgPalette( -lambda * 0.3 + 0.2 );
    vec3 pal_chaotic = imgPalette( lambda * 0.5 + 0.7 );

    vec3 base_col = ( lambda < 0.0 ) ? pal_stable : pal_chaotic;
    base_col = mix( base_col, tex_col, 0.35 + 0.15 * audioValence );

    // Lighting and glowing stability boundaries
    float boundary_glow = exp( -abs( lambda ) * ( 20.0 + 10.0 * audioCentroid ) ) * glw;
    base_col = base_col * ( 0.6 + 0.4 * diff ) + vec3( 1.3, 1.2, 1.6 ) * spec * ( 1.0 + 2.0 * audioKick );
    base_col += vec3( 1.4, 1.1, 1.8 ) * boundary_glow * ( 1.0 + 2.5 * audioKick );

    base_col = pow( max( base_col, 0.0 ), vec3( 0.88 ) );
    // The light above white is kept (block L, 16-bit intermediates); an 8-bit target cuts it at 1.
    fragColor = vec4( clamp( base_col, 0.0, 3.0 ), 1.0 );
}
