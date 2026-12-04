#version 330 core
/*****************************************************************************\
 *                              XrayLuggageBelt.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  XRAY LUGGAGE BELT: the operator's screen at a security scanner.
 *
 *  Bags glide right to left on the scene clock, drawn in the false-colour palette of dual-energy X-ray -- orange
 *  for organic, green for mixed, blue for metal -- with the photo showing through as their contents. The spectrum
 *  bands set how dense each bag reads, the kick raises a threat box around the densest object (light), and the
 *  screen furniture (scan line, grid, readout bars) frames it all.  Camera fixed.
 *
 *  Audio Reactivity:
 *    sceneAdvance      -> the belt (continuous)
 *    audioSpectrum[32] -> density of the contents by height (light)
 *    audioKick         -> the threat box (light)
 *    audioHigh         -> edge enhancement (light)
 *    audioSwell        -> screen brightness (slow)
 *
 *  Per-activation variety: bagsP, densityP, hueP.
 *
 *  @author René Weller
 */
out vec4          fragColor;     ///< The pixel's colour (output).
uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneAdvance;          ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float sceneTime;             ///< Seconds since this scene was activated.
uniform float audioAdvance;          ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                     ///< backwards).
uniform float audioSpectrum[32];     ///< Spectrum bands, 0..1.
uniform float audioSpectrumSlow[32]; ///< The spectrum bands over half a second, 0..1: geometry may follow them (rule
                                     ///< V7d).
uniform float audioKick;             ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioHigh;             ///< High band level, 0..1.
uniform float audioSwell;            ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioLevel;            ///< Overall loudness, 0..1.
uniform float audioChromaHue;        ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;          ///< Mood valence: 0 dark .. 1 bright.

uniform float bagsP;    ///< Bags knob, 0..1.
uniform float densityP; ///< Density knob, 0..1.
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

/**  The dual-energy palette: organic warm, mixed green, metal blue-black.
 *
 * @param material  Material, 0 organic .. 1 metal. (in)
 * @param density   Density. (in)
 *
 * @return
 *   The colour (RGB).
 **/
vec3 xray( float material, float density )
{
    vec3 organic = vec3( 1.0, 0.62, 0.16 );
    vec3 mixed = vec3( 0.35, 0.85, 0.35 );
    vec3 metal = vec3( 0.25, 0.4, 0.95 );
    vec3 c = mix( organic, mixed, smoothstep( 0.25, 0.6, material ) );
    c = mix( c, metal, smoothstep( 0.6, 0.95, material ) );
    // Dense material blocks more, so it reads darker and more saturated.
    return c * ( 1.0 - 0.75 * density );
}

/**  Rounded box distance, for the bags.
 *
 * @param p  The point. (in)
 * @param b  Half size of the box. (in)
 * @param r  Corner radius. (in)
 *
 * @return
 *   The signed distance.
 **/
