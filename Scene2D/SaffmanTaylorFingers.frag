#version 330 core
/*****************************************************************************\
 *                              SaffmanTaylorFingers.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SAFFMAN-TAYLOR FINGERS: viscous fingering in a Hele-Shaw cell.
 *
 *  A less viscous fluid (the photo) is pushed into a more viscous one (the palette) between two plates; the
 *  interface is unstable and grows fingers that split at their tips.  The pattern grows over the scene arc -- the
 *  radius expands and higher modes (the tip splits) come in later, all continuous; the swell is the injection
 *  pressure (a slow modulation of the growth), the kick lights the interface, the bass the injection port. Camera
 *  still.
 *
 *  Audio Reactivity:
 *    sceneProgress -> growth (the arc)
 *    audioSwell    -> pressure (slow modulation of the radius)
 *    audioKick     -> interface light (light)
 *    audioBass     -> injection glow (light)
 *    audioLevel    -> brightness
 *
 *  Per-activation variety: modesP, splitP, hueP.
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
uniform float sceneProgress;  ///< Progress through this scene's solo time, 0..1.
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.

uniform float modesP; ///< Modes knob, 0..1.
uniform float splitP; ///< Split knob, 0..1.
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

/**  The interface radius at angle a for growth g (0..1).
 *
 * @param a      Angle (radians). (in)
 * @param g      Growth, 0..1. (in)
 * @param modes  Number of modes. (in)
 * @param split  Tip splitting. (in)
 *
 * @return
 *   The radius.
 **/
float interfaceR( float a, float g, float modes, float split )
{
    float R = 0.05 + 0.75 * g;
    float r = R;
    // Low modes grow first, higher modes later (tip splitting).
    for ( int n = 3; n < 24; ++n )
    {
        float fn = float( n );
        if ( fn > modes )
            break;
        float onset = clamp( ( fn - 3.0 ) / modes, 0.0, 1.0 ) * 0.8;
        float amp = smoothstep( onset, onset + 0.35, g ) * ( 0.18 / sqrt( fn ) ) * R
                    * ( 0.6 + 0.8 * hash11( fn * 3.1 ) ) * split;
        r += amp * cos( fn * a + hash11( fn * 7.7 ) * 6.28 + 0.3 * sin( g * 3.0 + fn ) );
    }
    return r;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  p = ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( aspect, 1.0 );

    float hue = ( hueP > 0.001 ) ? hueP : 0.0;
    float modes = 8.0 + 14.0 * clamp( modesP, 0.0, 1.0 );
    float split = 0.6 + 0.8 * clamp( splitP, 0.0, 1.0 );
    float g = clamp( sceneProgress, 0.0, 1.0 ) * ( 0.85 + 0.15 * clamp( audioSwell, 0.0, 1.0 ) );
    float r = length( p );
    float a = atan( p.y, p.x );

    float ri = interfaceR( a, g, modes, split );
    // Signed distance-ish: inside the fingers (the injected fluid) or outside.
    float inside = smoothstep( 0.006, -0.006, r - ri );
    // Injected fluid: the photo, seen through the glass plate, with the
    // flow lines radial; the outer fluid: the palette, viscous and dark.
    vec2 flow_uv = vec2( fract( a / 6.2831853 + 0.5 ), clamp( r / max( ri, 1e-3 ), 0.0, 1.0 ) );
    vec3 inner = img( vec2( p.x / aspect + 0.5, p.y + 0.5 ) ) * 1.2;
    inner = mix( inner, inner * imgPalette( hue * 0.159 + 0.1 ) * 1.6, 0.25 );
    inner *= 0.8 + 0.2 * sin( flow_uv.y * 40.0 - sceneAdvance * 0.5 );
    vec3 outer = imgPalette( hue * 0.159 + 0.55 ) * 0.9 + 0.12;
    outer *= 0.85 + 0.15 * sin( r * 50.0 + a * 3.0 );
    vec3 col = mix( outer, inner, inside );
    // The interface: a bright meniscus line, lit on the kick.
    float line = exp( -abs( r - ri ) * 90.0 );
    col += imgPalette( hue * 0.159 + 0.9 ) * line * ( 0.4 + 1.2 * audioKick );
    // The injection port at the centre glows with the bass.
    col += imgPalette( hue * 0.159 + 0.0 ) * exp( -r * 18.0 ) * ( 0.3 + 1.2 * clamp( audioBass, 0.0, 1.0 ) );
    // Plate edge vignette.
    col *= 0.85 + 0.15 * ( 1.0 - smoothstep( 0.7, 1.0, r ) );
    col *= 0.75 + 0.5 * audioLevel;

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
