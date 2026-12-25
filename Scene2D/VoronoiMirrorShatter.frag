#version 330 core
/*****************************************************************************\
 *                              VoronoiMirrorShatter.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  VORONOI MIRROR SHATTER: a mirror that breaks and mends over the scene's arc.
 *
 *  The picture is cut into Voronoi shards; each shard is a small kaleidoscope of the photo.  Along the arc
 *  (sceneProgress, which the drop regie can bend onto the drop) the shards drift apart, tilt and let the dark
 *  through, then close again -- a slow breakage, never a cut, so the drop lands on the moment the mirror is most
 *  open.  Shard edges catch light on the kick.
 *
 *  Audio Reactivity:
 *    sceneProgress  -> shatter and reassembly (staged, continuous)
 *    audioKick      -> shard edges flash (light)
 *    audioSwell     -> the gaps glow (slow)
 *    sceneAdvance   -> the shards' kaleidoscopes turn (continuous)
 *    audioLevel     -> brightness
 *
 *  Per-activation variety: shardsP (shard density), spreadP (how far apart), hueP.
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
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.

uniform float shardsP; ///< Shards knob: shard density, 0..1.
uniform float spreadP; ///< Spread knob, 0..1.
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
/**  Pseudo-random 2D vector (each 0..1) from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   Two pseudo-random numbers 0..1.
 **/
vec2 hash22( vec2 p )
{
    return vec2( hash21( p ), hash21( p + 19.7 ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  p = ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( aspect, 1.0 );

    float hue = ( hueP > 0.001 ) ? hueP : 0.0;
    float dens = 3.0 + 3.0 * clamp( shardsP, 0.0, 1.0 );
    float spread = 0.5 + 0.7 * clamp( spreadP, 0.0, 1.0 );
    // The arc: closed at the start, open in the middle, closed at the end.
    float open = pow( sin( clamp( sceneProgress, 0.0, 1.0 ) * 3.14159265 ), 1.5 );

    // Voronoi shards, each with its own drift direction; the shard that owns
    // this pixel is found in the DRIFTED layout, so the gaps are real gaps.
    vec2  c = p * dens;
    vec2  n = floor( c );
    float best = 1e9, second = 1e9;
    vec2  best_cell = n, best_centre = vec2( 0.0 );
    for ( int j = -2; j <= 2; ++j )
        for ( int i = -2; i <= 2; ++i )
        {
            vec2  g = n + vec2( float( i ), float( j ) );
            vec2  o = hash22( g );
            vec2  drift = ( hash22( g + 7.0 ) - 0.5 ) * 2.0 * spread * open;
            vec2  centre = g + o + drift;
            float d = dot( c - centre, c - centre );
            if ( d < best )
            {
                second = best;
                best = d;
                best_cell = g;
                best_centre = centre;
            }
            else if ( d < second )
                second = d;
        }
    float edge = sqrt( second ) - sqrt( best ); // distance to the shard border
    // Gap: as the shards drift apart, the border widens into dark.
    float gap_w = 0.02 + 0.22 * open;
    float in_shard = smoothstep( gap_w, gap_w + 0.05, edge );

    // Each shard is a small kaleidoscope of the photo: fold around the shard
    // centre, turn on the scene clock.
    vec2  q = c - best_centre;
    float n_sides = 4.0 + floor( hash21( best_cell + 3.3 ) * 4.0 );
    float rot = sceneAdvance * ( 0.1 + 0.2 * hash21( best_cell + 9.1 ) )
                * ( hash21( best_cell + 1.1 ) > 0.5 ? 1.0 : -1.0 );
    float a = atan( q.y, q.x ) + rot;
    float sector = 6.2831853 / n_sides;
    a = mod( a, sector );
    a = abs( a - sector * 0.5 );
    vec2 k = length( q ) * vec2( cos( a ), sin( a ) );
    // Tilt: an open shard shows the photo shifted (it has turned away).
    vec2 tilt = ( hash22( best_cell + 5.5 ) - 0.5 ) * 0.4 * open;
    vec2 uv = 1.0 - abs( fract( 0.5 * ( k * 0.25 + hash22( best_cell ) * 0.5 + tilt ) ) * 2.0 - 1.0 );
    vec3 tex = img( uv );
    vec3 tint = imgPalette( hue * 0.159 + hash21( best_cell + 2.2 ) * 0.3 );
    vec3 shard = mix( tex, tex * tint * 1.8, 0.35 ) * ( 0.7 + 0.5 * audioLevel );

    // Edges catch the light, harder on the kick; the gaps glow on the swell.
    float rim = exp( -max( edge - gap_w, 0.0 ) * 25.0 );
    vec3  gap_col = imgPalette( hue * 0.159 + 0.6 ) * ( 0.03 + 0.12 * clamp( audioSwell, 0.0, 1.0 ) ) * open;
    vec3  col = mix( gap_col, shard, in_shard );
    col += imgPalette( hue * 0.159 + 0.9 ) * rim * in_shard * ( 0.2 + 1.0 * audioKick );
    // A little photo showing through the gaps, darker (the wall behind).
    col += img( 1.0 - abs( fract( 0.5 * ( p * 0.3 + 0.5 ) ) * 2.0 - 1.0 ) ) * 0.08 * ( 1.0 - in_shard );

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