float sdBox( vec2 p, vec2 b, float r )
{
    vec2 d = abs( p ) - b + r;
    return length( max( d, 0.0 ) ) + min( max( d.x, d.y ), 0.0 ) - r;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  uv = gl_FragCoord.xy / resolution;
    vec2  p = ( uv - 0.5 ) * vec2( aspect, 1.0 );

    float hue = ( hueP > 0.001 ) ? hueP : 0.0;
    float bags = 4.0 + floor( clamp( bagsP, 0.0, 1.0 ) * 3.0 ); // once per activation
    float dens = 0.5 + 0.7 * clamp( densityP, 0.0, 1.0 );
    float hi = clamp( audioHigh * 2.0, 0.0, 1.0 );
    float screen = 0.75 + 0.45 * clamp( audioSwell, 0.0, 1.0 );
    float clock = sceneAdvance * 0.4 + sceneTime * 0.08;
    float belt = clock * 0.22;

    // The screen: near-white background, as an X-ray viewer has, with a
    // faint scan grid and a slight vignette.
    vec3 col = vec3( 0.93, 0.95, 0.93 ) * screen;
    col *= 0.93 + 0.07 * hash21( floor( uv * vec2( 600.0, 340.0 ) ) );
    float grid = smoothstep( 0.004, 0.0, abs( fract( uv.x * 24.0 ) - 0.5 ) - 0.49 )
                 + smoothstep( 0.004, 0.0, abs( fract( uv.y * 14.0 ) - 0.5 ) - 0.49 );
    col *= 1.0 - 0.06 * clamp( grid, 0.0, 1.0 );
    // The belt band: the strip the bags ride on, slightly grey, with the
    // rubber texture scrolling.
    float band_t = smoothstep( 0.42, 0.4, abs( p.y + 0.02 ) );
    col *= 1.0 - 0.06 * band_t;
    col -= vec3( 0.02 ) * band_t * ( 0.5 + 0.5 * sin( ( p.x + belt ) * 120.0 ) );

    // The bags.  Each rides the belt, wraps around, and carries the photo
    // as its contents; its material mix and size are fixed per activation.
    float densest_x = -10.0;
    float densest_d = -1.0;
    float densest_h = 0.0;
    for ( int i = 0; i < 6; ++i )
    {
        if ( float( i ) >= bags )
            break;
        float fi = float( i );
        float span = aspect * 2.2;
        float bx = mod( ( fi / bags ) * span + span - belt * span * 0.5, span ) - span * 0.5;
        float w = 0.26 + 0.14 * hash11( fi * 3.1 );
        float h = 0.17 + 0.1 * hash11( fi * 5.7 );
        vec2  bq = p - vec2( bx, -0.02 );
        float d = sdBox( bq, vec2( w, h ), 0.03 );
        float inside = smoothstep( 0.006, -0.004, d );
        if ( inside > 0.001 )
        {
            // Contents: the photo, sampled in the bag's own frame, turned
            // into a material class and a density.
            vec2  cuv = clamp( bq / vec2( w, h ) * 0.45 + 0.5 + vec2( fi * 0.17, 0.0 ), 0.0, 1.0 );
            vec3  ph = img( cuv );
            float material = clamp( dot( ph, vec3( 0.35, 0.35, 0.3 ) ) * 1.3, 0.0, 1.0 );
            // The band at this height sets how dense the contents read.
            int   band = int( clamp( ( bq.y / h * 0.5 + 0.5 ) * 31.0, 0.0, 31.0 ) );
            float en = clamp( audioSpectrum[band] * 1.6, 0.0, 1.0 );
            float density = clamp( ( 0.25 + 0.6 * en ) * dens * ( 0.5 + 0.8 * ph.b ), 0.0, 1.0 );
            vec3  body = xray( material, density );
            // Hard objects inside: a few dense round and bar shapes.
            float hard = 0.0;
            for ( int k = 0; k < 4; ++k )
            {
                float fk = float( k ) + fi * 4.0;
                vec2  op = vec2( ( hash11( fk * 2.3 ) - 0.5 ) * w * 1.2, ( hash11( fk * 4.7 ) - 0.5 ) * h * 1.2 );
                float od = length( ( bq - op ) * vec2( 1.0, 1.0 + hash11( fk * 6.1 ) ) );
                hard = max( hard, smoothstep( 0.028 + 0.02 * hash11( fk ), 0.0, od ) );
            }
            body = mix( body, xray( 0.95, 0.55 + 0.35 * en ), hard * 0.9 );
            // Edge enhancement, the operator's favourite filter.
            float edge = smoothstep( 0.012, 0.0, abs( d ) ) * ( 0.35 + 0.7 * hi );
            body = mix( body, body * 0.35, edge );
            col = mix( col, body * screen, inside );
            // Handles and straps as thin dark lines.
            float strap = smoothstep( 0.006, 0.0, abs( abs( bq.x ) - w * 0.45 ) ) * inside;
            col = mix( col, col * 0.7, strap );
            float d_tot = density + hard * 0.4;
            if ( d_tot > densest_d )
            {
                densest_d = d_tot;
                densest_x = bx;
                densest_h = h;
            }
        }
    }
    // The scan line: a soft vertical bar travelling with the belt, brighter
    // where it crosses a bag.
    float sx = ( fract( clock * 0.28 ) - 0.5 ) * aspect * 1.9;
    col += vec3( 0.15, 0.65, 0.9 ) * smoothstep( 0.02, 0.0, abs( p.x - sx ) ) * 0.5;
    // The threat box: a rectangle around the densest bag, raised by the
    // kick (a light, local marker -- the box does not jump about).
    if ( densest_d > 0.0 )
    {
        vec2  tq = p - vec2( densest_x, -0.02 );
        vec2  hb = vec2( 0.34, densest_h + 0.08 );
        float on_edge = smoothstep( 0.008, 0.0, abs( sdBox( tq, hb, 0.01 ) ) );
        // Corner ticks, so it reads as an overlay and not a drawn box.
        float corner = step( hb.x * 0.55, abs( tq.x ) ) + step( hb.y * 0.55, abs( tq.y ) );
        col = mix( col, vec3( 1.0, 0.15, 0.12 ), on_edge * clamp( corner, 0.0, 1.0 ) * ( 0.25 + 0.9 * audioKick ) );
    }
    // Readout: a column of bars down the left edge, one per band group.
    for ( int b = 0; b < 8; ++b )
    {
        float fb = float( b );
        float y = 0.42 - fb * 0.055;
        float e = clamp( audioSpectrum[b * 4] * 1.6, 0.0, 1.0 );
        // (a slow twin for what places things: rule V7d, 03.12.2026)
        float e_s = clamp( audioSpectrumSlow[b * 4] * 1.6, 0.0, 1.0 );
        vec2  rq = p - vec2( -aspect * 0.5 + 0.06, y );
        float frame = step( abs( rq.x ), 0.035 ) * step( abs( rq.y ), 0.02 );
        float fill = step( abs( rq.y ), 0.014 ) * step( -0.03, rq.x ) * step( rq.x, -0.03 + 0.06 * e_s );
        col = mix( col, vec3( 0.1, 0.12, 0.14 ), frame * 0.8 );
        col = mix( col, mix( vec3( 0.2, 0.9, 0.4 ), vec3( 1.0, 0.4, 0.2 ), e ), fill );
    }
    // The viewer's own frame: a dark border and a soft vignette.
    float border = smoothstep( 0.46, 0.5, abs( p.y ) ) + smoothstep( aspect * 0.47, aspect * 0.5, abs( p.x ) );
    col = mix( col, vec3( 0.05, 0.06, 0.07 ), clamp( border, 0.0, 1.0 ) );
    col *= 0.9 + 0.2 * audioLevel;

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
