#version 330 core
/*****************************************************************************\
 *                              ReactionDiffusionTuring.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TRANSITION REACTION DIFFUSION TURING: Morphogenetic Turing pattern transition.
 *
 *  Chemical activator-inhibitor reaction-diffusion spots and labyrinthine stripes spontaneously organize across the
 *  frame, carrying the cross-fade between scenes.
 *
 *    interpolation -> sweeps chemical reaction equilibrium & pattern growth
 *    audioKick     -> flashes Turing chemical reaction boundary fronts
 *
 *  Per-activation variety:
 *    turingP float reaction-diffusion pattern complexity (0.5..2.2)
 *    scaleP  float Turing spot/labyrinth spatial scale   (0.5..2.0)
 *    speedP  float animation speed multiplier            (0.5..2.0)
 *    hueP    float chemical pigment hue offset           (0..6.28)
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

uniform float turingP; ///< Turing knob: reaction-diffusion pattern complexity (0.5..2.2).
uniform float scaleP;  ///< Scale knob.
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
    vec3  r = c * cs + cross( k, c ) * sn + k * dot( k, c ) * ( 1.0 - cs );
    // The brightness kept: turned about the grey axis, blue becomes green at ten times the luminance, and the
    // whole picture flashed in the middle of the fade (C3 of docs/PLAN_2026-11-20.md).
    vec3 w = vec3( 0.2126, 0.7152, 0.0722 );
    return max( r, 0.0 ) * min( dot( c, w ) / max( dot( max( r, 0.0 ), w ), 1e-3 ), 2.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float trn = ( turingP > 0.0 ) ? turingP : 1.0;
    float scl = ( scaleP > 0.0 ) ? scaleP : 1.0;
    float spd = ( speedP > 0.0 ) ? speedP : 1.0;
    float hue = ( hueP > 0.0 ) ? hueP : 0.0;

    vec2 uv = gl_FragCoord.xy / resolution.xy;
    vec2 p = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;

    float t = time * 0.1755 * spd; // clock rate measured down to about 1.2/255 of change per frame (PresetEditor
                                   // --transprofile); it spun many times that and read as frantic
    float t_prog = clamp( interpolation, 0.0, 1.0 );
    // (squared since 04.12.2026: it rises from the ends with no slope.  As sin() it was steepest exactly at the
    // ends, and what it gates set off at its full pace in the first frame of the fade -- the bench with the
    // event piece and PresetEditor --transcheck just inside the ends)
    float mid_transition = sin( t_prog * 3.14159265 );
    mid_transition *= mid_transition;

    // Multi-scale harmonic approximation of Turing reaction-diffusion.
    // audioBass undulates the morphogenesis spot/stripe scale.  It is a purely
    // spatial factor on q -- the t terms inside the sines are untouched, so the
    // pattern's drift rate stays audio-independent -- and mid_transition
    // restores the base scale exactly at both fade endpoints.
    vec2  q = p * 15.0 * scl; // constant: an envelope on a scale re-lays the whole pattern (speed pass 14.09.2026)
    float f1 = sin( q.x + sin( q.y * 1.5 + t ) );
    float f2 = sin( q.y + sin( q.x * 1.5 - t ) );
    float f3 = sin( ( q.x + q.y ) * 0.707 * trn + t * 1.5 );
    float turing_pattern = ( f1 + f2 + f3 ) / 3.0;

    // Morphogenetic boundary mask. turing_pattern is the mean of three sines,
    // so it spans exactly [-1, 1]; the old +-1.0 sweep therefore left an
    // extreme pixel sitting at argument 0 -- the MIDDLE of the smoothstep band
    // -- at the endpoints, resolving to a half-blend instead of fully to one
    // scene. Sweeping +-1.3 pushes the whole pattern clear of the +-0.2 band at
    // both ends, so the endpoints are exact for every scaleP.
    float mask = smoothstep( -0.2, 0.2, turing_pattern + ( t_prog - 0.5 ) * 2.6 );

    // Chemical displacement
    vec2 chem_disp = vec2( f1 - f2, f3 ) * 0.02 * mid_transition;

    vec4 c1 = texture( tex1, fract( uv + chem_disp ) );
    vec4 c0 = texture( tex0, fract( uv - chem_disp ) );

    vec4 col = mix( c1, c0, mask );

    // Glowing reaction boundary lines
    float boundary = exp( -abs( turing_pattern ) * 15.0 ) * mid_transition;
    vec3  chem_color = 0.5 + 0.5 * cos( vec3( 0.0, 2.0, 4.0 ) + turing_pattern * 5.0 + audioPhase );
    col.rgb += boundary * chem_color * ( 1.2 + audioKick * 0.48 );

    // (the key's hue through sin() since 04.12.2026: unwrapped it grows by a turn with every round of the circle
    // of fifths, and times the envelope it spun the colours through the fade the more, the longer the show ran)
    if ( audioChromaHue != 0.0 )
        col.rgb = hueRot( col.rgb, sin( audioChromaHue ) * mid_transition );
    if ( hue > 0.001 )
        col.rgb = hueRot( col.rgb, hue * mid_transition );

    fragColor = col;
}
