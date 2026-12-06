#version 330 core
/*****************************************************************************\
 *                              PapercutShadowBox.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PAPERCUT SHADOW BOX: layered paper cut-outs in a lit box.
 *
 *  Six sheets stand one behind the other, each cut into a silhouette (hills, trees, waves -- from noise), each a
 *  little further from the light and therefore darker; the light behind is the photo, seen through the cut-outs, in
 *  the palette's colour.  The sheets slide past one another with parallax on the scene clock (a steady drift, never
 *  a jolt); the chroma tints the sheets, the swell lifts the backlight, and the kick lights the paper edges.
 *
 *  Audio Reactivity:
 *    sceneAdvance -> parallax drift (continuous)
 *    audioChroma  -> sheet tint via the palette (light)
 *    audioSwell   -> backlight (slow)
 *    audioKick    -> paper edges flash (light)
 *    audioLevel   -> brightness
 *
 *  Per-activation variety: layersP, cutP (cut roughness), hueP.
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
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.

uniform float layersP; ///< Layers knob, 0..1.
uniform float cutP;    ///< Cut knob: cut roughness.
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
        p = p * 2.03 + 11.0;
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
    int   n_layers = 4 + int( clamp( layersP, 0.0, 1.0 ) * 3.0 );
    float rough = 0.3 + 0.7 * clamp( cutP, 0.0, 1.0 );
    float drift = sceneAdvance * 0.06 + sceneTime * 0.012;

    // Backlight: the photo, blurred by sampling a coarse mip, warm.
    vec3 light = ( interpolation * textureLod( tex0, p * vec2( 0.5, 0.8 ) + 0.5, 3.0 ).rgb
                   + ( 1.0 - interpolation ) * textureLod( tex1, p * vec2( 0.5, 0.8 ) + 0.5, 3.0 ).rgb );
    light = light * imgPalette( hue * 0.159 + 0.1 ) * 2.5 * ( 0.7 + 0.6 * clamp( audioSwell, 0.0, 1.0 ) ) + 0.15;
    vec3 col = light;

    // Sheets from the back to the front: each a silhouette (everything below
    // a noisy skyline is paper), darker toward the front, with parallax.
    for ( int k = 0; k < 7; ++k )
    {
        if ( k >= n_layers )
            break;
        float fk = float( k );
        float depth = 1.0 - fk / float( n_layers ); // 1 back .. ~0 front
        float par = 0.03 + 0.12 * ( 1.0 - depth );  // front sheets drift more
        float x = p.x + drift * par * 6.0 + fk * 3.7;
        float skyline = -0.55 + 0.65 * depth + 0.22 * fbm( vec2( x * 1.5, fk ) ) * rough + 0.06 * sin( x * 7.0 + fk );
        float paper = 1.0 - smoothstep( skyline, skyline + 0.004, p.y );
        // Cut-out ornaments: holes in the paper (trees, windows) that let
        // the light through.
        float holes = smoothstep( 0.62, 0.7, fbm( vec2( x * 4.0, p.y * 6.0 + fk * 2.0 ) ) );
        paper *= 1.0 - holes * step( p.y, skyline - 0.05 );
        // Colour: dark paper, lit a little from the back by the layers behind.
        vec3 sheet = imgPalette( hue * 0.159 + 0.55 + 0.08 * fk ) * ( 0.08 + 0.35 * depth );
        // Edge light on the skyline, flashing on the kick.
        float edge = exp( -abs( p.y - skyline ) * 60.0 );
        sheet += imgPalette( hue * 0.159 + 0.95 ) * edge * ( 0.2 + 0.8 * audioKick ) * ( 0.3 + 0.7 * depth );
        col = mix( col, sheet, paper );
        // A faint glow bleeds around each sheet's edge from behind.
        col += light * exp( -max( p.y - skyline, 0.0 ) * 14.0 ) * 0.08 * ( 1.0 - paper );
    }
    col *= 0.7 + 0.5 * audioLevel;
    col *= 1.0 - 0.3 * smoothstep( 0.75, 1.15, length( p ) );

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
