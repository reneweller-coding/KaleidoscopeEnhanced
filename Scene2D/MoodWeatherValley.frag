#version 330 core
/*****************************************************************************\
 *                              MoodWeatherValley.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MOOD WEATHER VALLEY: a valley of the photo under weather that is the mood of the music.
 *
 *  Arousal is the wind -- the grass and the cloud drift faster, the trees lean (slowly, as a real gust builds);
 *  valence is the sun or the rain -- high valence clears the sky and warms the light, low valence brings cloud,
 *  rain as round falling drops and a cold cast. Both axes are slow, so the weather changes as weather does.  The
 *  kick is distant lightning in the cloud.  Camera fixed on the valley.
 *
 *  Audio Reactivity:
 *    audioArousal -> wind speed and lean (slow)
 *    audioValence -> sun vs rain, warmth (slow)
 *    sceneAdvance -> cloud and rain motion (continuous)
 *    audioKick    -> lightning in the cloud (light)
 *    audioLevel   -> brightness
 *
 *  Per-activation variety: hillsP, rainP, hueP.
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
uniform float audioArousal;   ///< Arousal of the music (energy, rhythm, brightness), 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

uniform float hillsP; ///< Hills knob, 0..1.
uniform float rainP;  ///< Rain knob, 0..1.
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
    vec3 col = ( interpolation * textureLod( tex0, puv, 4.0 ) + ( 1.0 - interpolation ) * textureLod( tex1, puv, 4.0 ) )
                   .rgb;
    float g = dot( col, vec3( 0.333 ) );
    return mix( vec3( g ), col, 0.55 + 0.45 * audioValence );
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  p = ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( aspect, 1.0 );

    float hue = ( hueP > 0.001 ) ? hueP : 0.0;
    float hills = 2.0 + 2.0 * clamp( hillsP, 0.0, 1.0 );
    float wind = 0.2 + 1.3 * clamp( audioArousal, 0.0, 1.0 );
    float sun = clamp( audioValence, 0.0, 1.0 );
    float rain_amt = ( 1.0 - sun ) * ( 0.5 + 0.5 * clamp( rainP, 0.0, 1.0 ) );
    // Where the wind has carried the clouds and the grass' waves: the scene's two clocks alone.  (With the wind's
    // strength as a factor -- sceneAdvance * wind * 0.3 -- everything it carries moved by the whole advance times
    // every change of the arousal: check_phase_products.py, 03.12.2026.  The strength stays where it is an
    // amplitude: the trees' lean, the grass' shimmer, the rain's slant.)
    float wind_pos = sceneAdvance * 0.25 + sceneTime * 0.05;

    // Sky: clear and warm when the valence is high, overcast when low.
    vec3  clear_sky = mix( vec3( 0.45, 0.7, 1.0 ), vec3( 1.0, 0.85, 0.6 ), ( 0.5 - p.y ) * 0.6 );
    vec3  cloud_col = mix( vec3( 0.35, 0.37, 0.42 ), imgPalette( hue * 0.159 + 0.6 ) * 0.5, 0.3 );
    float cloud = fbm( vec2( p.x * 1.5 - wind_pos, p.y * 3.0 ) + 2.0 );
    float cover = smoothstep( 0.7 - 0.6 * ( 1.0 - sun ), 0.9 - 0.4 * ( 1.0 - sun ), cloud );
    vec3  sky = mix( clear_sky, cloud_col * ( 0.7 + 0.5 * cloud ), cover );
    // The sun: a warm disc when the sky is clear.
    sky += vec3( 1.0, 0.9, 0.7 ) * exp( -length( p - vec2( 0.45, 0.3 ) ) * 6.0 ) * sun * ( 1.0 - cover * 0.8 );
    // Lightning in the cloud on the kick: a diffuse flash, not a cut.
    sky += vec3( 0.9, 0.9, 1.0 ) * cover * audioKick * 0.7 * ( 1.0 - sun ) * fbm( p * 5.0 + sceneAdvance );

    // Hills: layered ridges of the photo, nearer = lower and darker; the
    // trees on them lean with the wind (slow).
    vec3 col = sky;
    for ( int i = 0; i < 4; ++i )
    {
        float fi = float( i );
        if ( fi >= hills )
            break;
        float depth = 1.0 - fi / hills; // far = 1
        float lean = ( 0.3 + 0.7 * ( 1.0 - depth ) ) * ( wind - 0.2 ) * 0.06;
        float ridge = -0.05 - fi * 0.12
                      + 0.12 * fbm( vec2( ( p.x + lean * ( p.y + 0.5 ) ) * ( 1.5 + fi ) + fi * 7.0, 1.0 ) ) * depth;
        float m = step( p.y, ridge );
        vec2 huv = vec2( fract( p.x * 0.5 + lean * ( p.y + 0.5 ) + fi * 0.2 ), clamp( ( p.y + 0.5 ) * 0.8, 0.0, 1.0 ) );
        vec3  hill = img( huv ) * mix( vec3( 0.5 ), imgPalette( hue * 0.159 + 0.3 + fi * 0.1 ), 0.4 );
        hill *= 0.45 + 0.55 * ( 1.0 - depth );
        // Warmth with the sun, cold cast in rain.
        hill = mix( hill * vec3( 0.8, 0.9, 1.1 ), hill * vec3( 1.15, 1.0, 0.85 ), sun );
        // Aerial perspective toward the far ridges.
        hill = mix( hill, sky, depth * 0.55 );
        // Grass shimmer: the wind runs waves of light across the slope.
        hill *= 0.9 + 0.1 * sin( p.x * 30.0 - wind_pos * 8.0 + p.y * 10.0 ) * ( wind - 0.2 );
        col = mix( col, hill, m );
    }
    // Rain: round drops streaked by the wind, falling on the scene clock.
    if ( rain_amt > 0.02 )
    {
        vec2  rp = vec2( p.x + p.y * 0.25 * ( wind - 0.2 ), p.y + sceneAdvance * 1.5 + sceneTime * 0.3 );
        vec2  gu = rp * vec2( 60.0, 14.0 );
        vec2  cell = floor( gu );
        vec2  f = fract( gu ) - 0.5;
        vec2  off = vec2( hash21( cell + 3.1 ), hash21( cell + 7.7 ) ) - 0.5;
        vec2  d = ( f - off * 0.6 ) * vec2( 1.0, 0.25 );
        float drops = smoothstep( 0.2, 0.05, length( d ) ) * step( 1.0 - rain_amt * 0.6, hash21( cell ) );
        col = mix( col, vec3( 0.75, 0.8, 0.9 ), drops * 0.6 );
        col *= 1.0 - 0.15 * rain_amt;
    }
    col *= 0.75 + 0.5 * audioLevel;

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
