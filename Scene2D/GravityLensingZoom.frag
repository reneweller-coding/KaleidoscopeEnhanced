#version 330 core
/*****************************************************************************\
 *                              GravityLensingZoom.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  GRAVITY LENSING ZOOM: an endless zoom into the photo through a chain of gravitational lenses.
 *
 *  The picture lives in log-polar space and repeats every zoom period, so the fall never ends and never wraps
 *  visibly; along the way point-mass lenses sit at fixed places in that space, each bending the picture into an
 *  Einstein ring and a pair of arcs.  The lens masses swell slowly with the music; the bass lights the rings,
 *  nothing fast moves the picture.
 *
 *  Audio Reactivity:
 *    sceneAdvance -> the fall (music-paced, periodic)
 *    audioSwell   -> lens mass (slow: rings widen on builds)
 *    audioBass    -> ring glow (light)
 *    audioKick    -> arcs flash (light)
 *    audioLevel   -> overall brightness
 *
 *  Per-activation variety: zoomP (fall rate), massP (base mass), hueP.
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
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.

uniform float zoomP; ///< Zoom knob, 0..1.
uniform float massP; ///< Mass knob: base mass, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  p = ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( aspect, 1.0 );

    float       hue = ( hueP > 0.001 ) ? hueP : 0.0;
    const float L = 1.6; // zoom period in log-radius
    float       zoom = sceneAdvance * 0.2 * ( zoomP > 0.05 ? zoomP : 1.0 ) + sceneTime * 0.03;
    float       m = floor( zoom / L );
    float       zf = zoom - m * L;

    // Picture space: the pixel scaled by the zoom.  Lenses sit at fixed
    // places per period; we handle the current period and its neighbours.
    vec2 q = p * exp( -zf ); // shrink as we fall in
    // Small masses: the Einstein radius must stay well below the lens
    // spacing, or the whole picture collapses into one deflection.
    float mass = ( 0.006 + 0.008 * clamp( massP, 0.0, 1.0 ) ) * ( 1.0 + 0.6 * clamp( audioSwell, 0.0, 1.0 ) );

    vec2  uvq = q;
    float ring_glow = 0.0, arc_glow = 0.0;
    for ( int k = -1; k <= 2; ++k )
    {
        float per = m + float( k );
        // One lens per period, on a ring of radius exp(-... ) scaled to this
        // period: they line up along the fall like beads.
        float scale = exp( -float( k ) * L );
        float ang = hash11( per * 3.7 ) * 6.2831853;
        vec2  c = vec2( cos( ang ), sin( ang ) ) * 0.25 * scale;
        // The outermost lens goes out before the wrap drops it, the innermost comes in from nothing: its place in
        // the fall, kk, runs from 2 (just entered, a point at the centre) to -2 (about to be dropped).  A point mass
        // deflects everything, however far away -- the lens of the period before bent the whole visible picture by
        // more than its own width, and at every wrap of the zoom (every 46 s at rest) it left the sum at full
        // strength: the picture was another one from one frame to the next (the show under music without a beat,
        // where a scene stands for minutes; Tools/fade_screen.py, 03.12.2026).
        float kk = float( k ) - zf / L;
        float lens_w = smoothstep( -2.0, -1.0, kk ) * ( 1.0 - smoothstep( 1.0, 2.0, kk ) );
        float theta_e2 = mass * scale * scale * lens_w; // Einstein radius^2 at this scale
        vec2  d = uvq - c;
        float dd = max( dot( d, d ), 1e-6 );
        // Point-mass deflection: the source position is the image minus
        // theta_e^2 * d / |d|^2.
        uvq -= theta_e2 * d / dd;
        float theta_e = sqrt( theta_e2 );
        float rr = sqrt( dd );
        // The glow by the lens's size ON SCREEN ( scale * exp( zf ) ), not by its size in the picture's own space:
        // by `scale` alone every lens glowed e^L = five times as bright from the frame of the wrap on, where its k
        // steps down by one (what was left of the jump once the outer lens faded: 10.5 times the neighbourhood).
        float seen = scale * exp( zf - 0.5 * L );
        ring_glow += exp( -abs( rr - theta_e ) / ( theta_e * 0.25 + 1e-4 ) ) * seen * lens_w;
        arc_glow += exp( -abs( rr - theta_e * 1.6 ) / ( theta_e * 0.4 + 1e-4 ) ) * seen * 0.4 * lens_w;
    }

    // Endless zoom by layered copies of the photo: copy k has size
    // s0 * exp(zf + k L); it fades in while small and out while large, and at
    // the wrap of zf layer k becomes layer k+1 with the same size, so the
    // fall never ends and never jumps.  Mipmapped, no log-polar aliasing.
    // Endless zoom: the photo wrapped on a tunnel (angle, log radius) with
    // the log-radius period EQUAL to the zoom period L, so the wrap of the
    // zoom is exact -- a period of anything else flickered at every wrap.
    // The lensed coordinates go in, so the rings bend the tunnel.
    float lr = log( length( uvq ) + 1e-4 );
    float an = atan( uvq.y, uvq.x ) * 0.15915494;
    // (there and back within one period: neither the photo's edges nor the wrap shows)
    vec2 uv = abs( fract( vec2( an * 2.0 + lr / L, lr / L ) ) * 2.0 - 1.0 );
    vec3 tex = img( uv );
    vec3 col = tex * ( 0.45 + 0.4 * audioLevel ) * mix( vec3( 1.0 ), imgPalette( hue * 0.159 + 0.6 ) * 1.6, 0.25 );
    // Depth: the far centre darkens (fog rises with distance, correct sign).
    col *= smoothstep( 0.0, 0.3, length( p ) ) * ( 1.0 - 0.3 * smoothstep( 0.6, 1.1, length( p ) ) );

    col += imgPalette( hue * 0.159 + 0.9 ) * ring_glow * ( 1.2 + 2.0 * audioBass );
    col += imgPalette( hue * 0.159 + 0.5 ) * arc_glow * ( 0.8 + 2.0 * audioKick );
    col *= 1.0 - 0.45 * smoothstep( 0.55, 1.1, length( p ) );

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
