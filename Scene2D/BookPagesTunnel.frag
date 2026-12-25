#version 330 core
/*****************************************************************************\
 *                              BookPagesTunnel.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  BOOK PAGES TUNNEL: a tunnel whose walls are the pages of a book, turning as we pass.
 *
 *  Each page is a leaf hinged on the tunnel's spine that turns steadily on the scene clock (which runs with the
 *  music's energy, never with a beat tracker, so a resync can never jolt the leaves), carrying the photo on one
 *  side and its palette negative on the other.  The flight down the spine is steady; the kick lights the edges.
 *
 *  Audio Reactivity:
 *    sceneAdvance  -> page angle and flight along the spine (continuous)
 *    audioKick     -> page edges flash (light)
 *    audioSwell    -> reading light (slow)
 *    audioLevel    -> brightness
 *
 *  Per-activation variety: pagesP (pages per unit), sizeP, hueP.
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
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.

uniform float pagesP; ///< Pages knob: pages per unit, 0..1.
uniform float sizeP;  ///< Size knob, 0..1.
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

/**  Intersect a ray with a rectangular page: a quad in the plane through the spine (the x axis at height 0, running
 * along z) tilted by angle `ang`.
 *
 * @param ro   Ray origin. (in)
 * @param rd   Ray direction. (in)
 * @param zc   Position of the page's spine along z. (in)
 * @param ang  Tilt of the page (radians). (in)
 * @param w    Half width of the page. (in)
 * @param h    Height of the page. (in)
 *
 * @return
 *   The ray parameter t (x) and the uv on the page (yz), or t < 0.
 *
 * Returns t, and uv on the page, or t < 0.
 **/
vec3 hitPage( vec3 ro, vec3 rd, float zc, float ang, float w, float h )
{
    // Page plane: contains the spine line (y = 0, z = zc) along x, rotated
    // about that line by ang; the page extends from the spine outward (v in
    // 0..h along the rotated direction) and along x in -w..w.
    vec3  dir_up = vec3( 0.0, cos( ang ), sin( ang ) );
    vec3  n = vec3( 0.0, -sin( ang ), cos( ang ) );
    vec3  o = vec3( 0.0, 0.0, zc );
    float denom = dot( rd, n );
    if ( abs( denom ) < 1e-4 )
        return vec3( -1.0 );
    float t = dot( o - ro, n ) / denom;
    if ( t < 0.0 )
        return vec3( -1.0 );
    vec3  hp = ro + rd * t;
    float u = hp.x;
    float v = dot( hp - o, dir_up );
    if ( abs( u ) > w || v < 0.0 || v > h )
        return vec3( -1.0 );
    return vec3( t, u / w * 0.5 + 0.5, v / h );
}

/**  Shade one page hit: the photo on the front, its palette negative on the back, a reading light from above, a
 * kick-lit edge, faint text lines.
 *
 * @param best     The hit: t (x) and the uv (yz). (in)
 * @param bestAng  Tilt of the hit page (radians). (in)
 * @param rd       Ray direction. (in)
 * @param hue      Hue of the light. (in)
 *
 * @return
 *   The page colour (RGB).
 **/
