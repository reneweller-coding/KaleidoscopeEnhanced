#version 330 core
/*****************************************************************************\
 *                              KintsugiGoldSeams.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  KINTSUGI GOLD SEAMS: a bowl that was broken and mended with gold.
 *
 *  The crack network is a Voronoi seam field over the bowl; over the scene arc the breaks spread outward from the
 *  first fracture and the gold flows into them behind the spreading front, so the piece is whole, then broken, then
 *  mended -- one continuous sweep with no cut.  The glaze is the photo; the treble is the gold catching the light,
 *  the kick a glint running along one seam.  Camera fixed above the bowl.
 *
 *  Audio Reactivity:
 *    sceneProgress -> the break spreads and the gold follows (the arc)
 *    audioHigh     -> the gold's sheen (light)
 *    audioKick     -> a glint travelling one seam (light)
 *    audioSwell    -> the room light on the glaze (slow)
 *    audioLevel    -> brightness
 *
 *  Per-activation variety: shardsP, goldP, hueP.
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
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.

uniform float shardsP; ///< Shards knob, 0..1.
uniform float goldP;   ///< Gold knob, 0..1.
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
    p = vec2( dot( p, vec2( 127.1, 311.7 ) ), dot( p, vec2( 269.5, 183.3 ) ) );
    return fract( sin( p ) * 43758.5453 );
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
        p = p * 2.03 + 3.1;
        a *= 0.5;
    }
    return v;
}

/**  Voronoi seam distance and the id of the nearer cell.
 *
 * @param x       The point. (in)
 * @param seam    Receives the distance to the seam. (out)
 * @param id      Receives the nearer cell's id. (out)
 * @param centre  Receives its centre. (out)
 **/
