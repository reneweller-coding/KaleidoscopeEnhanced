#version 330 core
/*****************************************************************************\
 *                              SuperfluidHe4Fountain.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TRANSITION SUPERFLUID HE4 FOUNTAIN: Cryogenic Helium-II thermomechanical fountain.
 *
 *  Below the Lambda point (2.17 K), zero-viscosity superfluid Helium-4 surges through a porous plug in a towering
 *  fountain geyser, wetting surfaces with quantum creep films and transitioning cleanly between scenes.
 *
 *    interpolation -> sweeps thermomechanical fountain geyser pressure & height
 *    audioKick     -> flashes cryogenic quantum vortex cavitation bubbles
 *    audioSwell    -> drives fountain geyser upward surge velocity
 *
 *  Per-activation variety:
 *    fountP float fountain geyser jet width & force    (0.5..2.2)
 *    creepP float Rollin film creeping thickness       (0.5..2.0)
 *    speedP float animation speed multiplier           (0.5..2.0)
 *    hueP   float cryogenic superfluid hue offset      (0..6.28)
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

uniform float fountP; ///< Fount knob: fountain geyser jet width & force, 0.5..2.2.
uniform float creepP; ///< Creep knob: Rollin film creeping thickness, 0.5..2.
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float fnt = ( fountP > 0.0 ) ? fountP : 1.0;
    float crp = ( creepP > 0.0 ) ? creepP : 1.0;
    float spd = ( speedP > 0.0 ) ? speedP : 1.0;
    float hue = ( hueP > 0.0 ) ? hueP : 0.0;

    vec2 uv = gl_FragCoord.xy / resolution.xy;
    vec2 p = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;

    float t = time * 0.048 * spd; // clock rate measured down to about 1.2/255 of change per frame (PresetEditor
                                  // --transprofile); it spun many times that and read as frantic
    float t_prog = clamp( interpolation, 0.0, 1.0 );
    // (squared since 04.12.2026: it rises from the ends with no slope.  As sin() it was steepest exactly at the
    // ends, and what it gates set off at its full pace in the first frame of the fade -- the bench with the
    // event piece and PresetEditor --transcheck just inside the ends)
    float mid_transition = sin( t_prog * 3.14159265 );
    mid_transition *= mid_transition;

    // Central fountain geyser column: x close to 0, rising along y
    float jet_width = 0.25 * fnt;
    float jet_dist = abs( p.x ) / jet_width;
    float jet_height = mix( -0.8, 0.9, t_prog );

    float fountain_flow = exp( -jet_dist * jet_dist * 3.0 ) * smoothstep( jet_height - 0.2, jet_height, p.y );

    // Zero-viscosity Rollin film waves
    float film_waves = sin( p.y * 25.0 - t * 8.0 ) * exp( -abs( p.x ) * 4.0 ) * crp;

    // Fluid fountain displacement
    vec2 fount_disp = vec2( sin( p.y * 15.0 ), cos( p.x * 15.0 - t * 4.0 ) ) * 0.035 * mid_transition
                      * ( 1.0 + audioSwell * 0.7 );

    vec4 c1 = texture( tex1, fract( uv + fount_disp ) );
    vec4 c0 = texture( tex0, fract( uv - fount_disp ) );

    float fountain_mask = smoothstep( jet_height - 0.1, jet_height + 0.1, p.y );
    vec4  col = mix( c0, c1, fountain_mask );

    // Cryogenic diamond-blue quantum droplets.  fountain_flow must be
    // windowed by the envelope too: at t_prog=0 the jet mask is fully open,
    // and the ungated glow column stayed at full brightness at the fade's
    // very end (a bright blue pillar popping off with the pass).
    float droplet_glow = pow( max( 0.0, film_waves ), 4.0 ) * mid_transition;
    vec3  cryo_blue = vec3( 0.3, 0.85, 1.0 );
    col.rgb += ( droplet_glow + fountain_flow * 0.6 * mid_transition ) * cryo_blue
               * ( 0.85 + audioKick * 0.34 ); // (the flash above the brighter scene at most about 30 levels,
                                              // 04.12.2026)

    // (the key's hue through sin() since 04.12.2026: unwrapped it grows by a turn with every round of the circle
    // of fifths, and times the envelope it spun the colours through the fade the more, the longer the show ran)
    if ( audioChromaHue != 0.0 )
        col.rgb = hueRot( col.rgb, sin( audioChromaHue ) * mid_transition );
    if ( hue > 0.001 )
        col.rgb = hueRot( col.rgb, hue * mid_transition );

    fragColor = col;
}
