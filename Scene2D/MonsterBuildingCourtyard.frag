#version 330 core
/*****************************************************************************\
 *                              MonsterBuildingCourtyard.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MONSTER BUILDING COURTYARD: lying on your back in the courtyard of a Hong Kong housing block at dusk and looking
 *  straight up -- four walls of flats soaring on every side, thousands of windows stacked floor on floor,
 *  air-conditioner boxes under the sills, laundry on poles, the facades in faded pastel, all of it converging to a
 *  small rectangle of violet evening sky far above.
 *
 *  The windows are lit, warm and cool, and they brighten with the bands of the music, whole families of windows
 *  glowing up together.  The camera is still; clouds cross the sky square.
 *
 *  Audio Reactivity:
 *    audioSpectrum[32] -> the lit windows, one band per family (light)
 *    audioSwell        -> the glow of the evening sky (slow)
 *    audioLevel        -> brightness
 *    sceneTime / sceneAdvance -> clouds drifting over the sky square
 *
 *  Per-activation variety: heightP (how tall the blocks), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;             ///< Seconds since this scene was activated.
uniform float sceneAdvance;          ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;          ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                     ///< backwards).
uniform float audioSpectrum[32];     ///< Spectrum bands, 0..1.
uniform float audioSpectrumSlow[32]; ///< The spectrum bands over half a second, 0..1.
uniform float audioSwell;            ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioLevel;            ///< Overall loudness, 0..1.
uniform float audioValence;          ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue;        ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

uniform float heightP; ///< Height knob, 0..1.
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
    vec3  pc = ( interpolation * textureLod( tex0, puv, 4.0 ) + ( 1.0 - interpolation ) * textureLod( tex1, puv, 4.0 ) )
                   .rgb;
    float pg = dot( pc, vec3( 0.333 ) );
    return mix( vec3( pg ), pc, 0.55 + 0.45 * audioValence );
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
    vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.x + p3.y ) * p3.z );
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
        p = mat2( 1.6, 1.2, -1.2, 1.6 ) * p + 2.3;
        a *= 0.5;
    }
    return v;
}

float gBand[8]; ///< Eight band levels of the music this frame, 0..1.

/**  Antialiased mask of an axis-aligned box.
 *
 * @param q   The point. (in)
 * @param lo  Lower corner. (in)
 * @param hi  Upper corner. (in)
 * @param aa  Width of the antialiasing per axis. (in)
 *
 * @return
 *   The coverage, 0..1.
 **/
float boxMask( vec2 q, vec2 lo, vec2 hi, vec2 aa )
{
    vec2 a = smoothstep( lo - aa, lo + aa, q ) * smoothstep( hi + aa, hi - aa, q );
    return a.x * a.y;
}

/**  One facade at (along, height): the colour of flats, windows, AC boxes and laundry, averaged out where the floors
 * grow too small to resolve.
 *
 * @param u       Position along the facade. (in)
 * @param Y       Height. (in)
 * @param wallId  Index of the wall. (in)
 * @param H       Height of the building. (in)
 *
 * @return
 *   The colour (RGB).
 **/