vec3 shadePage( vec3 best, float bestAng, vec3 rd, float hue )
{
    vec3  n = vec3( 0.0, -sin( bestAng ), cos( bestAng ) );
    float face = step( 0.0, -dot( rd, n ) );
    vec2  uv = best.yz;
    vec3  photo = img( vec2( uv.x, 1.0 - uv.y ) );
    vec3  pal = imgPalette( hue * 0.159 + 0.5 );
    vec3  back = mix( ( 1.0 - photo ) * pal * 1.3, pal, 0.4 ) * 1.5 + 0.12;
    vec3  col = mix( back, photo * 1.4 + imgPalette( hue * 0.159 + 0.3 ) * 0.15 + 0.08, face );
    float lit = 0.65 + 0.35 * abs( n.y );
    col *= lit * ( 0.85 + 0.17 * audioLevel ) * ( 0.85 + 0.35 * clamp( audioSwell, 0.0, 1.0 ) ); // (0.7 + 0.5 level
                                                                                                 // until 04.12.2026)
    vec2  e = min( uv, 1.0 - uv );
    float edge = exp( -min( e.x, e.y ) * 40.0 );
    col += imgPalette( hue * 0.159 + 0.9 ) * edge * ( 0.3 + 0.12 * audioKick ); // (1.0 until 04.12.2026, V7d)
    col *= 0.9 + 0.1 * pow( 0.5 + 0.5 * sin( uv.y * 120.0 ), 8.0 );
    float fog = 1.0 - exp( -best.x * 0.12 );
    return mix( col, imgPalette( hue * 0.159 + 0.6 ) * 0.25, clamp( fog, 0.0, 0.85 ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  p = ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( aspect, 1.0 );

    float hue = ( hueP > 0.001 ) ? hueP : 0.0;
    float spacing = 1.0 / ( 2.0 + 2.0 * clamp( pagesP, 0.0, 1.0 ) );
    float pw = 1.1 * ( sizeP > 0.05 ? sizeP : 1.0 ), ph = 0.9 * ( sizeP > 0.05 ? sizeP : 1.0 );
    float travel = sceneAdvance * 1.2 + sceneTime * 0.25;

    // Camera slightly above the spine, looking down the book.
    vec3 ro = vec3( 0.0, 0.35, 0.0 );
    vec3 rd = normalize( vec3( p.x, p.y - 0.1, 1.3 ) );

    // Pages ahead of the camera, each at its own angle: the scene clock
    // turns all of them steadily, each offset by its index so the tunnel is
    // a spiral of leaves.
    // The three nearest pages along the ray are shaded and laid over each other from the farthest on, each as far as
    // it is not faded: by its distance from the eye along the ray, by its spine's distance (as before), and in at the
    // far end of the 28 pages.  Since the evening of 04.12.2026; until then a page whose spine was 0.7 or more ahead
    // was drawn whole, the nearest of them alone -- but the leaves turn about a spine 0.78 away and are up to 1.08
    // tall (sizeP 1.2): a leaf swept through the eye, and the frame was its back, one colour (a flat frame now and
    // then on the catalogue bench with the event piece); and the close pages were laid over in the order of their
    // spines, not of their depth along the ray.
    // (Until 03.12.2026 only the nearest of the close pages was drawn.  The one behind it was skipped, and stood
    // there at once when the nearest left the ray: a whole page from one frame to the next, the bench with the event
    // piece.)
    float t1 = 1e9, t2 = 1e9, t3 = 1e9;
    vec3  h1 = vec3( -1.0 ), h2 = vec3( -1.0 ), h3 = vec3( -1.0 );
    float a1 = 0.0, a2 = 0.0, a3 = 0.0;
    float o1 = 0.0, o2 = 0.0, o3 = 0.0;
    float k0 = floor( travel / spacing );
    for ( int k = 0; k < 28; ++k )
    {
        float idx = k0 + float( k );
        float zc = idx * spacing - travel;
        if ( zc < 0.02 )
            continue;
        float ang = sceneAdvance * 1.1 + sceneTime * 0.2 + idx * 0.45 + hash11( idx * 3.1 ) * 0.3;
        vec3  h = hitPage( ro, rd, zc, ang, pw, ph );
        if ( h.x <= 0.0 )
            continue;
        float o = smoothstep( 0.15, 0.6, zc ) * smoothstep( 0.15, 0.55, h.x )
                  * ( 1.0 - smoothstep( 20.0 * spacing, 26.0 * spacing, zc ) );
        if ( h.x < t1 )
        {
            t3 = t2;
            h3 = h2;
            a3 = a2;
            o3 = o2;
            t2 = t1;
            h2 = h1;
            a2 = a1;
            o2 = o1;
            t1 = h.x;
            h1 = h;
            a1 = ang;
            o1 = o;
        }
        else if ( h.x < t2 )
        {
            t3 = t2;
            h3 = h2;
            a3 = a2;
            o3 = o2;
            t2 = h.x;
            h2 = h;
            a2 = ang;
            o2 = o;
        }
        else if ( h.x < t3 )
        {
            t3 = h.x;
            h3 = h;
            a3 = ang;
            o3 = o;
        }
    }

    // Between the pages: the book's far end -- the photo as an open spread,
    // dim, so no frame is ever black.
    vec2 fuv = 1.0
               - abs( fract( 0.5 * ( vec2( p.x * 0.4 + 0.5 + sceneAdvance * 0.005, p.y * 0.6 + 0.5 ) ) ) * 2.0 - 1.0 );
    vec3 bg = img( fuv ) * ( imgPalette( hue * 0.159 + 0.6 ) * 0.8 + 0.25 )
              + imgPalette( hue * 0.159 + 0.1 ) * exp( -length( p - vec2( 0.0, 0.1 ) ) * 3.0 ) * 0.5;

    vec3 col = bg;
    if ( h3.x > 0.0 && o3 > 0.002 )
        col = mix( col, shadePage( h3, a3, rd, hue ), o3 );
    if ( h2.x > 0.0 && o2 > 0.002 )
        col = mix( col, shadePage( h2, a2, rd, hue ), o2 );
    if ( h1.x > 0.0 && o1 > 0.002 )
        col = mix( col, shadePage( h1, a1, rd, hue ), o1 );

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
