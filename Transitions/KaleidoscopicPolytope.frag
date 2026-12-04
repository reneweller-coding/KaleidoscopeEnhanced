#version 330 core
/*****************************************************************************\
 *                              KaleidoscopicPolytope.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TRANSITION KALEIDOSCOPIC POLYTOPE: Coxeter reflection group 4D polytope transition.
 *
 *  Multiple hyper-plane reflection mirrors fold and unfurl space across regular Coxeter symmetry facets,
 *  tessellating and transitioning between scenes.
 *
 *    interpolation -> sweeps kaleidoscopic fold angle & facet recursion
 *    audioKick     -> flashes mirror facet intersection reflection planes
 *
 *  Per-activation variety:
 *    mirrorP float reflection symmetry folding order   (0.5..2.2)
 *    foldP   float facet fold depth & displacement    (0.5..2.0)
 *    speedP  float animation speed multiplier         (0.5..2.0)
 *    hueP    float kaleidoscopic facet hue offset     (0..6.28)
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

uniform float mirrorP; ///< Mirror knob: reflection symmetry folding order, 0.5..2.2.
uniform float foldP;   ///< Fold knob, 0..1.
uniform float speedP;  ///< Speed knob, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    float mir = ( mirrorP > 0.0 ) ? mirrorP : 1.0;
    float fld = ( foldP > 0.0 ) ? foldP : 1.0;
    float spd = ( speedP > 0.0 ) ? speedP : 1.0;
    float hue = ( hueP > 0.0 ) ? hueP : 0.0;

    vec2 uv = gl_FragCoord.xy / resolution.xy;
    vec2 p = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;

    float t = time * 0.0295 * spd; // clock rate measured down to about 1.2/255 of change per frame (PresetEditor
                                   // --transprofile); it spun many times that and read as frantic
    float t_prog = clamp( interpolation, 0.0, 1.0 );
    // (squared since 04.12.2026: it rises from the ends with no slope.  As sin() it was steepest exactly at the
    // ends, and what it gates set off at its full pace in the first frame of the fade -- the bench with the
    // event piece and PresetEditor --transcheck just inside the ends)
    float mid_transition = sin( t_prog * 3.14159265 );
    mid_transition *= mid_transition;

    // Coxeter folding planes
    vec2  q = p;
    float mirror_dist = 1.0;

    float fold_angle = ( t_prog * 1.5707963 + t * 0.2 ) * mir;

    // The Coxeter breathing radius (the fold offset) follows the progress only:
    // folded four times, any envelope on it re-laid the whole mirror.  The
    // offset already carries mid_transition, so it collapses to exactly 0 at
    // both fade endpoints, where warp_uv is blended out by mid_transition too.
    float breathe = 0.25 * fld * mid_transition * 1.35; // constant: this amplitude is wrapped by fract(), so any
                                                        // envelope reshuffled the frame (speed pass 14.09.2026)

    for ( int i = 0; i < 4; ++i )
    {
        q = abs( q ) - breathe;
        q = rot2D( fold_angle ) * q;
        mirror_dist = min( mirror_dist, min( abs( q.x ), abs( q.y ) ) );
    }

    vec2 warp_uv = ( q * resolution.y + 0.5 * resolution ) / resolution;

    vec4 c1 = texture( tex1, fract( mix( uv, warp_uv, mid_transition ) ) );
    vec4 c0 = texture( tex0, fract( mix( warp_uv, uv, 1.0 - mid_transition ) ) );

    vec4 col = mix( c1, c0, t_prog );

    // Glowing mirror intersection lines
    float line_glow = exp( -mirror_dist * 40.0 ) * mid_transition;
    vec3  mirror_color = 0.5 + 0.5 * cos( vec3( 0.0, 2.0, 4.0 ) + length( q ) * 15.0 + audioPhase );
    col.rgb += line_glow * mirror_color * ( 0.35 + audioKick * 0.14 ); // (the flash above the brighter scene at most
                                                                       // about 30 levels, 04.12.2026)

    // (the key's hue through sin() since 04.12.2026: unwrapped it grows by a turn with every round of the circle
    // of fifths, and times the envelope it spun the colours through the fade the more, the longer the show ran)
    if ( audioChromaHue != 0.0 )
        col.rgb = hueRot( col.rgb, sin( audioChromaHue ) * mid_transition );
    if ( hue > 0.001 )
        col.rgb = hueRot( col.rgb, hue * mid_transition );

    fragColor = col;
}
