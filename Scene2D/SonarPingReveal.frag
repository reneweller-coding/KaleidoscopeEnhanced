#version 330 core
/*****************************************************************************\
 *                              SonarPingReveal.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SONAR PING REVEAL: a bat's cave, or a submarine's sea -- the scene (the photo) exists only where an echo has
 *  returned.
 *
 *  Pings leave the centre on the scene clock as expanding rings; where a ring passes, the photo lights up along the
 *  ring and fades behind it, so the world is painted in sweeps of returning sound.  The kick fires a bright extra
 *  ping, the treble is the echo detail, the bass the hum of the emitter. Camera still.
 *
 *  Audio Reactivity:
 *    sceneAdvance -> ping launches and expansion (continuous)
 *    audioKick    -> a bright ping (light)
 *    audioHigh    -> echo detail (light)
 *    audioBass    -> emitter hum (light)
 *    audioLevel   -> brightness
 *
 *  Per-activation variety: rateP, fadeP, hueP.
 *
 *  @author René Weller
 */
out vec4          fragColor;     ///< The pixel's colour (output).
uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneAdvance;   ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float sceneTime;      ///< Seconds since this scene was activated.
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.

uniform float rateP; ///< Rate knob, 0..1.
uniform float fadeP; ///< Fade knob, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    vec3 col = ( interpolation * textureLod( tex0, puv, 4.0 ) + ( 1.0 - interpolation ) * textureLod( tex1, puv, 4.0 ) )
                   .rgb;
    float g = dot( col, vec3( 0.333 ) );
    return mix( vec3( g ), col, 0.55 + 0.45 * audioValence );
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
    return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  p = ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( aspect, 1.0 );
    vec2  uv = gl_FragCoord.xy / resolution;

    float hue = ( hueP > 0.001 ) ? hueP : 0.0;
    float rate = 0.35 + 0.45 * clamp( rateP, 0.0, 1.0 );
    float fade_len = 0.25 + 0.45 * clamp( fadeP, 0.0, 1.0 );
    float clock = sceneAdvance * 0.6 + sceneTime * 0.12;
    float r = length( p );
    float a = atan( p.y, p.x );

    // The scene: the photo, but only where echoes have lit it.
    vec3 photo = img( uv );
    photo = mix( photo, photo * imgPalette( hue * 0.159 + 0.5 ) * 1.6, 0.25 );
    // Echo detail: the edges of the photo return stronger (the treble).
    vec2  e = vec2( 1.5 ) / resolution;
    float edge = length( vec2( dot( img( uv + vec2( e.x, 0.0 ) ) - img( uv - vec2( e.x, 0.0 ) ), vec3( 0.333 ) ),
                               dot( img( uv + vec2( 0.0, e.y ) ) - img( uv - vec2( 0.0, e.y ) ), vec3( 0.333 ) ) ) )
                 * 5.0;
    edge = clamp( edge, 0.0, 1.0 ) * clamp( audioHigh * 2.0, 0.0, 1.0 );

    // Pings: several rings in flight at once, each on its own phase; a
    // ring lights the photo at its front and leaves a fading wake behind.
    float lit = 0.0;
    float front = 0.0;
    for ( int k = 0; k < 5; ++k )
    {
        float fk = float( k );
        float ph = fract( clock * rate + fk * 0.2 );
        float rr = ph * 1.2;   // ring radius
        float behind = rr - r; // >0 inside the ring (already passed)
        float wake = exp( -max( behind, 0.0 ) / fade_len ) * step( 0.0, behind );
        float ring_line = exp( -abs( behind ) * 40.0 );
        // Angular texture on the ring: the echo is not uniform.
        float ang_mod = 0.8 + 0.2 * sin( a * 12.0 + fk * 2.0 + clock );
        lit = max( lit, wake * ang_mod * ( 1.0 - smoothstep( 0.85, 1.0, ph ) ) );
        front += ring_line * ( 1.0 - smoothstep( 0.85, 1.0, ph ) ) * smoothstep( 0.0, 0.08, ph );
    }
    // The kick ping: an extra bright ring that leaves the centre with the kick.
    float kick_way = fract( clock * rate * 2.0 );
    float kick_ring = exp( -abs( r - kick_way * 1.25 ) * 30.0 ) * smoothstep( 0.0, 0.08, kick_way ) * audioKick;
    vec3  ring_col = mix( vec3( 0.4, 1.0, 0.7 ), imgPalette( hue * 0.159 + 0.35 ), 0.4 );
    vec3  col = photo * lit * 1.2 + photo * edge * lit * 0.8;
    col += ring_col * front * 0.6 + ring_col * kick_ring * 1.5;
    // The emitter at the centre hums with the bass; a faint grid of the sonar display.
    col += ring_col * exp( -r * 12.0 ) * ( 0.3 + 1.0 * clamp( audioBass, 0.0, 1.0 ) );
    float grid = smoothstep( 0.003, 0.0, abs( fract( r * 5.0 ) - 0.5 ) - 0.49 ) * 0.06
                 + smoothstep( 0.003, 0.0, abs( fract( a * 1.9098593 ) - 0.5 ) - 0.49 ) * 0.04 * step( 0.1, r );
    col += ring_col * grid;
    col += ring_col * 0.015;
    col *= 0.75 + 0.5 * audioLevel;

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
