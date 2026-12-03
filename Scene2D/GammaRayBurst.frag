#version 330 core
/*****************************************************************************\
 *                              GammaRayBurst.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  GAMMA RAY BURST: The most powerful explosion in the universe.
 *
 *  We are looking almost directly down the barrel of a massive dying star as it fires an ultra-relativistic jet of
 *  blinding gamma radiation. The beam violently distorts space and pulses brutally to the audio.
 *
 *    audioAdvance -> velocity of the relativistic particles
 *    audioKick    -> catastrophic spikes in beam intensity
 *    audioSwell   -> overall blinding brightness of the burst
 *    audioChromaHue-> palette offset for the extreme plasma
 *
 *  Per-activation variety:
 *    beamP float focus and narrowness of the central beam (0.5..1.5)
 *    shockP float intensity of the surrounding shockwaves (0.5..2.0)
 *    hueP float palette offset (0..6.28)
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
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

uniform float beamP;  ///< Beam knob: focus and narrowness of the central beam (0.5..1.5).
uniform float shockP; ///< Shock knob: intensity of the surrounding shockwaves (0.5..2.0).
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    float ang = audioChromaHue + audioAdvance * 0.04 + t * 6.2831853;
    float rad = 0.16 + 0.08 * sin( audioAdvance * 0.013 );
    // the photo at a coarse mip (~64 texels): the point drifts with the key, and at full detail every fine line it
    // crossed flashed the palette for a few frames (the jump screening of 02.12.2026)
    vec2  puv = clamp( vec2( 0.5 ) + rad * vec2( cos( ang ), sin( ang ) ), 0.0, 1.0 );
    vec3  pc = ( interpolation * textureLod( tex0, puv, 4.0 ) + ( 1.0 - interpolation ) * textureLod( tex1, puv, 4.0 ) )
                   .rgb;
    float pg = dot( pc, vec3( 0.333 ) );
    return mix( vec3( pg ), pc, 0.55 + 0.45 * audioValence );
}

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

/**  Pseudo-random number 0..1 from a float.
 *
 * @param n  The input value. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash11( float n )
{
    return fract( sin( n * 127.1 ) * 43758.5453 );
}

/**  Smooth value noise.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The noise value, 0..1.
 **/
float noise( vec3 p )
{
    vec3 i = floor( p );
    vec3 f = fract( p );
    f = f * f * ( 3.0 - 2.0 * f );
    float n = i.x + i.y * 57.0 + i.z * 113.0;
    return mix(
        mix( mix( hash11( n + 0.0 ), hash11( n + 1.0 ), f.x ),
             mix( hash11( n + 57.0 ), hash11( n + 58.0 ), f.x ), f.y ),
        mix( mix( hash11( n + 113.0 ), hash11( n + 114.0 ), f.x ),
             mix( hash11( n + 170.0 ), hash11( n + 171.0 ), f.x ), f.y ),
        f.z );
}

/**  Fractal noise: octaves of value noise.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The fractal noise value, about 0..1.
 **/
