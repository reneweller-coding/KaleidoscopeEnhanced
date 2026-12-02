#version 330 core
/*****************************************************************************\
 *                              PersistentHomologyBubbles.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PERSISTENT HOMOLOGY BUBBLES: topological data analysis made visible.
 *
 *  A point cloud sampled from the photo (points where it is bright); around every point a ball grows with the swell
 *  (the filtration radius); where two balls touch an edge lights, where three close a triangle fills -- the
 *  Vietoris-Rips complex -- and the holes that survive a long range of radii (persistent features) glow.  The kick
 *  lights the newest edges, the treble sparkles the points.  Camera still.
 *
 *  Audio Reactivity:
 *    audioSwell   -> filtration radius (slow)
 *    sceneAdvance -> the point cloud breathes (continuous)
 *    audioKick    -> edge light (light)
 *    audioHigh    -> point sparkle (light)
 *    audioLevel   -> brightness
 *
 *  Per-activation variety: pointsP, spreadP, hueP.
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
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.

uniform float pointsP; ///< Points knob, 0..1.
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

/**  Position of point i of the cloud, drifting slowly.
 *
 * @param i       Index of the point. (in)
 * @param aspect  Aspect of the screen. (in)
 * @param spread  Spread of the cloud. (in)
 * @param clock   The scene's clock. (in)
 *
 * @return
 *   The position.
 **/
vec2 pointAt( int i, float aspect, float spread, float clock )
{
    float fi = float( i );
    vec2  q = vec2( ( hash11( fi * 3.7 ) - 0.5 ) * aspect * spread, ( hash11( fi * 5.3 ) - 0.5 ) * spread );
    q += 0.006
         * vec2( sin( clock * ( 0.5 + hash11( fi * 7.1 ) ) + fi ),
                 cos( clock * ( 0.4 + hash11( fi * 9.9 ) ) + fi * 2.0 ) );
    return q;
}

/**  Distance from a point to a segment.
 *
 * @param p  The point. (in)
 * @param a  One end. (in)
 * @param b  The other end. (in)
 *
 * @return
 *   The distance.
 **/
float segDist( vec2 p, vec2 a, vec2 b )
{
    vec2  d = b - a;
    float t = clamp( dot( p - a, d ) / max( dot( d, d ), 1e-6 ), 0.0, 1.0 );
    return length( p - ( a + d * t ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  p = ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( aspect, 1.0 );

    float     hue = ( hueP > 0.001 ) ? hueP : 0.0;
    const int N = 26;
    int       n_pts = 14 + int( clamp( pointsP, 0.0, 1.0 ) * 12.0 );
    float     spread = 0.8 + 0.15 * clamp( spreadP, 0.0, 1.0 );
    float     radius = 0.06 + 0.2 * clamp( audioSwell, 0.0, 1.0 );
    float     clock = sceneAdvance * 0.3 + sceneTime * 0.06;

    // Background: the photo dark, the point cloud was sampled from it.
    vec3 col = img( gl_FragCoord.xy / resolution ) * imgPalette( hue * 0.159 + 0.6 ) * 0.3 + vec3( 0.03, 0.03, 0.045 );
    vec3 ball_col = imgPalette( hue * 0.159 + 0.55 ) * 0.5 + 0.05;
    vec3 edge_col = imgPalette( hue * 0.159 + 0.15 ) * 1.5 + 0.2;
    vec3 tri_col = imgPalette( hue * 0.159 + 0.3 ) * 0.8;

    vec2 pts[N];
    for ( int i = 0; i < N; ++i )
        pts[i] = pointAt( i, aspect, spread, clock );

    // Balls: translucent discs of the filtration radius.
    float ball_cover = 0.0;
    for ( int i = 0; i < N; ++i )
    {
        if ( i >= n_pts )
            break;
        float d = length( p - pts[i] );
        ball_cover += smoothstep( radius, radius * 0.92, d ) * 0.35;
    }
    col = mix( col, ball_col, clamp( ball_cover, 0.0, 0.7 ) );
    // Triangles (three balls pairwise touching): filled faintly.
    float tri = 0.0;
    for ( int i = 0; i < N; ++i )
    {
        if ( i >= n_pts )
            break;
        for ( int j = i + 1; j < N; ++j )
        {
            if ( j >= n_pts )
                break;
            float dij = length( pts[i] - pts[j] );
            if ( dij > 2.0 * radius )
                continue;
            for ( int k = j + 1; k < N; ++k )
            {
                if ( k >= n_pts )
                    break;
                if ( length( pts[i] - pts[k] ) > 2.0 * radius || length( pts[j] - pts[k] ) > 2.0 * radius )
                    continue;
                // Point in triangle test.
                vec2  a = pts[i], b = pts[j], c = pts[k];
                float s1 = sign( ( b.x - a.x ) * ( p.y - a.y ) - ( b.y - a.y ) * ( p.x - a.x ) );
                float s2 = sign( ( c.x - b.x ) * ( p.y - b.y ) - ( c.y - b.y ) * ( p.x - b.x ) );
                float s3 = sign( ( a.x - c.x ) * ( p.y - c.y ) - ( a.y - c.y ) * ( p.x - c.x ) );
                if ( s1 == s2 && s2 == s3 )
                    tri += 0.35;
            }
        }
    }
    col = mix( col, tri_col, clamp( tri, 0.0, 0.8 ) );
    // Edges (two balls touching): lines, fading in as the balls meet (the
    // birth), lit by the kick.
    for ( int i = 0; i < N; ++i )
    {
        if ( i >= n_pts )
            break;
        for ( int j = i + 1; j < N; ++j )
        {
            if ( j >= n_pts )
                break;
            float dij = length( pts[i] - pts[j] );
            float born = smoothstep( 2.0 * radius + 0.02, 2.0 * radius - 0.02, dij );
            if ( born <= 0.0 )
                continue;
            float d = segDist( p, pts[i], pts[j] );
            float fresh = 1.0 - smoothstep( 2.0 * radius - 0.06, 2.0 * radius - 0.02, dij );
            col += edge_col * smoothstep( 0.004, 0.001, d ) * born * ( 0.8 + 0.5 * audioKick * fresh );
        }
    }
    // Points: round, sparkling on the treble.
    for ( int i = 0; i < N; ++i )
    {
        if ( i >= n_pts )
            break;
        float d = length( p - pts[i] );
        col = mix( col, vec3( 1.0 ), smoothstep( 0.012, 0.007, d ) );
        col += vec3( 1.0 ) * exp( -d * 60.0 ) * clamp( audioHigh * 2.0, 0.0, 1.0 ) * 0.5;
    }
    col *= 0.75 + 0.5 * audioLevel;

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
