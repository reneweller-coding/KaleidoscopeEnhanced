#version 330 core
/*****************************************************************************\
 *                              TimeDilation.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TIME DILATION: Falling into a supermassive black hole, experiencing extreme time dilation.
 *
 *  The universe outside speeds up to infinity, turning into blurred streaks of light, while the event horizon below
 *  stretches forever. Audio kicks violently distort the space-time fabric.
 *
 *    audioAdvance -> descent speed into the gravity well
 *    audioKick    -> the torn sectors' colours turn (light)
 *    audioSwell   -> the torn sectors are pulled outwards
 *    audioSwell   -> blinding brightness of the infinitely accelerated outer universe
 *    audioChromaHue-> palette offset for the relativistic shifting
 *
 *  Per-activation variety:
 *    warpP float intensity of the space-time distortion (0.5..1.5)
 *    streakP float length and brightness of the star streaks (0.5..2.0)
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

uniform float audioPhase;   ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioAdvance; ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                            ///< backwards).
// Both count from THIS activation instead of from the program start:
// `time` and `audioAdvance` grow without bound and so serve only as a
// phase, never as a position or a noise coordinate.
uniform float sceneTime;    ///< Seconds since this scene was activated.
uniform float sceneAdvance; ///< The music's advance since this scene was activated (integrated, never jumps).

uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioCentroid;  ///< Spectral centroid (brightness of the sound), 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

uniform float warpP;   ///< Warp knob: intensity of the space-time distortion (0.5..1.5).
uniform float streakP; ///< Streak knob: length and brightness of the star streaks (0.5..2.0).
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

/**  Weight that closes atan's cut: 0 over most of the circle, 1 at a = pi.
 *
 * @param a  The angle, -pi..pi. (in)
 *
 * @return
 *   The weight, 0..1.
 *
 * A noise of an angle from atan() does not repeat after a turn and tears along the cut; mixed toward the same noise of
 * a - 2*pi near a = pi it meets, at the cut, exactly the value on the other side (17.10.2026).
 **/
float seamW( float a )
{
    return smoothstep( 2.5, 3.14159265, a );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float wp = ( warpP > 0.01 ? warpP : 1.0 );
    float sp = ( streakP > 0.01 ? streakP : 1.0 );
    float hue = ( hueP > 0.01 ? hueP : 0.0 );

    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;

    // We are looking DOWN into the black hole
    // The center is the singularity (black), the edges are the outside universe (bright)

    float dist = length( uv );
    float angle = atan( uv.y, uv.x );

    vec3 col = vec3( 0.0 );

    vec3 hole_color = vec3( 0.0 );                                 // Absolute nothingness
    vec3 universe_color = imgPalette( 0.8 + audioCentroid * 0.1 ); // Blueshifted outer universe

    // 1. Space-time tearing: sectors of the picture are pulled outwards with the swell, and the kick turns their
    // colours.  (Until 03.12.2026 a switch: on while the kick stood above a tenth, in sectors a noise re-drew twenty
    // times a second -- a strobe of doubled, channel-swapped light, and the sectors' picture jumping with it.  Now
    // the sectors drift, their edge is soft, and the kick brings the colour in as an amount.)
    float tear_noise = mix( fbm( vec3( angle * 10.0, sceneTime * 1.5, 0.0 ) ),
                            fbm( vec3( ( angle - 6.2831853 ) * 10.0, sceneTime * 1.5, 0.0 ) ), seamW( angle ) );
    float sector = smoothstep( 0.6, 0.8, tear_noise );
    uv *= 1.0 + sector * audioSwell * 0.08 * wp; // offset UV radially
    dist = length( uv );
    float tear = sector * smoothstep( 0.1, 0.5, audioKick );

    // The Event Horizon (stretched by our descent)
    // As we fall, the dark circle of the BH covers more of our vision
    // We simulate this by making the central black area grow

    // Instead of actually making it grow, we just keep it fixed and make the edges zoom past us
    float horizon_rad = 0.3;

    if ( dist > horizon_rad )
    {
        // Outside the event horizon
        // The universe speeds up infinitely, turning stars into radial streaks

        // Distance from the horizon outwards (0 at horizon, goes to infinity)
        float d_out = dist - horizon_rad;

        // Relativistic optical distortion (looks like a tunnel)
        float z = 1.0 / max( d_out, 0.001 );

        // The speed at which the outer universe passes by is extreme
        float speed = time * 20.0 + audioAdvance * 50.0;

        // Map to cylindrical coordinates for the streaks
        float u = angle * 5.0; // wrap around
        float v = z - speed;   // rushing towards us

        // Star streaks (stretched noise)
        float streak_noise = mix( fbm( vec3( u, v * 0.1, 0.0 ) ), fbm( vec3( u - 31.4159265, v * 0.1, 0.0 ) ),
                                  seamW( angle ) );
        float streaks = smoothstep( 0.6, 1.0, streak_noise ) * sp;

        // The stars are heavily blueshifted due to our fall (bright, energetic)
        vec3 streak_col = universe_color * streaks * ( 2.0 + audioSwell * 2.0 );

        // The closer to the horizon, the more distorted and redshifted the light gets
        // just before it crosses (the accretion disk / photon sphere)

        float photon_sphere = exp( -d_out * 10.0 * wp );
        vec3  disk_color = imgPalette( 0.2 ); // Redshifted

        float disk_noise = mix( fbm( vec3( angle * 10.0, d_out * 50.0 - sceneTime * 5.0, sceneTime ) ),
                                fbm( vec3( ( angle - 6.2831853 ) * 10.0, d_out * 50.0 - sceneTime * 5.0, sceneTime ) ),
                                seamW( angle ) );

        streak_col = mix( streak_col, disk_color * disk_noise * 5.0 * ( 1.0 + audioSwell ), photon_sphere );

        // Fade out at the very edges of the screen
        float edge_fade = smoothstep( 2.0, 0.5, dist );
        col = streak_col * edge_fade;
    }
    else
    {
        // Inside the event horizon
        // Nothing escapes, but we can add some quantum foam or Hawking radiation glitches
        float inside_d = dist / horizon_rad;

        // Deep quantum noise
        float quantum = fbm( vec3( uv * 50.0, sceneTime * 2.0 ) );
        float q_mask = smoothstep( 0.9, 1.0, quantum ) * exp( -inside_d * 5.0 );

        col = universe_color * q_mask * audioKick * wp;
    }

    // The glaring edge of the photon sphere
    float edge_glare = exp( -abs( dist - horizon_rad ) * 40.0 ) * wp;
    col += universe_color * edge_glare * ( 0.5 + audioSwell );

    // The torn sectors' colours turn with the kick
    col = mix( col, col.gbr * 1.4, tear );

    if ( hue > 0.001 )
        col = hueRot( col, 0.2 * sin( hue ) );

    // Soft-knee exposure
    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