float fbm( vec3 p )
{
    float f = 0.0, a = 0.5;
    for ( int i = 0; i < 5; ++i )
    {
        f += a * noise( p );
        p *= 2.0;
        a *= 0.5;
    }
    return f;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float bp = ( beamP > 0.01 ? beamP : 1.0 );
    float sp = ( shockP > 0.01 ? shockP : 1.0 );
    float hue = ( hueP > 0.01 ? hueP : 0.0 );

    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;

    // We are looking directly at the center
    float dist = length( uv );
    float angle = atan( uv.y, uv.x );

    vec3 col = vec3( 0.0 );
    vec3 beam_color = imgPalette( 0.8 + audioCentroid * 0.1 ); // Blinding, hot energy
    vec3 shock_color = imgPalette( 0.2 );                      // Outer ejected material

    // 1. The Central Beam (Gamma Ray Jet)
    // The jet is extremely focused, coming straight at the camera.
    // We create a perspective illusion of a tunnel of light.

    // Wobbly, relativistic distortion of the beam
    // Every noise of the angle is sampled on a circle (cos, sin): a noise of the angle itself does not repeat after
    // a turn, and tore along the left axis where atan jumps (17.10.2026).
    vec2  ring = vec2( cos( angle ), sin( angle ) );
    float beam_wobble = fbm( vec3( ring * 2.0, time * 2.0 ) ) * 0.05;
    float dist_distort = dist + beam_wobble;

    // The core of the beam is infinitely bright and tiny
    float beam_core_radius = 0.05 / bp;
    float core = exp( -dist_distort * ( 50.0 * bp ) );

    // Relativistic particles shooting outwards from the center (Z-axis illusion)
    // Map 2D to a 3D cylindrical tunnel
    float tunnel_z = 1.0 / max( dist_distort, 0.001 );
    float tunnel_v = tunnel_z - ( time * 10.0 + audioAdvance * 20.0 ); // rushing towards us

    // High frequency noise for the chaotic plasma
    float plasma = fbm( vec3( ring.x * 10.0, ring.y * 10.0 + tunnel_v * 2.0, time ) );
    float plasma_strands = step( 0.7, plasma );

    // Combine core and plasma
    float beam_intensity = core + ( plasma_strands * exp( -dist_distort * 10.0 ) );

    // Audio Kick triggers catastrophic spikes in the beam
    // the draw fades into the next one over the interval instead of switching in a frame (the jump screening of
    // 02.12.2026), and half as strong
    float sel = time * 4.00;
    float kick_spike = mix( step( 0.9, hash11( floor( sel ) ) ), step( 0.9, hash11( floor( sel ) + 1.0 ) ),
                            smoothstep( 0.0, 1.0, fract( sel ) ) )
                       * audioKick * 5.0;
    beam_intensity *= ( 1.0 + kick_spike );

    col += beam_color * beam_intensity * ( 1.25 + audioSwell * 2.0 );

    // 2. Surrounding Accretion Disk / Dying Star Remnant
    // The material being violently ripped apart and blown away laterally
    if ( dist > 0.1 )
    {
        // Shockwave rings expanding outwards
        float expand_speed = time * 2.0 + audioAdvance * 3.0;
        float rings = sin( dist * 50.0 - expand_speed );
        float ring_mask = smoothstep( 0.9, 1.0, rings );

        // Break rings into turbulent debris
        float debris = fbm( vec3( ring.x * 10.0, ring.y * 10.0 + dist * 5.0, time * 2.0 ) );
        float ejecta = ring_mask * debris * sp;

        // Ejecta gets destroyed/fades as it gets pushed further out
        float ejecta_fade = exp( -( dist - 0.1 ) * 5.0 );

        // (03.12.2026: the drums' light at 40 %, as in the scenes that write the factor first -- the recheck of the
        // catalogue bench)
        col += shock_color * ejecta * ejecta_fade * ( 1.0 + audioKick * 1.2 ) * ( 0.5 + audioSwell );

        // A massive lateral shockwave (equatorial plane of the star)
        // We approximate it by creating a bright horizontal line that is distorted
        float lateral = abs( uv.y + fbm( vec3( uv.x * 5.0, time, 0.0 ) ) * 0.1 );
        float lateral_wave = exp( -lateral * 20.0 ) * exp( -abs( uv.x ) * 2.0 );
        // (03.12.2026: the drums' light at 40 %, as in the scenes that write the factor first -- the recheck of the
        // catalogue bench)
        col += beam_color * lateral_wave * sp * ( 1.0 + audioKick * 2.0 );
    }

    // 3. Glare and Lens effects (the energy is overwhelming)
    // Massive radial glare rays
    float rays = fbm( vec3( ring * 20.0, time * 0.5 ) );
    float rays_mask = smoothstep( 0.6, 0.9, rays ) * exp( -dist * 3.0 );
    // (03.12.2026: the drums' light at 40 %, as in the scenes that write the factor first -- the recheck of the
    // catalogue bench)
    col += beam_color * rays_mask * 0.5 * ( 1.0 + audioKick * 0.8 );

    // Overall blinding haze
    float haze = exp( -dist * 1.35 );
    col += beam_color * haze * 0.85 * ( 1.0 + audioSwell );

    if ( hue > 0.001 )
        col = hueRot( col, 0.2 * sin( hue ) );

    // Soft-knee exposure
    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
