#version 330 core
/*****************************************************************************\
 *                              SupernovaShockwave.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TRANSITION SUPERNOVA SHOCKWAVE: Spherical supernova blast wave transition.
 *
 *  A hyper-velocity relativistic blast wave detonates at the center, expanding radially outward with glowing shock
 *  compression and revealing the new scene.
 *
 *    interpolation -> sweeps the spherical shockwave radius across the viewport
 *    audioKick     -> detonates primary supernova core explosion flash
 *    audioSwell    -> drives shockwave displacement amplitude
 *
 *  Per-activation variety:
 *    blastP float shockwave expansion velocity multiplier (0.5..2.2)
 *    shockP float shock front compression thickness       (0.5..2.0)
 *    speedP float animation speed multiplier              (0.5..2.0)
 *    hueP   float shockwave ionization hue offset         (0..6.28)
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

uniform float blastP; ///< Blast knob: shockwave expansion velocity multiplier (0.5..2.2).
uniform float shockP; ///< Shock knob: shock front compression thickness, 0.5..2.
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
    float bls = ( blastP > 0.0 ) ? blastP : 1.0;
    float shk = ( shockP > 0.0 ) ? shockP : 1.0;
    float spd = ( speedP > 0.0 ) ? speedP : 1.0;
    float hue = ( hueP > 0.0 ) ? hueP : 0.0;

    vec2 uv = gl_FragCoord.xy / resolution.xy;
    vec2 p = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;

    float t = time * 0.45 * spd; // clock only: audioAdvance integrates transients and sped the motion up on every surge
    float t_prog = clamp( interpolation, 0.0, 1.0 );
    // Single fade envelope: 0 at BOTH endpoints, 1 mid-fade. Every decorative
    // term below is multiplied by it, which is what keeps d=0 exactly scene A
    // and d=1 exactly scene B.
    // (squared since 04.12.2026: it rises from the ends with no slope.  As sin() it was steepest exactly at the
    // ends, and what it gates set off at its full pace in the first frame of the fade -- the bench with the
    // event piece and PresetEditor --transcheck just inside the ends)
    float mid_t = sin( t_prog * 3.14159265 );
    mid_t *= mid_t;

    float r = length( p );
    float angle = atan( p.y, p.x );

    // Shockwave expanding radius. `bls` used to multiply the RADIUS
    // (t_prog * 1.35 * bls), so it also set where the front ENDS: at the bottom
    // of blastP's 0.5..2.2 registration the front only reached 0.675, well
    // short of the frame's corner radius (~1.02 at 16:9), and the corners
    // therefore showed the NEW scene on the very first frame of the fade --
    // measured mean endpoint error 55/255 over the whole picture.
    // The travel is now a fixed span that always clears the corners, and the
    // parameter reshapes the PACING instead (pow keeps 0->0 and 1->1 exactly,
    // so both endpoints stay pixel-exact for every blastP) -- which is what
    // "expansion velocity multiplier" was meant to mean anyway.
    // The guard is not cosmetic: GLSL evaluates pow as exp2(y*log2(x)), so
    // pow(0.0, y) goes through log2(0) = -inf and can come back NaN. An
    // unguarded version of this line measured 120/255 over the whole frame at
    // t_prog == 0 for exactly that reason.
    // (For blastP above 1 the mirrored power since 04.12.2026: pow( t_prog, 1 / blastP ) is infinitely steep at 0
    // there, and the last disc of the old scene vanished in the last frame of the fade -- the bench with the event
    // piece. Both forms run from 0 to 1 with a finite slope everywhere and are the same at blastP = 1.)
    float sh = ( bls <= 1.0 ) ? ( ( t_prog > 0.0 ) ? pow( t_prog, 1.0 / bls ) : 0.0 )
                              : ( ( t_prog < 1.0 ) ? 1.0 - pow( 1.0 - t_prog, bls ) : 1.0 );
    float r_shock = sh * 1.45;
    float dist_to_shock = r - r_shock;

    // Shock front compression displacement. This warps the texture LOOKUP, so
    // it has to vanish at both endpoints or the scene is sampled off-register
    // there. It did not: at the top of shockP's 0.5..2.0 range the falloff is
    // wide enough that the term is still ~0.014 when the front has left the
    // frame, which measured 2.6/255 against a pixel-exact requirement. Gating
    // on sin(t_prog*pi) -- zero at both ends, one in the middle -- is the same
    // idiom the other transitions use for their decorations.
    float compression = exp( -abs( dist_to_shock ) * 20.0 / shk ) * sign( dist_to_shock ) * 0.05
                        * ( 1.0 + audioSwell * 0.7 ) * mid_t;
    vec2  shock_disp = normalize( p + 1e-4 ) * compression;

    vec4 c1 = texture( tex1, fract( uv + shock_disp ) );
    vec4 c0 = texture( tex0, fract( uv - shock_disp ) );

    float wipe_mask = smoothstep( -0.02, 0.02, dist_to_shock );
    vec4  col = mix( c0, c1, wipe_mask );

    // Glowing Cherenkov shock front ring
    // Gated like everything else: at t_prog=0 dist_to_shock collapses to r, so an
    // ungated ring peaked at 1.0 in the centre and painted a bright blob over
    // the incoming scene on the fade's last frame -- worse at high shockP,
    // where the falloff is widest (measured 2.5/255 across the middle third).
    float shock_ring = exp( -abs( dist_to_shock ) * 35.0 / shk ) * mid_t;
    vec3  shock_color = mix( vec3( 0.1, 0.9, 1.0 ), vec3( 1.0, 0.9, 0.3 ), exp( -r * 3.0 ) );
    col.rgb += shock_ring * shock_color * ( 1.5 + audioKick * 0.6 );

    // Central supernova core flash — windowed by the transition envelope:
    // the old (1.0 - t_prog) factor left the flash at FULL brightness at the
    // fade's end (t_prog=0), a bright dot popping off when the pass stops.
    float core_flash = exp( -r * 15.0 ) * mid_t * ( 2.0 + audioKick * 0.8 );
    col.rgb += core_flash * vec3( 1.0, 0.98, 0.92 );

    // (the key's hue through sin() since 04.12.2026: unwrapped it grows by a turn with every round of the circle
    // of fifths, and times the envelope it spun the colours through the fade the more, the longer the show ran)
    if ( audioChromaHue != 0.0 )
        col.rgb = hueRot( col.rgb, sin( audioChromaHue ) * mid_t );
    if ( hue > 0.001 )
        col.rgb = hueRot( col.rgb, hue * mid_t );

    fragColor = col;
}
