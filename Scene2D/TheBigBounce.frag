#version 330 core
/*****************************************************************************\
 *                              TheBigBounce.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  THE BIG BOUNCE: The end and the beginning.
 *
 *  The entire universe collapses rapidly into an infinitely dense, blinding singularity, only to violently explode
 *  outward again in a new Big Bang, driven by the audio kicks.
 *
 *    audioAdvance -> chaotic movement of the primordial plasma
 *    audioKick    -> triggers the catastrophic collapse and subsequent explosion
 *    audioSwell   -> blinding brightness of the singularity
 *    audioChromaHue-> palette offset for the newborn universe
 *
 *  Per-activation variety:
 *    bounceP float intensity and speed of the collapse/expansion (0.5..1.5)
 *    plasmaP float density of the primordial plasma (0.5..2.0)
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

uniform float bounceP; ///< Bounce knob: intensity and speed of the collapse/expansion (0.5..1.5).
uniform float plasmaP; ///< Plasma knob: density of the primordial plasma (0.5..2.0).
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float bp = ( bounceP > 0.01 ? bounceP : 1.0 );
    float pp = ( plasmaP > 0.01 ? plasmaP : 1.0 );
    float hue = ( hueP > 0.01 ? hueP : 0.0 );

    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;

    vec3 col = vec3( 0.0 );

    vec3 hot_color = imgPalette( 0.8 + audioCentroid * 0.1 ); // White/hot center
    vec3 cool_color = imgPalette( 0.3 );                      // Edge expanding gas

    // The "Bounce" state
    // We use a continuous time function that snaps violently to 0 on audioKick
    // We approximate this by creating a cyclic expansion/collapse based on time and kick

    // A cyclic variable that represents the scale of the universe
    // 0 = singularity, >0 = expanded
    float cycle_time = time * 2.0 * bp;
    // We want it to suddenly snap to 0 when there's a strong kick
    // Since we don't have state, we use hash of time to simulate kicks triggering it
    float kick_trigger = step( 0.9, hash11( floor( sceneTime * 4.00 ) ) ) * audioKick;

    // Scale of the universe (expands over time, snaps back on trigger)
    float u_scale = fract( cycle_time + audioAdvance ) + ( 1.0 - kick_trigger );

    // We remap scale so it expands fast, then slows down, then collapses instantly
    // u_scale is 0..2
    float expansion = pow( u_scale * 0.5, 0.5 ); // 0.0 to 1.0

    // If a kick is happening right now, expansion is near 0 (singularity)
    if ( kick_trigger > 0.5 )
        expansion = 0.01;

    float dist = length( uv );

    // Central Singularity
    float singularity = 0.01 / max( dist, 0.001 );

    // The expanding front
    float front_rad = expansion * 1.5;
    float front_thickness = 0.1 * bp;

    // Inside the universe
    if ( dist < front_rad )
    {
        // Distance from center normalized 0..1
        float norm_dist = dist / max( front_rad, 0.001 );

        // Primordial plasma (extremely dense and chaotic near the beginning)
        // Zoom out as it expands
        float zoom = 1.0 / max( expansion, 0.1 );

        vec3  p3 = vec3( uv * 10.0 * zoom, sceneTime + sceneAdvance * 5.0 );
        float plasma = fbm( p3 * pp );

        // Core is intensely hot, edges cool down
        float heat = 1.0 - norm_dist;

        vec3 p_col = mix( cool_color, hot_color, heat * plasma );

        // Energy spikes traveling outwards
        float spike = step( 0.9, fract( dist * 20.0 - time * 10.0 ) );
        p_col += hot_color * spike * audioSwell * 2.0;

        // Dark matter web forming as it cools
        float web = fbm( p3 * 2.0 + 10.0 );
        float cooling = smoothstep( 0.5, 1.0, expansion ); // Only forms later in the cycle
        p_col *= mix( 1.0, smoothstep( 0.4, 0.6, web ), cooling );

        col += p_col;

        // The edge front (Big Bang shockwave)
        float edge = exp( -abs( dist - front_rad ) * ( 50.0 / bp ) );
        col += hot_color * edge * 2.0;
    }
    else
    {
        // Outside the universe (The void / Nothingness)
        // It's completely black, except for the glare of the singularity
        col = vec3( 0.0 );
    }

    // The glaring light of the singularity penetrates everything
    col += hot_color * singularity * ( 0.1 + audioSwell * 0.5 + kick_trigger * 2.0 );

    if ( hue > 0.001 )
        col = hueRot( col, 0.2 * sin( hue ) );

    // Soft-knee exposure
    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
