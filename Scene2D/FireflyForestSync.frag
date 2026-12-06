#version 330 core
/*****************************************************************************\
 *                              FireflyForestSync.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  FIREFLY FOREST SYNC: a forest on a June night where the fireflies flash in synchrony -- among the dark trunks
 *  and ferns thousands of small yellow-green lights, and their flashes run through the woods in waves: a burst
 *  sweeps across from one side, the whole forest lights up in a ripple of points, then darkness, then the next
 *  wave.
 *
 *  The trunks stand in layers receding into blue night mist, the ferns catch the glow.  The camera is still; the
 *  fireflies drift slowly.
 *
 *  Audio Reactivity:
 *    audioKick   -> the strength of the flash waves (light)
 *    audioSwell  -> the night mist (slow)
 *    audioLevel  -> brightness
 *    sceneTime / sceneAdvance -> the waves running, the fireflies drifting
 *
 *  Per-activation variety: swarmP (how many fireflies), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;      ///< Seconds since this scene was activated.
uniform float sceneAdvance;   ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

uniform float swarmP; ///< Swarm knob: how many fireflies, 0..1.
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
/**  Pseudo-random number 0..1 from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash21( vec2 p )
{
    vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.x + p3.y ) * p3.z );
}
/**  Pseudo-random 2D vector (each 0..1) from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   Two pseudo-random numbers 0..1.
 **/
vec2 hash22( vec2 p )
{
    vec3 p3 = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.xx + p3.yz ) * p3.zy );
}
/**  Smooth 2D value noise, 0..1.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The noise value, 0..1.
 **/
