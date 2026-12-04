#version 330 core
/*****************************************************************************\
 *                              NewtonRingsInterference.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TRANSITION NEWTON RINGS INTERFERENCE: Optical thin-film Newton's rings transition.
 *
 *  Interference between a spherical lens surface and an optical flat produces concentric chromatic interference
 *  rings that expand radially to reveal the incoming scene.
 *
 *    interpolation -> sweeps air gap thickness & expanding interference fringe radius
 *    audioKick     -> flashes constructive interference rainbow rings
 *    audioSwell    -> undulates lens curvature & ring spacing
 *
 *  Per-activation variety:
 *    ringP  float Newton ring radial frequency (0.5..2.2)
 *    gapP   float optical air gap depth scale  (0.5..2.0)
 *    speedP float animation speed multiplier   (0.5..2.0)
 *    hueP   float interference ring hue offset (0..6.28)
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

uniform float ringP;  ///< Ring knob, 0..1.
uniform float gapP;   ///< Gap knob: optical air gap depth scale, 0.5..2.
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
    float rng = ( ringP > 0.0 ) ? ringP : 1.0;
    float gap = ( gapP > 0.0 ) ? gapP : 1.0;
    float spd = ( speedP > 0.0 ) ? speedP : 1.0;
    float hue = ( hueP > 0.0 ) ? hueP : 0.0;

    vec2 uv = gl_FragCoord.xy / resolution.xy;
    vec2 p = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;

    float t = time * 0.4 * spd; // clock only: audioAdvance integrates transients and sped the motion up on every surge
    float t_prog = clamp( interpolation, 0.0, 1.0 );
    // (squared since 04.12.2026: it rises from the ends with no slope.  As sin() it was steepest exactly at the
    // ends, and what it gates set off at its full pace in the first frame of the fade -- the bench with the
    // event piece and PresetEditor --transcheck just inside the ends)
    float mid_transition = sin( t_prog * 3.14159265 );
    mid_transition *= mid_transition;

    float r2 = dot( p, p );
    // Optical path difference: Delta = r^2 / R + d(t)
    float delta = r2 * 30.0 * rng - t_prog * 12.0 * gap;

    // Thin film interference cosine wave
    float fringe = cos( delta * 3.14159265 );
    float fringe_mask = smoothstep( -0.3, 0.3, fringe );

    // Lens air-gap refraction warp
    vec2 refr = normalize( p + 1e-4 ) * fringe * 0.025 * mid_transition * ( 1.0 + audioSwell * 0.7 );

    vec4 c1 = texture( tex1, fract( uv + refr ) );
    vec4 c0 = texture( tex0, fract( uv - refr ) );

    float blend = clamp( t_prog * 1.4 - ( 1.0 - fringe_mask ) * 0.4, 0.0, 1.0 );
    vec4  col = mix( c1, c0, blend );

    // Spectral rainbow thin-film colors
    vec3  rainbow = 0.5 + 0.5 * cos( vec3( 0.0, 2.0, 4.0 ) + delta * 2.0 + audioPhase );
    float ring_glow = pow( max( 0.0, fringe ), 4.0 ) * mid_transition;
    col.rgb += ring_glow * rainbow * ( 0.9 + audioKick * 0.36 ); // (the flash above the brighter scene at most about 30
                                                                 // levels, 04.12.2026)

    // (the key's hue through sin() since 04.12.2026: unwrapped it grows by a turn with every round of the circle
    // of fifths, and times the envelope it spun the colours through the fade the more, the longer the show ran)
    if ( audioChromaHue != 0.0 )
        col.rgb = hueRot( col.rgb, sin( audioChromaHue ) * mid_transition );
    if ( hue > 0.001 )
        col.rgb = hueRot( col.rgb, hue * mid_transition );

    fragColor = col;
}
