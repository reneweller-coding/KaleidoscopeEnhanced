#version 330 core
/*****************************************************************************\
 *                              SalarMirrorFlats.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SALAR MIRROR FLATS: the salt flat after rain -- a few centimetres of water over the crust make the largest
 *  mirror on Earth.
 *
 *  The sky is the photo; the flat mirrors it exactly, so the horizon vanishes; under the water the hexagonal salt
 *  crust shows through; walkers stand as round-headed silhouettes on the clock, mirrored too.  The cloud light is
 *  the swell, the treble is the glitter of ripples, the kick a far flash. Camera fixed at eye height.
 *
 *  Audio Reactivity:
 *    audioSwell   -> cloud light (slow)
 *    sceneAdvance -> walkers and ripples (continuous)
 *    audioHigh    -> ripple glitter (light)
 *    audioKick    -> far lightning (light)
 *    audioLevel   -> brightness
 *
 *  Per-activation variety: crustP, walkersP, hueP.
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
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.

uniform float crustP;   ///< Crust knob, 0..1.
uniform float walkersP; ///< Walkers knob, 0..1.
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  Hexagonal crust: distance to the nearest cell edge (pointy-top hex).
 *
 * @param p  The point. (in)
 * @param s  Size of the cells. (in)
 *
 * @return
 *   The distance to the nearest edge.
 **/
float hexEdge( vec2 p, float s )
{
    vec2 r = vec2( 1.7320508, 3.0 ) * s;
    vec2 h = r * 0.5;
    vec2 a = mod( p, r ) - h;
    vec2 b = mod( p - h, r ) - h;
    vec2 gv = ( dot( a, a ) < dot( b, b ) ) ? a : b;
    vec2 ag = abs( gv );
    return max( ag.x, dot( ag, vec2( 0.5, 0.8660254 ) ) ) / ( 0.8660254 * s );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  p = ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( aspect, 1.0 );

    float hue = ( hueP > 0.001 ) ? hueP : 0.0;
    float crust = 0.4 + 0.6 * clamp( crustP, 0.0, 1.0 );
    int   n_walk = 2 + int( clamp( walkersP, 0.0, 1.0 ) * 4.0 );
    float light = 0.7 + 0.5 * clamp( audioSwell, 0.0, 1.0 );
    float clock = sceneAdvance * 0.2 + sceneTime * 0.04;
    float horizon = 0.0;

    // Sky: the photo, warm-lit; the mirror below is the same photo flipped.
    vec2 sky_uv = vec2( p.x / aspect + 0.5, abs( p.y - horizon ) * 1.6 + 0.05 );
    vec3 sky = img( clamp( sky_uv, 0.0, 1.0 ) ) * mix( vec3( 1.0 ), imgPalette( hue * 0.159 + 0.6 ) * 1.5, 0.25 )
               * light;
    sky += vec3( 1.0, 0.95, 0.85 ) * exp( -abs( p.y - horizon ) * 6.0 ) * 0.25 * light;   // the bright band at the
                                                                                          // horizon
    sky += vec3( 1.0 ) * audioKick * 0.4 * exp( -length( p - vec2( 0.6, 0.15 ) ) * 3.0 ); // far lightning
    vec3 col = sky;
    if ( p.y < horizon )
    {
        // The mirror: the sky flipped, slightly darker, with the crust showing
        // through in perspective and glitter on the ripples.
        float d = horizon - p.y;                 // distance down the screen
        float persp = 1.0 / max( d * 8.0, 0.4 ); // ground perspective
        vec2  gp = vec2( p.x * persp * 3.0, persp * 1.0 + clock * 0.02 );
        float edge = hexEdge( gp, 0.5 );
        float crust_line = smoothstep( 0.86, 0.98, edge ) * smoothstep( 0.02, 0.2, d ) * crust;
        vec3  mirror = sky * 0.85;
        mirror = mix( mirror, vec3( 0.95, 0.95, 0.9 ) * light, crust_line * 0.18 * smoothstep( 0.5, 0.05, d ) );
        float ripple = pow( 0.5 + 0.5 * sin( p.x * 80.0 + d * 200.0 + clock * 6.0 ), 8.0 ) * smoothstep( 0.0, 0.15, d );
        mirror += vec3( 1.0 ) * ripple * ( 0.05 + 0.18 * clamp( audioHigh * 2.0, 0.0, 1.0 ) ) * light;
        col = mirror;
    }
    // Walkers: silhouettes (a round head on a body) far out on the flat,
    // moving slowly on the clock; each mirrored below the horizon.
    for ( int i = 0; i < 6; ++i )
    {
        if ( i >= n_walk )
            break;
        float fi = float( i );
        float x = ( fract( clock * ( 0.03 + 0.02 * hash11( fi * 3.1 ) ) + hash11( fi * 5.3 ) ) - 0.5 ) * aspect * 1.4;
        float dist = 0.3 + 0.6 * hash11( fi * 7.7 ); // 0 near .. 1 far
        float h = 0.16 * ( 1.0 - dist * 0.85 );
        float foot_y = horizon - 0.02 * ( 1.0 - dist );
        vec2  q = p - vec2( x, foot_y );
        float body = step( abs( q.x ), h * 0.18 ) * step( 0.0, q.y ) * step( q.y, h * 0.75 );
        float head = smoothstep( h * 0.14, h * 0.1, length( q - vec2( 0.0, h * 0.85 ) ) );
        float fig = max( body, head );
        vec2  qm = p - vec2( x, foot_y );
        qm.y = -qm.y;
        float body_m = step( abs( qm.x ), h * 0.18 ) * step( 0.0, qm.y ) * step( qm.y, h * 0.75 );
        float head_m = smoothstep( h * 0.14, h * 0.1, length( qm - vec2( 0.0, h * 0.85 ) ) );
        float fig_m = max( body_m, head_m ) * 0.7;
        col = mix( col, vec3( 0.05, 0.05, 0.07 ), max( fig, fig_m ) );
    }
    col *= 0.75 + 0.5 * audioLevel;

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
