#version 330 core
/*****************************************************************************\
 *                              TapeReelEcho.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TAPE REEL ECHO: a reel-to-reel machine, the tape running from the supply reel over the heads to the take-up reel
 *  on the scene clock (the reels turn at the speeds their radii give them), the tape carrying the photo as its
 *  oxide; along the tape path the spectrum is printed as a bar graph at the record head and repeats, dimmer, at
 *  each playback head -- the echo.
 *
 *  The VU needles follow the level (slow-damped as a needle would), the kick lights the record lamp, the treble the
 *  head gap glint.  Camera fixed on the deck.
 *
 *  Audio Reactivity:
 *    sceneAdvance      -> reels and tape (continuous)
 *    audioSpectrum[32] -> the printed bars and their echoes (light)
 *    audioLevel        -> VU needles (smooth)
 *    audioKick         -> record lamp (light)
 *    audioHigh         -> head glint (light)
 *
 *  Per-activation variety: speedP, echoP, hueP.
 *
 *  @author René Weller
 */
out vec4          fragColor;     ///< The pixel's colour (output).
uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneAdvance;      ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float sceneTime;         ///< Seconds since this scene was activated.
uniform float audioAdvance;      ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                 ///< backwards).
uniform float audioSpectrum[32]; ///< Spectrum bands, 0..1.
uniform float audioKick;         ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioHigh;         ///< High band level, 0..1.
uniform float audioLevel;        ///< Overall loudness, 0..1.
uniform float audioSwell;        ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioChromaHue;    ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;      ///< Mood valence: 0 dark .. 1 bright.

uniform float speedP; ///< Speed knob, 0..1.
uniform float echoP;  ///< Echo knob, 0..1.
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

/**  Distance from a point to a segment, and the parameter there.
 *
 * @param p  The point. (in)
 * @param a  Start of the segment. (in)
 * @param b  Its end. (in)
 * @param t  Receives the parameter of the closest point, 0..1. (out)
 *
 * @return
 *   The distance.
 **/