void voronoi( vec2 x, out float seam, out float id, out vec2 centre )
{
    vec2  n = floor( x ), f = fract( x );
    float d1 = 8.0, d2 = 8.0;
    id = 0.0;
    centre = vec2( 0.0 );
    for ( int j = -1; j <= 1; ++j )
        for ( int i = -1; i <= 1; ++i )
        {
            vec2  g = vec2( float( i ), float( j ) );
            vec2  h = hash22( n + g );
            vec2  r = g + h - f;
            float d = dot( r, r );
            if ( d < d1 )
            {
                d2 = d1;
                d1 = d;
                id = h.x;
                centre = n + g + h;
            }
            else if ( d < d2 )
            {
                d2 = d;
            }
        }
    seam = sqrt( d2 ) - sqrt( d1 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  uv = gl_FragCoord.xy / resolution;
    vec2  p = ( uv - 0.5 ) * vec2( aspect, 1.0 );

    float hue = ( hueP > 0.001 ) ? hueP : 0.0;
    float shards = 3.5 + 3.5 * clamp( shardsP, 0.0, 1.0 );
    float gold_w = 0.5 + 0.8 * clamp( goldP, 0.0, 1.0 );
    float light = 0.6 + 0.6 * clamp( audioSwell, 0.0, 1.0 );
    float hi = clamp( audioHigh * 2.0, 0.0, 1.0 );
    float prog = clamp( sceneProgress, 0.0, 1.0 );
    float clock = sceneAdvance * 0.5 + sceneTime * 0.1;

    // The table under the bowl.
    vec3 table = img( uv * 0.8 + 0.1 ) * mix( vec3( 0.2, 0.16, 0.12 ), imgPalette( hue * 0.159 + 0.08 ) * 0.3, 0.4 );
    table *= 0.6 + 0.4 * fbm( p * 9.0 );
    vec3 col = table * light * 0.7;

    // The bowl: a disc with a rim, seen from above and slightly tilted.
    vec2  q = p * vec2( 1.0, 1.12 );
    float r = length( q );
    float bowl_r = 0.4;
    float in_bowl = smoothstep( bowl_r, bowl_r - 0.006, r );
    if ( in_bowl > 0.002 )
    {
        // The glaze: the photo, soft, with a wheel-thrown ring texture.
        vec3 glaze = img( clamp( q * 1.1 + 0.5, 0.0, 1.0 ) )
                     * mix( vec3( 0.75, 0.78, 0.8 ), imgPalette( hue * 0.159 + 0.5 ), 0.3 );
        glaze *= 0.72 + 0.35 * sin( r * 90.0 );
        glaze *= 0.8 + 0.35 * fbm( q * 20.0 );
        // Curvature shading: the bowl dips away from the light.
        float dome = sqrt( max( 1.0 - ( r / bowl_r ) * ( r / bowl_r ), 0.0 ) );
        glaze *= 0.5 + 0.75 * dome;
        // Rim highlight.
        glaze += vec3( 1.0, 0.98, 0.95 ) * smoothstep( 0.02, 0.0, abs( r - bowl_r + 0.012 ) ) * 0.5;
        vec3 bowl = glaze * light;

        // The crack network.  The break starts at one point and spreads;
        // a seam exists once the front has passed its own position.
        vec2  origin = vec2( -0.13, 0.1 );
        float seam, id;
        vec2  centre;
        voronoi( q * shards + 3.7, seam, id, centre );
        float from_origin = length( ( centre / shards ) - origin );
        // The front: it sweeps outward over the first half of the arc.
        float front = smoothstep( 0.0, 0.55, prog ) * 0.9;
        float broken = smoothstep( front + 0.06, front - 0.06, from_origin );
        // The gold follows the break, a little behind it.
        float gold_front = smoothstep( 0.12, 0.75, prog ) * 0.95;
        float mended = smoothstep( gold_front + 0.06, gold_front - 0.06, from_origin );
        // The seam itself: a dark line, widened where the gold has arrived.
        float w = 0.024 * gold_w;
        float crack = smoothstep( w * 1.6, w * 0.5, seam ) * broken;
        float gold = smoothstep( w * 1.35, w * 0.35, seam ) * mended;
        // A wandering edge, so the break is not a clean Voronoi line.
        float edge_noise = ( fbm( q * 26.0 ) - 0.5 ) * w * 1.2;
        crack = smoothstep( w * 1.6, w * 0.5, seam + edge_noise ) * broken;
        gold = smoothstep( w * 1.35, w * 0.35, seam + edge_noise ) * mended;
        // Dark crack, then the gold laid into it.
        bowl = mix( bowl, bowl * 0.25, crack );
        vec3 gold_col = mix( vec3( 1.0, 0.78, 0.3 ), imgPalette( hue * 0.159 + 0.12 ), 0.3 );
        // The gold is not flat: it has a bright core and a warm edge.
        float core = smoothstep( w * 0.85, w * 0.15, seam + edge_noise ) * mended;
        bowl = mix( bowl, gold_col * ( 1.1 + 0.6 * light ), gold );
        bowl += gold_col * core * ( 0.8 + 1.4 * hi ) * 1.3;
        // A glint travelling along the seams on the kick: a bright band
        // that sweeps by angle, so it runs round the bowl.
        float a = atan( q.y, q.x );
        float sweep = pow( 0.5 + 0.5 * cos( a - clock * 1.6 ), 22.0 );
        bowl += gold_col * gold * sweep * ( 0.3 + 1.6 * audioKick );
        // Each shard sits a hair differently, so the light catches them apart.
        bowl *= 0.9 + 0.2 * hash21( vec2( id, id * 3.1 ) ) * broken;
        col = mix( col, bowl, in_bowl );
    }
    // The bowl's shadow on the table.
    col *= 1.0
           - 0.35
                 * smoothstep( bowl_r + 0.08, bowl_r - 0.02,
                               length( ( p - vec2( 0.02, -0.03 ) ) * vec2( 1.0, 1.12 ) ) );
    // x1.90 (17.10.2026): the screen showed 0.029 of full brightness on the average, after the auto
    // exposure -- a few lights in the black.  Aimed at about 0.055: still night, but there is something to see.
    col *= ( 0.9 + 0.2 * audioLevel ) * 1.90;

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
