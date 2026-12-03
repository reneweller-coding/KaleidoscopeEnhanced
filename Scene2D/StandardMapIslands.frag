#version 330 core
/*****************************************************************************\
 *                              StandardMapIslands.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  STANDARD MAP ISLANDS: Chirikov's standard map, the kicked rotor -- p -> p + K sin(theta), theta -> theta + p --
 *  as a phase portrait: every pixel is a starting point, coloured by where its orbit goes on average.
 *
 *  Islands of order (regular orbits on nested curves, chains of smaller islands around them) float in a chaotic sea
 *  of grain. The kick grows and shrinks with the music, so islands swell, break up into chains and drown, and rise
 *  again. Each orbit carries the photo's colour at its mean position.  A periodic field in both directions.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the kick strength K (continuous): calm music grows islands, loud music drowns them
 *    audioPhase      -> the portrait slides along the angle: the music carries the slide (integrated)
 *    audioKick       -> the island rims flash (light)
 *
 *  Knobs: kickP (the base kick), itersP (orbit length: finer grain, sharper islands), cellsP (periods on screen),
 *  hueP.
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
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).

uniform float kickP;  ///< Kick knob: the base kick, 0..1.
uniform float itersP; ///< Iters knob: orbit length: finer grain, sharper islands, 0..1.
uniform float cellsP; ///< Cells knob: periods on screen, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

/**  Mirror-repeat in the shader (the engine's textures mirror, the editor's repeat -- doing it here makes both
 * identical).
 *
 * @param uv  The coordinate, any range. (in)
 *
 * @return
 *   The coordinate mirror-repeated into 0..1.
 *
 * Identity inside [0,1].
 **/
vec2 mirrorUV( vec2 uv )
{
    return 1.0 - abs( fract( uv * 0.5 ) * 2.0 - 1.0 );
}
/**  The photo at a mip level: lod 0 is full detail, ~4 a soft field, ~7 broad masses.
 *
 * @param uv   Coordinate in the photo (mirror-repeated outside 0..1). (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The cross-faded photo colour (RGB).
 **/
vec3 imgLod( vec2 uv, float lod )
{
    uv = mirrorUV( uv );
    return ( interpolation * textureLod( tex0, uv, lod ) + ( 1.0 - interpolation ) * textureLod( tex1, uv, lod ) ).rgb;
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
    vec3  pc = imgLod( clamp( vec2( 0.5 ) + rad * vec2( cos( ang ), sin( ang ) ), 0.0, 1.0 ), 4.0 );
    float pg = dot( pc, vec3( 0.333 ) );
    return mix( vec3( pg ), pc, 0.55 + 0.45 * audioValence );
}

/**  Centred coordinates: y in -0.5..0.5, x scaled by the aspect.
 *
 * @return
 *   The pixel's centred coordinate (y in -0.5..0.5, x scaled by the aspect).
 **/
vec2 screenP()
{
    return ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( resolution.x / resolution.y, 1.0 );
}
/**  House finish: loudness brightness and the soft highlight roll-off.
 *
 * @param col  The scene's colour; written to fragColor after the finish. (in)
 **/
void finish( vec3 col )
{
    col *= 0.9 + 0.2 * audioLevel;
    vec3 t = max( col, 0.0 );
    t /= 1.0 + 0.35 * max( t.r, max( t.g, t.b ) );
    fragColor = vec4( clamp( t, 0.0, 1.0 ), 1.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float cells = 1.0 + floor( clamp( cellsP, 0.0, 0.999 ) * 2.0 );
    vec2  q = ( p * cells + 0.5 ) * 6.2831853;
    q.x += 0.25 * audioPhase + 0.012 * sceneTime;
    float K = 1.1 + 1.6 * ( 0.3 + 0.7 * clamp( kickP, 0.0, 1.0 ) ) * ( 0.6 + 0.6 * clamp( audioSwell, 0.0, 1.0 ) );
    int   n = 60 + int( 80.0 * clamp( itersP, 0.0, 1.0 ) );
    float th = q.x, pm = q.y;
    vec2  mean = vec2( 0.0 ), m2 = vec2( 0.0 );
    for ( int i = 0; i < 140; ++i )
    {
        if ( i >= n )
            break;
        pm += K * sin( th );
        th += pm;
        vec2 s = vec2( sin( th ), sin( pm ) ); // periodic observables of the orbit
        mean += s;
        m2 += s * s;
    }
    mean /= float( n );
    vec2 var = m2 / float( n ) - mean * mean;
    // regular orbits keep a sharp mean; chaotic ones wander everywhere (their means tend to zero, their spread to 1/2)
    float chaos = smoothstep( 0.25, 0.48, var.x + var.y - 0.5 * dot( mean, mean ) );
    vec2  uv = mean * 0.45 + 0.5;
    vec3  photo = imgLod( uv, 0.4 );
    vec3  tone = imgPalette( atan( mean.y, mean.x ) / 6.2831853 + 0.03 * audioPhase );
    vec3  island = mix( photo * 1.2, tone * 1.3, 0.3 );
    vec3  sea = imgLod( p * 0.7 + 0.5, 1.5 ) * 0.35 + tone * 0.06;
    vec3  col = mix( island, sea, chaos );
    float rim = abs( dFdx( chaos ) ) + abs( dFdy( chaos ) );
    col += mix( tone, vec3( 1.0 ), 0.5 ) * min( rim * 2.0, 1.0 ) * ( 0.2 + 0.5 * clamp( audioKick, 0.0, 1.0 ) );
    finish( col );
}
