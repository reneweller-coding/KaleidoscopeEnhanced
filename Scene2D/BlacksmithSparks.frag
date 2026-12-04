#version 330 core
/*****************************************************************************\
 *                              BlacksmithSparks.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  BLACKSMITH SPARKS: a glowing bar on the anvil under the hammer.
 *
 *  The bar's heat is the swell (it is drawn from the fire and cools), the kick is the hammer blow -- a flash on the
 *  bar and a burst of round sparks (light only: the sparks fly on the scene clock, the blow brightens them), the
 *  bass is the forge fire behind, the treble the scale flaking off as glints; the photo is the smithy wall and the
 *  bar's surface.  Camera fixed at the anvil.
 *
 *  Audio Reactivity:
 *    audioSwell   -> bar heat (slow)
 *    audioKick    -> hammer flash and spark brightness (light)
 *    audioBass    -> forge glow (light)
 *    audioHigh    -> scale glints (light)
 *    sceneAdvance -> spark flight (continuous)
 *    audioLevel   -> brightness
 *
 *  Per-activation variety: barP, sparkP, hueP.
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
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.

uniform float barP;   ///< Bar knob, 0..1.
uniform float sparkP; ///< Spark knob, 0..1.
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

/**  Black-body-like colour of a heat level.
 *
 * @param t  Heat, 0..1. (in)
 *
 * @return
 *   The colour (RGB).
 **/