vec3 facade( float u, float Y, float wallId, float H )
{
    vec2  g = vec2( u / 1.6, Y / 2.9 );
    vec2  gi = floor( g ), gf = fract( g );
    vec2  fw = fwidth( g );
    float lod = max( fw.x, fw.y );
    vec2  aa = fw * 0.8 + 1e-4;
    // Sections of the block in their own faded pastel.
    float sec = floor( u / 9.0 ) + wallId * 7.0;
    float hs = hash21( vec2( sec, 3.0 ) );
    vec3  pastel = ( hs < 0.25 ) ? vec3( 0.85, 0.62, 0.6 ) : ( hs < 0.5 ) ? vec3( 0.55, 0.72, 0.8 )
                                                         : ( hs < 0.75 )  ? vec3( 0.85, 0.78, 0.55 )
                                                                          : vec3( 0.62, 0.78, 0.65 );
    pastel = mix( pastel, imgPalette( hs + hueP * 0.159 ), 0.15 );
    // Grime runs down from the sills.
    pastel *= 0.8 + 0.2 * valueNoise2( vec2( u * 3.0, Y * 0.3 ) );
    // Dusk: the facades are lit by the sky above, brighter toward the top.
    float amb = 0.3 + 0.45 * smoothstep( 0.0, H, Y );
    vec3  wall_c = pastel * amb;

    // The window of this cell: lit or dark, warm or cool, and its band.
    float h = hash21( gi + wallId * 31.0 );
    float lit = step( 0.5, h );
    vec3  wc = mix( vec3( 1.0, 0.72, 0.4 ), vec3( 0.75, 0.9, 1.0 ), step( 0.75, hash21( gi + 7.0 ) ) );
    float band = gBand[int( mod( floor( h * 97.0 ), 8.0 ) )];
    vec3  win_light = wc * lit * ( 0.45 + 0.6 * band ); // (0.2 + 0.9 until 04.12.2026)
    vec3  win_dark = vec3( 0.05, 0.06, 0.08 ) + pastel * 0.05;
    vec3  win = mix( win_dark, win_light, lit );

    // Averaged cell (for far floors): wall with a share of window light.
    vec3  avg = mix( wall_c, win, 0.25 );
    float detail = smoothstep( 0.45, 0.18, lod );
    if ( detail <= 0.0 )
        return avg;

    vec3 c = wall_c;
    // Window with its frame.
    float wm = boxMask( gf, vec2( 0.2, 0.4 ), vec2( 0.8, 0.86 ), aa );
    c = mix( c, win, wm );
    // A mullion splitting the window.
    c = mix( c, wall_c * 0.8, boxMask( gf, vec2( 0.49, 0.4 ), vec2( 0.51, 0.86 ), aa ) * wm );
    // Air-conditioner box under the sill on some flats.
    float has_ac = step( 0.45, hash21( gi + 13.0 ) );
    float ac_x = 0.18 + 0.3 * hash21( gi + 17.0 );
    float ac = boxMask( gf, vec2( ac_x, 0.06 ), vec2( ac_x + 0.34, 0.28 ), aa ) * has_ac;
    c = mix( c, vec3( 0.55, 0.55, 0.52 ) * amb * 1.2, ac );
    c = mix( c, vec3( 0.05 ),
             boxMask( gf, vec2( ac_x + 0.04, 0.1 ), vec2( ac_x + 0.3, 0.24 ), aa ) * has_ac * 0.6 ); // its grille
    // Laundry on a pole across some windows: bright cloth hanging down.
    float has_l = step( 0.75, hash21( gi + 23.0 ) );
    float pole = smoothstep( aa.y * 1.5, 0.0, abs( gf.y - 0.93 ) ) * has_l;
    c = mix( c, vec3( 0.1 ), pole * 0.8 );
    float cloth = 0.0;
    for ( int k = 0; k < 3; ++k )
    {
        float cx = 0.18 + 0.26 * float( k ) + 0.08 * hash21( gi + float( k ) * 5.0 );
        cloth = max(
            cloth, boxMask( gf, vec2( cx, 0.74 - 0.08 * hash21( gi + float( k ) * 9.0 ) ), vec2( cx + 0.09, 0.93 ), aa )
                       * step( 0.3, hash21( gi + float( k ) * 3.0 ) ) );
    }
    vec3 cloth_c = mix( 0.5 + 0.5 * cos( 6.2831853 * ( hash21( gi + 29.0 ) + vec3( 0.0, 0.33, 0.67 ) ) ), vec3( 0.9 ),
                        0.5 );
    c = mix( c, cloth_c * ( amb * 1.5 + 0.1 ), cloth * has_l );
    // The floor slab line.
    c *= 1.0 - 0.3 * boxMask( gf, vec2( -0.1, -0.02 ), vec2( 1.1, 0.03 ), aa );
    return mix( avg, c, detail );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  uv = gl_FragCoord.xy / resolution;
    vec2  p = ( uv - 0.5 ) * vec2( aspect, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float T = sceneTime + sceneAdvance * 0.4;
    for ( int i = 0; i < 8; ++i )
        gBand[i] = clamp(
            // The slowed bands, the fast ones a fifth: a family of windows -- an eighth of every facade -- went from a
            // fifth of its light to all of it within a frame on the fast bands; four jumps on the catalogue bench
            // with the event piece (04.12.2026).
            ( 0.8
                  * ( audioSpectrumSlow[i * 4] + audioSpectrumSlow[i * 4 + 1] + audioSpectrumSlow[i * 4 + 2]
                      + audioSpectrumSlow[i * 4 + 3] )
              + 0.2
                    * ( audioSpectrum[i * 4] + audioSpectrum[i * 4 + 1] + audioSpectrum[i * 4 + 2]
                        + audioSpectrum[i * 4 + 3] ) )
                * ( 0.35 + 0.1 * float( i ) ),
            0.0, 1.0 );

    // Looking straight up; the courtyard is a rectangle, the camera a little
    // off its centre.
    const float A = 8.0, B = 5.0;
    vec2        cam = vec2( 0.8, -0.6 );
    float       H = 55.0 + 40.0 * clamp( heightP, 0.0, 1.0 );
    vec2        d = p * 1.1; // ray direction (x, z) per unit of height
    // Distance up to each wall.
    float tx = ( sign( d.x ) * A - cam.x ) / ( d.x + 1e-6 * sign( d.x ) + 1e-7 );
    float tz = ( sign( d.y ) * B - cam.y ) / ( d.y + 1e-6 * sign( d.y ) + 1e-7 );
    float t = min( tx, tz );

    vec3 col;
    if ( t > H )
    {
        // The sky square: violet dusk, clouds drifting across.
        vec2  sq = cam + d * H;
        float cl = fbm( sq * 0.08 + vec2( T * 0.02, T * 0.01 ) );
        col = mix( vec3( 0.18, 0.2, 0.42 ), vec3( 0.45, 0.35, 0.6 ), smoothstep( 0.0, 1.0, length( p ) * 5.0 ) );
        col *= 0.9 + 0.4 * swell;
        col = mix( col, vec3( 0.6, 0.45, 0.55 ) * ( 0.8 + 0.3 * swell ), smoothstep( 0.45, 0.75, cl ) * 0.6 );
    }
    else
    {
        bool  x_wall = tx < tz;
        vec2  hit = cam + d * t;
        float u = x_wall ? hit.y * sign( d.x ) : -hit.x * sign( d.y );
        float wallId = x_wall ? ( d.x > 0.0 ? 0.0 : 1.0 ) : ( d.y > 0.0 ? 2.0 : 3.0 );
        col = facade( u + wallId * 50.0, t, wallId, H );
        // The corners of the courtyard are darker.
        float corner = x_wall ? abs( hit.y ) / B : abs( hit.x ) / A;
        col *= 1.0 - 0.3 * smoothstep( 0.85, 1.0, corner );
        // The parapet at the top edge catches the last light.
        col += vec3( 0.5, 0.4, 0.5 ) * smoothstep( H - 2.5, H, t ) * 0.15 * ( 0.8 + 0.4 * swell );
    }

    col *= 0.9 + 0.2 * audioLevel;
    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
