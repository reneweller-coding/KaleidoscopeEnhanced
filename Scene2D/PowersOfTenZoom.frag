#version 330 core
/*****************************************************************************\
 *                              PowersOfTenZoom.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  POWERS OF TEN ZOOM: the scale ladder as one endless zoom.
 *
 *  A moon circles a planet, the planet circles a star, the star sits in a cluster, the cluster in a galaxy, the
 *  galaxy in a group -- every level is a ring of bodies around a centre, and the levels are self-similar in
 *  log-scale, so the zoom out (or in) is periodic and never wraps visibly.  Each level turns at its own rate on the
 *  scene clock; the bodies glow with the bands of their level; the centre body is the photo.  The camera never
 *  jolts.
 *
 *  Audio Reactivity:
 *    sceneAdvance      -> the zoom and the orbits (continuous, periodic)
 *    audioSpectrum[32] -> body glow per level (light)
 *    audioKick         -> the centre body flashes (light)
 *    audioSwell        -> haze (slow)
 *    audioLevel        -> brightness
 *
 *  Per-activation variety: zoomP (rate), bodiesP (bodies per level), hueP.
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
uniform float audioSwell;        ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioLevel;        ///< Overall loudness, 0..1.
uniform float audioChromaHue;    ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;      ///< Mood valence: 0 dark .. 1 bright.

uniform float zoomP;   ///< Zoom knob, 0..1.
uniform float bodiesP; ///< Bodies knob: bodies per level, 0..1.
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  p = ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( aspect, 1.0 );

    float       hue = ( hueP > 0.001 ) ? hueP : 0.0;
    const float L = 2.3025851; // ln 10: one level
    float       zoom = sceneAdvance * 0.12 * ( zoomP > 0.05 ? zoomP : 1.0 ) + sceneTime * 0.025;
    float       m = floor( zoom / L );
    float       zf = zoom - m * L;
    int         n_bodies = 3 + int( clamp( bodiesP, 0.0, 1.0 ) * 4.0 );

    // Levels k = -1 .. 2 relative to the current one; level k has orbit
    // radius R_k = 0.32 * 10^k * exp(-zf) on screen; the centre body of
    // level k is the whole system of level k-1.
    vec3  col = vec3( 0.0 );
    float r = length( p );
    float a = atan( p.y, p.x );
    for ( int k = 2; k >= -1; --k )
    {
        float ls = float( k ) * L - zf;
        float R = 0.55 * exp( ls ); // orbit radius on screen
        if ( R < 0.004 || R > 6.0 )
            continue;
        float abs_level = float( m ) + float( k );
        int   band = int( mod( abs_level * 5.0 + 8.0, 32.0 ) );
        // (the band with its neighbours, and the bodies' glow from 0.6 to 1.3 rather than 0.3 to 1.3: the nearest
        // level's bodies are a fifth of the frame with their glow, and one note lifted the frame's light by a third
        // in one frame -- the catalogue bench, 03.12.2026)
        float e = clamp( ( audioSpectrum[max( band - 1, 0 )] + 2.0 * audioSpectrum[band]
                           + audioSpectrum[min( band + 1, 31 )] )
                             * 0.4,
                         0.0, 1.0 );
        // Each level turns at a rate of its own, kept for as long as it lives.  By its k ( 0.25 * 2.2^-k: "inner
        // levels turn faster") the rate changed at the wrap, where a level's k steps down -- and the rate
        // multiplies the whole advance so far, so every body stood somewhere else on its orbit from one frame to
        // the next (03.12.2026; with the centre body below, a jump at 15.6 times its neighbourhood).
        float rate = 0.25 * ( 0.5 + 1.2 * hash11( abs_level * 1.7 ) );
        float turn = sceneAdvance * rate + hash11( abs_level * 3.1 ) * 6.28;
        // A level comes in from nothing where it is far larger than the frame (it was skipped up to R = 6 and stood
        // there whole).
        float lw = 1.0 - smoothstep( 3.5, 6.0, R );
        vec3  level_col = imgPalette( hue * 0.159 + fract( abs_level * 0.13 ) );
        // Orbit ring, faint.
        float ring = exp( -abs( r - R ) / ( R * 0.03 + 0.002 ) ) * 0.3;
        col += level_col * ring * ( 0.3 + e ) * lw;
        // Bodies on the orbit: round, sized to the level.
        for ( int j = 0; j < 7; ++j )
        {
            if ( j >= n_bodies )
                break;
            float aj = turn + float( j ) * 6.2831853 / float( n_bodies ) + hash11( abs_level * 7.7 + float( j ) ) * 0.3;
            vec2  c = vec2( cos( aj ), sin( aj ) ) * R * ( 0.85 + 0.3 * hash11( float( j ) * 5.3 + abs_level ) );
            float bs = R * ( 0.11 + 0.07 * hash11( float( j ) * 9.1 + abs_level ) );
            float d = length( p - c );
            float body = smoothstep( bs, bs * 0.6, d );
            float glow = exp( -d / ( bs * 3.0 ) ) * 1.2;
            vec3 bc = mix( level_col,
                           img( 1.0 - abs( fract( 0.5 * ( vec2( aj * 0.2, abs_level * 0.1 ) ) ) * 2.0 - 1.0 ) ), 0.35 );
            col += bc * ( body * ( 1.3 + 0.6 * e ) + glow * ( 0.6 + 0.7 * e ) ) * lw;
        }
        // Haze of this level's disc (a galaxy's arms, a system's dust).
        float haze = exp( -pow( ( r - R * 0.7 ) / ( R * 0.5 ), 2.0 ) )
                     * ( 0.08 + 0.12 * clamp( audioSwell, 0.0, 1.0 ) );
        col += level_col * haze * ( 0.5 + 0.5 * cos( a * 2.0 - turn * 2.0 ) ) * lw;
    }
    // The centre body: the photo, glowing; flashes on the kick.
    // The centre body at one size: the levels sink into it.  Sized by the zoom ( 0.55 * exp( -L - zf ) * 0.55 +
    // 0.02 ) it shrank from 0.050 to 0.023 over a turn and stood at 0.050 again in the frame of the wrap.
    float cr = 0.032; // the innermost visible body
    float core = smoothstep( cr, cr * 0.7, r );
    col = mix( col, img( 1.0 - abs( fract( 0.5 * ( p / max( cr, 0.02 ) * 0.5 + 0.5 ) ) * 2.0 - 1.0 ) ) * 1.3, core );
    col += imgPalette( hue * 0.159 + 0.95 ) * exp( -r / max( cr, 0.02 ) ) * ( 0.3 + 1.2 * audioKick );
    // Deep space with round stars.
    vec2 su = p * 60.0;
    vec2 cell = floor( su );
    vec2 f = fract( su ) - 0.5;
    vec2 off = vec2( hash11( dot( cell, vec2( 1.0, 57.0 ) ) + 3.1 ), hash11( dot( cell, vec2( 1.0, 57.0 ) ) + 7.7 ) )
               - 0.5;
    col += vec3( smoothstep( 0.15, 0.02, length( f - off * 0.6 ) )
                 * step( 0.98, hash11( dot( cell, vec2( 1.0, 57.0 ) ) ) ) )
           * 0.5;
    col *= 0.75 + 0.5 * audioLevel;

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