vec3 heatCol( float t )
{
    return vec3( smoothstep( 0.0, 0.35, t ), smoothstep( 0.25, 0.75, t ), smoothstep( 0.6, 1.0, t ) )
           * ( 0.2 + 1.8 * t );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  p = ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( aspect, 1.0 );

    float hue = ( hueP > 0.001 ) ? hueP : 0.0;
    float bar_len = 0.35 + 0.2 * clamp( barP, 0.0, 1.0 );
    float sparks = 0.5 + 0.5 * clamp( sparkP, 0.0, 1.0 );
    float heat = 0.35 + 0.55 * clamp( audioSwell, 0.0, 1.0 );
    float bass = clamp( audioBass, 0.0, 1.0 );
    float clock = sceneAdvance * 0.8 + sceneTime * 0.15;
    vec2  anvil_top = vec2( 0.0, -0.12 );

    // The smithy: the photo dark, the forge fire glowing at the right with the bass.
    vec3  col = img( gl_FragCoord.xy / resolution ) * mix( vec3( 0.4 ), imgPalette( hue * 0.159 + 0.55 ) * 0.7, 0.5 )
                + 0.04;
    vec2  forge = vec2( 0.6, 0.15 );
    float fd = length( ( p - forge ) * vec2( 1.0, 1.3 ) );
    col += heatCol( 0.8 ) * ( smoothstep( 0.2, 0.17, fd ) * 0.6 + exp( -fd * 3.0 ) * 0.5 ) * ( 0.4 + 0.7 * bass );
    col *= 0.5 + 0.5 * exp( -length( p - anvil_top ) * 1.8 ) * ( 0.5 + heat ) + 0.2 * bass * exp( -fd * 2.0 );
    // The anvil: a dark mass under the bar.
    float anvil = step( abs( p.x ), 0.32 ) * step( p.y, anvil_top.y ) * step( anvil_top.y - 0.14, p.y )
                  * step( abs( p.x ) - 0.32 + ( anvil_top.y - p.y ) * 0.5, 0.0 );
    anvil = max( anvil, step( abs( p.x ), 0.14 ) * step( anvil_top.y - 0.42, p.y ) * step( p.y, anvil_top.y - 0.14 ) );
    col = mix( col, vec3( 0.12, 0.12, 0.13 ) * ( 0.6 + 0.4 * exp( -length( p - anvil_top ) * 3.0 ) ), anvil );
    col += heatCol( 0.7 ) * smoothstep( 0.01, 0.0, abs( p.y - anvil_top.y ) ) * step( abs( p.x ), 0.32 ) * heat * 0.3;
    // The bar: glowing along its length, hottest at the working end (left),
    // its surface the photo as scale; the hammer flash on the kick.
    vec2  bq = p - anvil_top - vec2( 0.0, 0.03 );
    float bar = step( abs( bq.y ), 0.028 ) * step( -bar_len, bq.x ) * step( bq.x, bar_len * 0.6 );
    float along = ( bq.x + bar_len ) / ( bar_len * 1.6 ); // 0 at the hot end
    float temp = heat * ( 1.0 - 0.6 * along );
    temp = clamp( temp + 0.35 * audioKick * ( 1.0 - along ), 0.0, 1.0 );
    vec3 bar_col = heatCol( temp );
    vec3 scale = img( fract( vec2( bq.x * 2.0 + 0.5, bq.y * 8.0 + 0.5 ) ) ) * 0.3;
    bar_col = mix( bar_col, scale, smoothstep( 0.5, 0.1, temp ) * 0.6 );
    bar_col *= 0.7 + 0.3 * sqrt( max( 1.0 - pow( bq.y / 0.028, 2.0 ), 0.0 ) );
    // Scale glints on the treble.
    vec2 gu = bq * 60.0;
    vec2 gc = floor( gu );
    vec2 gf = fract( gu ) - 0.5;
    vec2 go = vec2( hash21( gc + 1.3 ), hash21( gc + 5.9 ) ) - 0.5;
    bar_col += vec3( 1.0 ) * smoothstep( 0.2, 0.06, length( gf - go * 0.6 ) ) * step( 0.9, hash21( gc ) )
               * clamp( audioHigh * 2.0, 0.0, 1.0 ) * 0.6;
    col = mix( col, bar_col, bar );
    // The hammer: a head above the bar, dropping smoothly on the clock
    // (its strike is not synchronised to the kick: the kick is the light).
    float swing = 0.5 + 0.5 * cos( clock * 3.0 );
    vec2  hq = p - anvil_top - vec2( -bar_len * 0.7, 0.07 + 0.25 * swing );
    float head = step( abs( hq.x ), 0.05 ) * step( abs( hq.y ), 0.03 );
    float handle = step( abs( hq.x - 0.03 ), 0.008 ) * step( 0.0, hq.y ) * step( hq.y, 0.35 );
    col = mix( col, vec3( 0.2, 0.18, 0.16 ), max( head, handle ) );
    col += heatCol( 0.9 ) * head * ( 1.0 - swing ) * audioKick * 0.8;
    // Sparks: round, flying from the hot end on the clock, brightest on the kick.
    vec2 origin = anvil_top + vec2( -bar_len * 0.7, 0.03 );
    for ( int k = 0; k < 30; ++k )
    {
        float fk = float( k );
        float ph = fract( clock * ( 0.9 + 0.7 * hash11( fk * 3.1 ) ) + hash11( fk * 5.3 ) );
        float ang = 0.4 + ( hash11( fk * 7.7 ) - 0.5 ) * 2.6;
        float speed = 0.6 + 0.6 * hash11( fk * 9.1 );
        vec2  sp = origin + vec2( cos( ang ), sin( ang ) ) * ph * speed * 0.7 - vec2( 0.0, 1.0 * ph * ph );
        float d = length( p - sp );
        float spark = smoothstep( 0.007, 0.0025, d ) * ( 1.0 - ph ) * smoothstep( 0.0, 0.12, ph )
                      * sparks; // (04.12.2026: the phase starts over at full strength -- in one frame at every turn; it
                                // rises over some frames now)
        col += heatCol( 1.0 - ph * 0.6 ) * spark * ( 0.6 + 1.8 * audioKick )
               + heatCol( 0.8 ) * exp( -d * 70.0 ) * ( 1.0 - ph ) * smoothstep( 0.0, 0.12, ph ) * 0.3 * sparks;
    }
    col *= 0.75 + 0.5 * audioLevel;

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