float valueNoise2( vec2 p )
{
    vec2 i = floor( p ), f = fract( p );
    f = f * f * ( 3.0 - 2.0 * f );
    return mix( mix( hash21( i ), hash21( i + vec2( 1.0, 0.0 ) ), f.x ),
                mix( hash21( i + vec2( 0.0, 1.0 ) ), hash21( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}
/**  Fractal noise: octaves of value noise.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The fractal noise value, about 0..1.
 **/
float fbm( vec2 p )
{
    float v = 0.0, a = 0.5;
    for ( int i = 0; i < 4; ++i )
    {
        v += a * valueNoise2( p );
        p = mat2( 1.6, 1.2, -1.2, 1.6 ) * p + 2.3;
        a *= 0.5;
    }
    return v;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  uv = gl_FragCoord.xy / resolution;
    vec2  p = ( uv - 0.5 ) * vec2( aspect, 1.0 );
    float kick = clamp( audioKick, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float T = sceneTime + sceneAdvance * 0.4;
    float px = 1.0 / resolution.y;
    float dens = 0.45 + 0.5 * clamp( swarmP, 0.0, 1.0 );

    // Night: blue mist between the trunks, darker toward the ground.
    vec3 mist = vec3( 0.05, 0.09, 0.15 ) * ( 0.8 + 0.6 * swell );
    vec3 col = mist * ( 0.6 + 0.6 * smoothstep( -0.4, 0.3, p.y ) );
    vec3 ff_c = mix( vec3( 0.75, 1.0, 0.25 ), imgPalette( 0.2 + hueP * 0.159 ) * vec3( 1.0, 1.2, 0.5 ), 0.12 );

    // The flash waves: a front sweeping across the forest, then a pause.
    float period = 7.0;
    float wave_pos = fract( T / period ) * 3.2 - 1.3; // the front's x position
    // The front fades in off the left edge and out off the right: the sweep wraps from x = 1.9 back to -1.3, and
    // until 02.12.2026 the left trunks, ferns and fireflies, still in the front's reach there, lit at once on every
    // wrap (the jump screening of that night).
    float wave_on = smoothstep( -1.3, -0.95, wave_pos ) * ( 1.0 - smoothstep( 1.55, 1.9, wave_pos ) );
    float bursts = ( 1.0 + 0.8 * kick ) * wave_on;

    // Layers of trunks from far to near; fireflies between the layers.
    for ( int L = 0; L < 4; ++L )
    {
        float fl = float( L );
        float depth = 1.0 - fl / 3.0; // 1 far .. 0 near
        float sc = 0.4 + fl * 0.5;
        // Fireflies in this layer: round points, drifting slowly.
        vec2 g = p * ( 38.0 - fl * 8.0 ) + vec2( fl * 13.0, 0.0 );
        vec2 gi = floor( g );
        for ( int j = -1; j <= 1; ++j )
            for ( int i = -1; i <= 1; ++i )
            {
                vec2 id = gi + vec2( i, j );
                if ( hash21( id + fl * 7.0 ) > dens * 0.65 )
                    continue;
                vec2 c = id + 0.5
                         + 0.35
                               * vec2( sin( T * 0.15 + hash21( id ) * 20.0 ),
                                       cos( T * 0.12 + hash21( id + 1.0 ) * 20.0 ) );
                vec2 cp = c / ( 38.0 - fl * 8.0 ) - vec2( fl * 13.0, 0.0 ) / ( 38.0 - fl * 8.0 );
                // Each flash when the wave passes, with a little individual delay.
                float delay = ( cp.x - wave_pos ) * 2.2 + 0.3 * hash21( id + 3.0 );
                float flash = exp( -delay * delay * 3.0 ) * bursts * 2.0;
                // A dim constant glimmer between waves, some out of step.
                // x2 (17.10.2026): the pause between two waves stood black.
                float own = pow( max( 0.0, sin( T * 1.3 + hash21( id + 5.0 ) * 40.0 ) ), 16.0 ) * 0.8;
                float I = flash + own;
                float d = length( g - c );
                float r0 = 0.08 + 0.04 * fl;
                col += ff_c * ( smoothstep( r0, 0.0, d ) * 1.5 + exp( -d / ( r0 * 2.0 ) ) * 0.25 ) * I
                       * ( 0.5 + 0.5 * ( 1.0 - depth ) );
            }
        // Trunks of this layer: vertical, slightly tapering, with bark texture.
        float tx = p.x * ( 6.0 - fl * 1.1 ) + fl * 3.7;
        float ti = floor( tx );
        for ( int k = -1; k <= 1; ++k )
        {
            float id = ti + float( k );
            if ( hash11( id * 1.7 + fl * 5.0 ) < 0.4 )
                continue;
            float cx = id + 0.5 + 0.3 * ( hash11( id * 2.3 + fl ) - 0.5 );
            float w = ( 0.08 + 0.12 * hash11( id * 3.1 + fl ) ) * ( 1.0 + 0.1 * p.y );
            float dx = ( tx - cx ) / w;
            float cov = smoothstep( 1.0 + 0.05 * sc, 1.0 - 0.05 * sc, abs( dx ) );
            if ( cov > 0.0 )
            {
                // Lit from within the forest by the passing wave on one side.
                float lit = exp( -pow( ( p.x - wave_pos ) * 1.5, 2.0 ) ) * bursts * 0.15;
                vec3  bark = vec3( 0.02, 0.025, 0.03 ) * ( 0.7 + 0.5 * valueNoise2( vec2( dx * 3.0, p.y * 30.0 ) ) );
                bark = mix( bark, mist * 0.8, depth * 0.6 );
                bark += ff_c * lit * ( 0.5 + 0.5 * dx ) * ( 1.0 - depth * 0.5 );
                col = mix( col, bark, cov );
            }
        }
    }
    // Ferns and undergrowth along the bottom, catching the glow.
    float fern = smoothstep( 0.55, 0.7, fbm( vec2( p.x * 10.0, p.y * 14.0 ) ) + smoothstep( -0.25, -0.5, p.y ) * 0.6 );
    float glow_g = exp( -pow( ( p.x - wave_pos ) * 1.8, 2.0 ) ) * bursts;
    col = mix( col, vec3( 0.02, 0.04, 0.02 ) + ff_c * 0.08 * glow_g, fern * smoothstep( -0.2, -0.4, p.y ) );
    // A faint haze of light where the wave is.
    col += ff_c * 0.03 * glow_g * smoothstep( 0.4, -0.3, p.y );

    col *= 0.9 + 0.2 * audioLevel;
    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
