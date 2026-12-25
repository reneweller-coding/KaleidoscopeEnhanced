#version 330 core
/*****************************************************************************\
 *                              PhytoplanktonEddies.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PHYTOPLANKTON EDDIES: the ocean from orbit -- a spring bloom of plankton drawn out into the swirls of mesoscale
 *  eddies.
 *
 *  The photo is the ocean colour; the bloom is advected by a field of slowly turning vortices on the scene clock
 *  (Lamb-Oseen cores, incompressible), so the green filaments wind ever finer; the bloom strength is the swell, the
 *  treble is sun glitter on the sea, the bass deepens the blue.  Camera fixed high above.
 *
 *  Audio Reactivity:
 *    sceneAdvance -> the eddy field and advection (continuous)
 *    audioSwell   -> bloom strength (slow)
 *    audioHigh    -> sun glitter (light)
 *    audioBass    -> water depth colour (colour)
 *    audioLevel   -> brightness
 *
 *  Per-activation variety: eddiesP, windP, hueP.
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
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.

uniform float eddiesP; ///< Eddies knob, 0..1.
uniform float windP;   ///< Wind knob, 0..1.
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
        p = p * 2.03 + 5.0;
        a *= 0.5;
    }
    return v;
}

/**  Velocity of the eddy field at q (Lamb-Oseen vortices drifting slowly).
 *
 * @param q      The point. (in)
 * @param clock  The scene's clock. (in)
 * @param n      Number of eddies (up to 7). (in)
 *
 * @return
 *   The velocity.
 **/
vec2 eddyVel( vec2 q, float clock, int n )
{
    vec2 v = vec2( 0.0 );
    for ( int i = 0; i < 7; ++i )
    {
        if ( i >= n )
            break;
        float fi = float( i );
        vec2  c = vec2( ( hash11( fi * 3.7 ) - 0.5 ) * 1.8, ( hash11( fi * 5.3 ) - 0.5 ) * 1.1 )
                  + 0.08 * vec2( sin( clock * 0.2 + fi ), cos( clock * 0.17 + fi * 2.0 ) );
        float gamma = ( hash11( fi * 7.1 ) > 0.5 ? 1.0 : -1.0 ) * ( 0.15 + 0.15 * hash11( fi * 9.9 ) );
        float rc = 0.15 + 0.15 * hash11( fi * 2.3 );
        vec2  d = q - c;
        float r2 = dot( d, d );
        float vt = gamma * ( 1.0 - exp( -r2 / ( rc * rc ) ) ) / max( sqrt( r2 ), 1e-3 );
        v += vec2( -d.y, d.x ) / max( sqrt( r2 ), 1e-3 ) * vt;
    }
    return v;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  p = ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( aspect, 1.0 );

    float hue = ( hueP > 0.001 ) ? hueP : 0.0;
    int   n_eddies = 3 + int( clamp( eddiesP, 0.0, 1.0 ) * 4.0 );
    float wind = 0.3 + 0.7 * clamp( windP, 0.0, 1.0 );
    float clock = sceneAdvance * 0.4 + sceneTime * 0.08;
    float bloom_amt = 0.3 + 0.8 * clamp( audioSwell, 0.0, 1.0 );

    // Advect backward through the eddy field to find where this water came
    // from; the bloom pattern lives in that source coordinate.
    vec2 q = p;
    for ( int s = 0; s < 12; ++s )
    {
        q -= eddyVel( q, clock, n_eddies ) * 0.12 * wind;
    }
    q -= vec2( clock * 0.03 * wind, 0.0 );
    // Bloom: filaments of fbm in the source frame, threshold by the swell.
    float bloom = fbm( q * 3.0 + 7.0 ) * 0.7 + fbm( q * 9.0 ) * 0.3;
    bloom = smoothstep( 0.55 - 0.2 * bloom_amt, 0.75, bloom ) * bloom_amt;
    // Ocean colour: the photo as the sea surface (deep blue with the bass),
    // the bloom as milky green-turquoise.
    vec3 sea = img( 1.0 - abs( fract( 0.5 * ( q * 0.4 + 0.5 ) ) * 2.0 - 1.0 ) )
               * mix( vec3( 0.05, 0.2, 0.4 ), imgPalette( hue * 0.159 + 0.6 ), 0.4 ) * 1.5;
    sea = mix( sea, vec3( 0.02, 0.08, 0.25 ), clamp( audioBass, 0.0, 1.0 ) * 0.4 );
    vec3 bloom_col = mix( vec3( 0.3, 0.8, 0.6 ), imgPalette( hue * 0.159 + 0.3 ), 0.35 ) * 1.2;
    vec3 col = mix( sea, bloom_col, bloom );
    // Cloud shadows and sun glitter (round sparkles) on the treble.
    float cloud = smoothstep( 0.55, 0.75, fbm( p * 1.5 - clock * 0.05 + 3.0 ) );
    col *= 1.0 - 0.35 * cloud;
    vec2  gu = p * 120.0;
    vec2  gc = floor( gu );
    vec2  gf = fract( gu ) - 0.5;
    vec2  go = vec2( hash21( gc + 1.3 ), hash21( gc + 5.9 ) ) - 0.5;
    float glitter = smoothstep( 0.2, 0.05, length( gf - go * 0.6 ) ) * step( 0.97, hash21( gc ) ) * ( 1.0 - cloud );
    col += vec3( 1.0, 0.98, 0.9 ) * glitter * ( 0.1 + 0.9 * clamp( audioHigh * 2.0, 0.0, 1.0 ) )
           * smoothstep( 0.6, 0.0, length( p - vec2( 0.3, 0.2 ) ) );
    col *= 0.75 + 0.5 * audioLevel;

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
