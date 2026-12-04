#version 330 core
/*****************************************************************************\
 *                              KerrSchildWarpSheet.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TRANSITION KERR SCHILD WARP SHEET: Exact Kerr-Schild spacetime metric transition.
 *
 *  Spacetime geometry deforms continuously along null vector congruences (g_ab = eta_ab + 2 H k_a k_b), stretching
 *  and shearing light rays to bridge the scenes.
 *
 *    interpolation -> sweeps Kerr-Schild gravitational profile scalar H(r)
 *    audioKick     -> flashes null geodesic caustic focus lines
 *
 *  Per-activation variety:
 *    warpP  float Kerr-Schild metric scalar scale  (0.5..2.2)
 *    nullP  float null vector k_a shear direction  (0.5..2.0)
 *    speedP float animation speed multiplier       (0.5..2.0)
 *    hueP   float spacetime caustic hue offset     (0..6.28)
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
uniform float audioSwell;     ///< slow loudness swell: the only envelope allowed to shape geometry
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioCentroid;  ///< Spectral centroid (brightness of the sound), 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioSubBass;   ///< Sub-bass band level, 0..1.
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioMid;       ///< Mid band level, 0..1.
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioFlux;      ///< Spectral flux (how fast the spectrum changes), 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

uniform float warpP;  ///< Warp knob: Kerr-Schild metric scalar scale, 0.5..2.2.
uniform float nullP;  ///< Null knob: null vector k_a shear direction, 0.5..2.
uniform float speedP; ///< Speed knob, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

/**  Rotates a colour's hue by an angle (about the grey axis).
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

/**  2D rotation matrix.
 *
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The rotation matrix.
 **/
mat2 rot2D( float a )
{
    float c = cos( a ), s = sin( a );
    return mat2( c, -s, s, c );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float wrp = ( warpP > 0.0 ) ? warpP : 1.0;
    float nll = ( nullP > 0.0 ) ? nullP : 1.0;
    float spd = ( speedP > 0.0 ) ? speedP : 1.0;
    float hue = ( hueP > 0.0 ) ? hueP : 0.0;

    vec2 uv = gl_FragCoord.xy / resolution.xy;
    vec2 p = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;

    float t = time * 0.0091 * spd; // clock rate measured down to about 1.2/255 of change per frame (PresetEditor
                                   // --transprofile); it spun many times that and read as frantic
    float t_prog = clamp( interpolation, 0.0, 1.0 );
    // (squared since 04.12.2026: it rises from the ends with no slope.  As sin() it was steepest exactly at the
    // ends, and what it gates set off at its full pace in the first frame of the fade -- the bench with the
    // event piece and PresetEditor --transcheck just inside the ends)
    float mid_transition = sin( t_prog * 3.14159265 );
    mid_transition *= mid_transition;

    float r = length( p );
    float theta = atan( p.y, p.x );

    // Kerr-Schild scalar H(r) = M r^3 / (r^4 + a^2 z^2)
    float H = ( 0.2 * wrp ) / max( r * r + 0.04, 0.01 ) * mid_transition;

    // Null vector congruence k_a
    float k_angle = theta + t * 0.5 * nll;
    vec2  k_vec = vec2( cos( k_angle ), sin( k_angle ) );

    // Kerr-Schild coordinate geodesic displacement
    vec2 metric_disp = 2.0 * H * dot( p, k_vec ) * k_vec * 1.35; // constant: this amplitude is wrapped by fract(), so
                                                                 // any envelope reshuffled the frame (speed
                                                                 // pass 14.09.2026)

    vec4 c1 = texture( tex1, fract( uv + metric_disp ) );
    vec4 c0 = texture( tex0, fract( uv - metric_disp ) );

    vec4 col = mix( c1, c0, t_prog );

    // Spacetime null geodesic caustic lines
    float caustic = exp( -abs( sin( k_angle * 6.0 - r * 15.0 ) ) * 12.0 ) * mid_transition;
    col.rgb += caustic * vec3( 0.3, 0.85, 1.0 ) * ( 1.4 + audioKick * 0.56 );

    // (the key's hue through sin() since 04.12.2026: unwrapped it grows by a turn with every round of the circle
    // of fifths, and times the envelope it spun the colours through the fade the more, the longer the show ran)
    if ( audioChromaHue != 0.0 )
        col.rgb = hueRot( col.rgb, sin( audioChromaHue ) * mid_transition );
    if ( hue > 0.001 )
        col.rgb = hueRot( col.rgb, hue * mid_transition );

    fragColor = col;
}