float segDist( vec2 p, vec2 a, vec2 b, out float t )
{
    vec2 d = b - a;
    t = clamp( dot( p - a, d ) / max( dot( d, d ), 1e-6 ), 0.0, 1.0 );
    return length( p - ( a + d * t ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  p = ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( aspect, 1.0 );

    float hue = ( hueP > 0.001 ) ? hueP : 0.0;
    float speed = 0.6 + 0.8 * clamp( speedP, 0.0, 1.0 );
    float echoes = 1.0 + floor( clamp( echoP, 0.0, 1.0 ) * 2.0 );
    float clock = sceneAdvance * 0.5 * speed + sceneTime * 0.1;
    float light = 0.6 + 0.6 * clamp( audioSwell, 0.0, 1.0 );

    // The deck: brushed metal with the photo faint; the reels left and right.
    vec3 col = img( gl_FragCoord.xy / resolution ) * 0.15 + vec3( 0.18, 0.18, 0.2 );
    col *= 0.9 + 0.1 * sin( p.y * 300.0 );
    col *= light;
    vec2  reel_l = vec2( -0.42, 0.18 ), reel_r = vec2( 0.42, 0.18 );
    float rad_l = 0.2 + 0.06 * sin( clock * 0.05 ); // supply reel pack (breathes very slowly)
    float rad_r = 0.32 - rad_l * 0.6;
    // Tape path: from the supply reel top, down over the heads (a straight
    // run along y = -0.12), up to the take-up reel.
    vec2  h0 = vec2( -0.3, -0.12 ), h1 = vec2( 0.3, -0.12 );
    vec2  tan0 = reel_l + vec2( -rad_l * 0.2, -rad_l );
    vec2  tan1 = reel_r + vec2( rad_r * 0.2, -rad_r );
    float t0, t1, t2;
    float d0 = segDist( p, tan0, h0, t0 );
    float d1 = segDist( p, h0, h1, t1 );
    float d2 = segDist( p, h1, tan1, t2 );
    float tape_d = min( d0, min( d1, d2 ) );
    // Position along the whole path (0..1) for the oxide scroll.
    float along = ( d0 <= d1 && d0 <= d2 ) ? t0 * 0.25 : ( ( d1 <= d2 ) ? 0.25 + t1 * 0.5 : 0.75 + t2 * 0.25 );
    float tape_w = 0.022;
    float tape = smoothstep( tape_w, tape_w * 0.85, tape_d );
    // The oxide: the photo scrolling along the tape with the clock.
    float scroll = along * 3.0 - clock * 0.6;
    vec3  oxide = img( fract( vec2( scroll, 0.5 + ( tape_d / tape_w ) * 0.1 ) ) ) * vec3( 0.55, 0.45, 0.35 ) * 1.2;
    col = mix( col, oxide * light, tape );
    // The printed spectrum: along the straight run, the record head at
    // x = -0.18 prints the bars; they scroll right and repeat at the
    // playback heads (x = 0.0, 0.18) dimmer: the echoes.
    if ( d1 < tape_w * 3.0 && tape_d == d1 )
    {
        float x = p.x;
        vec3  print_col = vec3( 0.0 );
        for ( int e = 0; e < 3; ++e )
        {
            if ( float( e ) >= echoes )
                break;
            float head_x = -0.18 + float( e ) * 0.18;
            // The bar at this point: band by the position across the tape width.
            float across = clamp( ( p.y + 0.12 ) / tape_w * 0.5 + 0.5, 0.0, 1.0 );
            int   band = int( across * 31.0 );
            float en = clamp( audioSpectrum[band] * 1.6, 0.0, 1.0 );
            float pattern = pow( 0.5 + 0.5 * sin( ( x - head_x ) * 200.0 + scroll * 60.0 ), 6.0 );
            float gain = pow( 0.5, float( e ) ) * step( head_x, x ) * step( x, head_x + 0.17 );
            print_col += imgPalette( hue * 0.159 + float( band ) / 32.0 ) * pattern * en * gain;
        }
        col += print_col * 1.5 * tape;
    }
    // The reels: hub, spokes, tape pack, turning with the tape speed (v / r).
    for ( int r = 0; r < 2; ++r )
    {
        vec2  c = ( r == 0 ) ? reel_l : reel_r;
        float rad = ( r == 0 ) ? rad_l : rad_r;
        vec2  q = p - c;
        float rr = length( q );
        float ang = atan( q.y, q.x ) - clock * 0.6 / max( rad, 0.05 );
        float pack = smoothstep( rad, rad - 0.01, rr ) * step( 0.08, rr );
        vec3  pack_col = vec3( 0.35, 0.28, 0.22 ) * ( 0.7 + 0.3 * sin( rr * 300.0 ) ) * light;
        float flange = smoothstep( rad + 0.05, rad + 0.04, rr ) * ( 1.0 - pack ) * step( 0.08, rr );
        float spoke = pow( 0.5 + 0.5 * cos( ang * 3.0 ), 20.0 ) * step( 0.08, rr ) * step( rr, rad + 0.05 );
        vec3  flange_col = mix( vec3( 0.75, 0.75, 0.8 ), vec3( 0.4 ), 1.0 - spoke ) * light;
        float hub = smoothstep( 0.08, 0.075, rr );
        col = mix( col, pack_col, pack );
        col = mix( col, flange_col, flange * 0.9 );
        col = mix( col, vec3( 0.6, 0.6, 0.65 ) * ( 0.6 + 0.4 * cos( ang * 3.0 ) ) * light, hub );
    }
    // The heads: three blocks under the straight run; the record head lamp on the kick, gaps glint on the treble.
    for ( int h = 0; h < 3; ++h )
    {
        float hx = -0.18 + float( h ) * 0.18;
        vec2  hq = p - vec2( hx, -0.17 );
        float block = step( abs( hq.x ), 0.035 ) * step( abs( hq.y ), 0.03 );
        col = mix( col, vec3( 0.3, 0.3, 0.33 ) * light, block );
        col += vec3( 0.8, 0.85, 0.9 ) * smoothstep( 0.003, 0.0, abs( hq.x ) ) * block
               * clamp( audioHigh * 2.0, 0.0, 1.0 ) * 0.6;
        if ( h == 0 )
            col += vec3( 1.0, 0.2, 0.15 ) * exp( -length( hq - vec2( 0.0, -0.05 ) ) * 40.0 )
                   * ( 0.3 + 1.5 * audioKick );
    }
    // VU meters: two dials at the bottom with needles following the level.
    for ( int v = -1; v <= 1; v += 2 )
    {
        vec2  vc = vec2( float( v ) * 0.22, -0.38 );
        vec2  vq = p - vc;
        float dial = smoothstep( 0.1, 0.098, length( vq ) ) * step( 0.0, vq.y );
        vec3  dial_col = vec3( 0.9, 0.85, 0.65 ) * light;
        float scale_arc = smoothstep( 0.004, 0.0, abs( length( vq ) - 0.085 ) ) * step( 0.0, vq.y );
        float needle_ang = 2.6 - 2.2 * clamp( audioLevel, 0.0, 1.0 );
        vec2  nd = vec2( cos( needle_ang ), sin( needle_ang ) );
        float tn;
        float needle = smoothstep( 0.004, 0.001, segDist( vq, vec2( 0.0 ), nd * 0.09, tn ) );
        vec3  meter = mix( dial_col, vec3( 0.2 ), scale_arc );
        meter = mix( meter, vec3( 0.1, 0.05, 0.05 ), needle );
        meter = mix( meter, vec3( 0.8, 0.1, 0.1 ), scale_arc * step( atan( vq.y, vq.x ), 0.9 ) ); // the red zone
        col = mix( col, meter, dial );
    }
    col *= 0.75 + 0.5 * audioLevel;

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
