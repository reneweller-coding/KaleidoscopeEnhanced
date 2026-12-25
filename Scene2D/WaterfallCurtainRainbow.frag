#version 330 core
/*****************************************************************************\
 *                              WaterfallCurtainRainbow.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  WATERFALL CURTAIN RAINBOW: a wide curtain of falling water filling the frame between mossy cliffs, the sun
 *  behind the viewer, and in the spray that boils up from the plunge pool a standing rainbow.
 *
 *  The water streams down in countless threads, bright where it catches the light; each stretch of the curtain
 *  carries a spectrum band, so the music runs across it as light.  Spray and rainbow grow with the swell.  Camera
 *  fixed.
 *
 *  Audio Reactivity:
 *    audioSpectrum[32] -> brightness of the curtain, band by band across it
 *    audioSwell        -> spray density and rainbow strength (slow)
 *    audioHigh         -> glitter on the falling threads (light)
 *    audioKick         -> a soft surge of light in the spray (light only)
 *    sceneTime         -> the fall itself (continuous, never on audio)
 *
 *  Per-activation variety: widthP (curtain width), hueP.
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
uniform float audioSwell;        ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioHigh;         ///< High band level, 0..1.
uniform float audioKick;         ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioLevel;        ///< Overall loudness, 0..1.
uniform float audioChromaHue;    ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;      ///< Mood valence: 0 dark .. 1 bright.

uniform float widthP; ///< Width knob, 0..1.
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
    for ( int i = 0; i < 5; ++i )
    {
        v += a * valueNoise2( p );
        p = p * 2.03 + 3.7;
        a *= 0.5;
    }
    return v;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  uv = gl_FragCoord.xy / resolution;
    vec2  p = ( uv - 0.5 ) * vec2( aspect, 1.0 );

    float hue = ( hueP > 0.001 ) ? hueP : 0.0;
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float hi = clamp( audioHigh * 2.0, 0.0, 1.0 );
    float half_w = mix( 0.3, 0.44, clamp( widthP, 0.0, 1.0 ) ) * aspect;
    float t = sceneTime;

    // Cliff and moss: the photo, green-tinted and rough, darker at the top.
    // Basalt with vertical jointing, wet and dark, with cushions of moss.
    float joint = fbm( vec2( p.x * 26.0, p.y * 1.5 ) );
    vec3  rock = mix( vec3( 0.07, 0.07, 0.08 ),
                      img( 1.0 - abs( fract( 0.5 * ( uv * vec2( 1.3, 1.0 ) + 0.1 ) ) * 2.0 - 1.0 ) ) * 0.25, 0.4 );
    rock *= 0.45 + 0.9 * joint;
    vec3  moss_c = mix( vec3( 0.16, 0.34, 0.1 ), imgPalette( hue * 0.159 + 0.35 ) * 0.5, 0.25 );
    float moss_m = smoothstep( 0.5, 0.68, fbm( p * vec2( 5.0, 8.0 ) + 2.0 ) );
    vec3  col = mix( rock, moss_c * ( 0.6 + 0.5 * joint ), moss_m );

    // Forest on the rim and sky above it.
    float rim_line = 0.36 + 0.05 * fbm( vec2( p.x * 3.0, 1.0 ) ) + 0.04 * valueNoise2( vec2( p.x * 22.0, 3.0 ) );
    vec3  sky_c = mix( vec3( 0.75, 0.85, 0.95 ), imgPalette( hue * 0.159 + 0.6 ), 0.25 );
    vec3  trees = img( 1.0 - abs( fract( 0.5 * ( uv * vec2( 2.0, 1.0 ) ) ) * 2.0 - 1.0 ) ) * vec3( 0.15, 0.25, 0.12 );
    col = mix( col, sky_c * ( 0.8 + 0.2 * uv.y ), smoothstep( rim_line + 0.06, rim_line + 0.09, p.y ) );
    col = mix( col, trees,
               smoothstep( rim_line - 0.01, rim_line + 0.01, p.y )
                   * smoothstep( rim_line + 0.09, rim_line + 0.06, p.y ) );
    // The lip of the fall: a slightly curved edge.
    float lip = 0.33 - 0.03 * ( p.x / aspect ) * ( p.x / aspect );
    // The curtain is several streams with rock between them.
    float strands = smoothstep( 0.24, 0.36, fbm( vec2( p.x * 3.0, 7.0 ) ) );
    float edge_x = smoothstep( half_w + 0.02, half_w - 0.04, abs( p.x ) ) * mix( 0.0, 1.0, strands );

    // The curtain: water below the lip, between the cliff edges.
    float in_fall = edge_x * smoothstep( lip + 0.004, lip - 0.004, p.y );
    if ( in_fall > 0.0 )
    {
        // Threads: fine vertical streaks falling at accelerating speed --
        // v grows with the drop (free fall), so the texture is scrolled by
        // a coordinate that stretches toward the bottom.
        float drop = max( lip - p.y, 0.0 );
        float fall_coord = sqrt( drop ) * 6.0 - t * 1.6;
        float x = p.x * 80.0;
        float thr = valueNoise2( vec2( x, fall_coord * 1.2 ) ) * 0.6
                    + valueNoise2( vec2( x * 2.3, fall_coord * 2.7 ) ) * 0.4;
        float streak = smoothstep( 0.35, 0.95, thr );
        float body = 0.55 + 0.45 * fbm( vec2( p.x * 9.0, fall_coord * 0.6 ) );
        // Band across the width.
        int   band = int( clamp( ( p.x / half_w * 0.5 + 0.5 ) * 31.0, 0.0, 31.0 ) );
        float e = clamp( audioSpectrum[band] * 1.5, 0.0, 1.0 );
        vec3  water_c = mix( vec3( 0.82, 0.9, 0.95 ), imgPalette( hue * 0.159 + 0.55 ), 0.18 );
        vec3  water = water_c * ( 0.35 + 0.55 * body + 0.6 * streak ) * ( 0.7 + 0.6 * e );
        // Behind the thin curtain the rock shows through a little at the top.
        water = mix( col * 0.8, water, smoothstep( 0.0, 0.05, drop ) * 0.85 + 0.15 );
        // Glitter on the threads.
        vec2  g = vec2( x * 1.5, fall_coord * 20.0 );
        vec2  c = floor( g ), f = fract( g ) - 0.5;
        vec2  j = vec2( hash21( c + 2.2 ), hash21( c + 7.7 ) ) - 0.5;
        float gl = smoothstep( 0.22, 0.05, length( ( f - j * 0.6 ) * vec2( 1.0, 0.4 ) ) )
                   * step( 0.978, hash21( c + 1.0 ) );
        water += vec3( 1.0 ) * gl * ( 0.2 + 1.2 * hi );
        col = mix( col, water, in_fall );
        // The glassy roll over the lip.
        col += water_c * exp( -abs( p.y - lip ) * 90.0 ) * edge_x * 0.5;
    }

    // Plunge pool and the boiling spray above it.
    float pool_y = -0.33;
    float spray = fbm( vec2( p.x * 3.0, p.y * 2.0 - t * 0.25 ) ) * 0.7
                  + fbm( vec2( p.x * 7.0 + 3.0, p.y * 5.0 - t * 0.6 ) ) * 0.3;
    float spray_mask = smoothstep( pool_y + 0.6, pool_y - 0.05, p.y )
                       * smoothstep( half_w + 0.45, half_w - 0.2, abs( p.x ) );
    float dens = spray_mask * spray * ( 0.55 + 0.6 * swell );
    vec3  mist = mix( vec3( 0.92, 0.95, 1.0 ), imgPalette( hue * 0.159 + 0.1 ), 0.12 )
                 * ( 1.0 + 0.3 * clamp( audioKick, 0.0, 2.0 ) );
    col = mix( col, mist, clamp( dens * 1.5, 0.0, 0.95 ) );
    // The pool: dark water with the foam line.
    if ( p.y < pool_y )
    {
        float foam = smoothstep( 0.4, 0.8, fbm( vec2( p.x * 4.0 - t * 0.1, ( p.y - pool_y ) * 12.0 + t * 0.3 ) ) );
        vec3  pool = mix( vec3( 0.05, 0.1, 0.12 ), imgPalette( hue * 0.159 + 0.5 ) * 0.2, 0.3 );
        pool += vec3( 0.8 ) * foam * exp( ( p.y - pool_y ) * 6.0 );
        col = mix( col, pool, smoothstep( pool_y, pool_y - 0.03, p.y ) * 0.85 );
    }

    // The rainbow: an arc centred below the frame (the anti-solar point),
    // seen only where there is spray to carry it.
    vec2  anti = vec2( 0.12 * aspect, -0.95 );
    float rr = length( p - anti );
    float R = 0.95, bw = 0.06;
    float bx = ( rr - ( R - bw ) ) / ( 2.0 * bw );
    float in_bow = smoothstep( 0.0, 0.25, bx ) * smoothstep( 1.0, 0.75, bx );
    // A soft spectrum, violet inside to red outside, not three bars.
    float hh = mix( 0.78, 0.0, clamp( bx, 0.0, 1.0 ) );
    vec3  rainbow = clamp( abs( fract( hh + vec3( 0.0, 2.0 / 3.0, 1.0 / 3.0 ) ) * 6.0 - 3.0 ) - 1.0, 0.0, 1.0 );
    rainbow = mix( vec3( 0.5 ), rainbow, 0.8 );
    float carrier = clamp( spray_mask * ( 0.35 + spray ) + in_fall * 0.25, 0.0, 1.0 );
    col += rainbow * in_bow * carrier * ( 0.18 + 0.4 * swell );
    // The faint secondary bow outside, colours reversed.
    float bx2 = ( rr - ( R + 0.2 - bw ) ) / ( 2.0 * bw );
    float in2 = smoothstep( 0.0, 0.1, bx2 ) * smoothstep( 1.0, 0.9, bx2 );
    // (The secondary bow reverses the order: red inside.)
    float h2 = mix( 0.0, 0.78, clamp( bx2, 0.0, 1.0 ) );
    vec3  rainbow2 = mix(
        vec3( 0.5 ), clamp( abs( fract( h2 + vec3( 0.0, 2.0 / 3.0, 1.0 / 3.0 ) ) * 6.0 - 3.0 ) - 1.0, 0.0, 1.0 ), 0.8 );
    col += rainbow2 * in2 * carrier * 0.12 * ( 0.3 + 0.7 * swell );

    col *= 0.9 + 0.2 * audioLevel;
    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
