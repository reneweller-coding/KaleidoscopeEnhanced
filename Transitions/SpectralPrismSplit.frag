#version 330 core
/*****************************************************************************\
 *                              SpectralPrismSplit.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TRANSITION SPECTRAL PRISM SPLIT: Optical prism dispersion transition.
 *
 *  The image splits into red, green, and blue spectral sub-images that disperse across the screen with chromatic
 *  aberration and recombine smoothly into the incoming scene.
 *
 *    interpolation -> sweeps dispersion angle & channel separation
 *    audioKick     -> flashes spectral rainbow flare streaks
 *    audioSwell    -> widens chromatic channel separation distance
 *
 *  Per-activation variety:
 *    prismP float dispersion intensity & separation width (0.5..2.2)
 *    splitP float split angle direction multiplier        (0.5..2.0)
 *    speedP float animation speed                         (0.5..2.0)
 *    hueP   float spectral hue offset                     (0..6.28)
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

uniform float prismP; ///< Prism knob: dispersion intensity & separation width (0.5..2.2).
uniform float splitP; ///< Split knob: split angle direction multiplier, 0.5..2.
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
    float prs = ( prismP > 0.0 ) ? prismP : 1.0;
    float spl = ( splitP > 0.0 ) ? splitP : 1.0;
    float spd = ( speedP > 0.0 ) ? speedP : 1.0;
    float hue = ( hueP > 0.0 ) ? hueP : 0.0;

    vec2 uv = gl_FragCoord.xy / resolution.xy;
    vec2 p = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;

    float t = time * 0.0462 * spd; // clock rate measured down to about 1.2/255 of change per frame (PresetEditor
                                   // --transprofile); it spun many times that and read as frantic
    float t_prog = clamp( interpolation, 0.0, 1.0 );
    // (squared since 04.12.2026: it rises from the ends with no slope.  As sin() it was steepest exactly at the
    // ends, and what it gates set off at its full pace in the first frame of the fade -- the bench with the
    // event piece and PresetEditor --transcheck just inside the ends)
    float mid_transition = sin( t_prog * 3.14159265 );
    mid_transition *= mid_transition;

    // Dispersion vector
    vec2  disp_dir = vec2( cos( t * 0.5 * spl ), sin( t * 0.5 * spl ) );
    float disp_mag = mid_transition * 0.06 * prs * ( 1.0 + audioSwell * 0.8 );

    vec2 uv_r = uv - disp_dir * disp_mag;
    vec2 uv_g = uv;
    vec2 uv_b = uv + disp_dir * disp_mag;

    // Sample RGB channels separately for tex1 and tex0
    float r1 = texture( tex1, fract( uv_r ) ).r;
    float g1 = texture( tex1, fract( uv_g ) ).g;
    float b1 = texture( tex1, fract( uv_b ) ).b;
    vec3  c1 = vec3( r1, g1, b1 );

    float r0 = texture( tex0, fract( uv_r ) ).r;
    float g0 = texture( tex0, fract( uv_g ) ).g;
    float b0 = texture( tex0, fract( uv_b ) ).b;
    vec3  c0 = vec3( r0, g0, b0 );

    vec3 col = mix( c1, c0, t_prog );

    // Spectral rainbow flare lines
    float spectral_streak = pow( max( 0.0, sin( dot( p, disp_dir ) * 40.0 - t * 4.0 ) ), 6.0 ) * mid_transition;
    vec3  rainbow = 0.5 + 0.5 * cos( vec3( 0.0, 2.0, 4.0 ) + dot( p, disp_dir ) * 10.0 + audioPhase );
    col += spectral_streak * rainbow * ( 1.5 + audioKick * 0.6 );

    // (the key's hue through sin() since 04.12.2026: unwrapped it grows by a turn with every round of the circle
    // of fifths, and times the envelope it spun the colours through the fade the more, the longer the show ran)
    if ( audioChromaHue != 0.0 )
        col = hueRot( col, sin( audioChromaHue ) * mid_transition );
    if ( hue > 0.001 )
        col = hueRot( col, hue * mid_transition );

    fragColor = vec4( col, 1.0 );
}
