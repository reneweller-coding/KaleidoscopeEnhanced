#version 330 core
/*****************************************************************************\
 *                              MelodyConstellation.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MELODY CONSTELLATION: the last ~8 seconds of melody drawn as stars on a night sky and joined into a
 *  constellation that writes itself as the song goes.
 *
 *  The host keeps 96 samples of the melody pitch (audioMelody, a ring with audioMelodyHead, one sample per 80 ms);
 *  each becomes a star -- position from time (a slow spiral, so the constellation curls instead of scrolling) and
 *  pitch (radius), brightness from how recently it sounded. Consecutive stars are joined by faint lines; a leap in
 *  pitch draws a long strut, a held note a tight cluster.  Silence lifts the pen.
 *
 *  Audio Reactivity:
 *    audioMelody[96] / audioMelodyHead -> the stars and their lines
 *    audioDeltaPitch -> twinkle (melodic activity)
 *    audioOnset      -> the newest star flares
 *    audioSwell      -> nebula haze behind the constellation
 *    audioBarPhase   -> the sky turns one bar per rotation step
 *
 *  Per-activation variety: spreadP (radius scale), sizeP (star size), hueP.
 *
 *  @author René Weller
 */
out vec4          fragColor;     ///< The pixel's colour (output).
uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float audioMelody[96];  ///< The melody: the dominant pitch every ~80 ms, a ring of 96 (~7.7 s); 0 = no clear
                                ///< pitch.
uniform float audioMelodyHead;  ///< Head of the audioMelody ring as a position 0..1 (the newest sample just behind it).
uniform float audioMelodyPhase; ///< Progress toward the next audioMelody sample, 0..1 (the stars glide by it).
uniform float audioDeltaPitch;  ///< Melodic activity: how fast the dominant pitch changes (~0 for a held note).
uniform float audioOnset;       ///< Onset envelope (any instrument), 0..1.
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioLevel;       ///< Overall loudness, 0..1.
uniform float audioBarPhase;    ///< Position within the current bar, 0..1.
uniform float audioAdvance;     ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                ///< backwards).
uniform float sceneAdvance;     ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioChromaHue;   ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;     ///< Mood valence: 0 dark .. 1 bright.

uniform float spreadP; ///< Spread knob, 0..1.
uniform float sizeP;   ///< Size knob, 0..1.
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

/**  Melody sample k steps into the past (0 = newest).
 *
 * @param k  Steps into the past (0 = newest). (in)
 *
 * @return
 *   The melody pitch, 0..1.
 **/
float melodyAgo( int k )
{
    int head = int( audioMelodyHead * 96.0 + 0.5 );
    int i = int( mod( float( head - 1 - k + 192 ), 96.0 ) );
    return audioMelody[i];
}

/**  Where star k sits: a slow spiral in time, radius from pitch.
 *
 * @param kc      The star's age in ring steps, continuous (its index plus the step under way). (in)
 * @param m       Its melody pitch, 0..1. (in)
 * @param spread  Spread of the spiral. (in)
 *
 * @return
 *   The position.
 **/
vec2 starPos( float kc, float m, float spread )
{
    float age = kc / 96.0;                        // 0 newest .. 1 oldest
    float ang = -age * 9.5 + sceneAdvance * 0.15; // (a bar-phase term here JUMPED at every bar wrap)
    float rad = ( 0.12 + 0.62 * m + 0.25 * age ) * spread;
    return rad * vec2( cos( ang ), sin( ang ) );
}

/**  Distance from p to segment ab.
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
    vec2  pa = p - a, ba = b - a;
    float h = clamp( dot( pa, ba ) / max( dot( ba, ba ), 1e-6 ), 0.0, 1.0 );
    return length( pa - ba * h );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  p = ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( aspect, 1.0 );

    float spread = ( spreadP > 0.05 ) ? spreadP : 1.0;
    float sz = ( sizeP > 0.05 ) ? sizeP : 1.0;
    float hue = ( hueP > 0.001 ) ? hueP : 0.0;

    // Night sky: a faint nebula from the photo, breathing with the swell.
    vec3 sky = img( clamp( p * 0.25 + 0.5, 0.0, 1.0 ) ) * ( 0.09 + 0.14 * audioSwell );
    // Background stars, fixed.
    vec2  g = floor( p * 40.0 );
    float hs = hash11( dot( g, vec2( 1.0, 57.0 ) ) );
    float bg = step( 0.97, hs ) * ( 0.3 + 0.5 * hash11( hs * 31.0 ) )
               * exp( -length( fract( p * 40.0 ) - 0.5 ) * 12.0 );
    vec3  col = sky + vec3( 0.7, 0.8, 1.0 ) * bg * 0.9;

    // The constellation: 96 stars and 95 struts.  Stars fade with age; the
    // strut between two stars is drawn only when both notes sounded (pen
    // down), and a big pitch leap makes it a long, bright strut.
    vec3  star_col = imgPalette( hue * 0.159 + 0.7 );
    vec3  line_col = imgPalette( hue * 0.159 + 0.3 );
    float acc = 0.0, lines = 0.0;
    vec2  prev_pos = vec2( 0.0 );
    float prev_m = 0.0, prev_ends = 0.0;
    // The stars glide along the spiral with the step under way (audioMelodyPhase): on the ring's whole steps every
    // star moved one place at once, 12.5 times a second while a melody played (163 jump frames in 22 s, jump
    // screening of 02.12.2026).  The newest fades in over its step, the oldest out over its last two.
    float ph = clamp( audioMelodyPhase, 0.0, 1.0 );
    for ( int k = 0; k < 96; ++k )
    {
        float m = melodyAgo( k );
        float pen = smoothstep( 0.02, 0.06, m );
        float kc = float( k ) + ph;
        vec2  sp = starPos( kc, m, spread );
        float age = kc / 96.0;
        float ends = smoothstep( 0.0, 1.0, kc ) * ( 1.0 - smoothstep( 94.0, 96.0, kc ) );
        float d = length( p - sp );
        float bright = ( 1.0 - age * 0.85 ) * pen * ends;
        // Star core + halo; the newest ones flare on an onset (by their continuous age: by index the flare left a
        // star at every step).
        // (the core 1.4 times as wide, its peak as bright, since 04.12.2026: a star of 0.02 slid about its own size a
        // frame along the spiral and the sky shimmered -- the measure 1.0 on the catalogue bench)
        float core = exp( -d * d * ( 1280.0 / ( sz * sz ) ) );
        float halo = exp( -d * ( 28.0 / sz ) ) * 0.22;
        float flare = 1.0 + 0.4 * audioOnset * ( 1.0 - smoothstep( 0.0, 2.0, kc ) ); // (2.5 until 04.12.2026, V7d)
        acc += ( core + halo ) * bright * flare;
        if ( k > 0 )
        {
            float both = pen * smoothstep( 0.02, 0.06, prev_m );
            float ld = segDist( p, prev_pos, sp );
            float leap = abs( m - prev_m );
            lines += exp( -ld * 380.0 ) * both * ( 0.6 + 1.2 * leap ) * ( 1.0 - age * 0.8 ) * ends * prev_ends;
        }
        prev_pos = sp;
        prev_m = m;
        prev_ends = ends;
    }
    // Twinkle with melodic activity.
    float tw = 0.85 + 0.35 * sin( sceneAdvance * 6.0 + p.x * 40.0 ) * clamp( audioDeltaPitch * 2.0, 0.0, 1.0 );
    // Stars x2.0 and struts x1.5 (17.10.2026): the frame averaged 0.01..0.04 -- a few dim dots, the struts that
    // draw the tune barely visible.
    col += star_col * acc * 2.0 * tw + line_col * lines * 1.5;

    // Fallback when the host has no melody yet (probe render, silence): a
    // slow procedural constellation, so the sky is never just empty.
    // (faded in and out over 0.01 .. 0.03 of the melody's energy since 04.12.2026: switched at 0.02, the procedural
    // stars stood in the sky or left it in one frame whenever a melody came or went)
    float energy = audioMelody[0] + audioMelody[24] + audioMelody[48] + audioMelody[72];
    float fallback = 1.0 - smoothstep( 0.01, 0.03, energy );
    if ( fallback > 0.0 )
    {
        float ph = sceneAdvance * 0.4;
        for ( int k = 0; k < 12; ++k )
        {
            float fk = float( k );
            vec2  sp = 0.45 * spread * vec2( cos( fk * 1.7 + ph ), sin( fk * 2.3 + ph * 0.7 ) );
            col += star_col * exp( -length( p - sp ) * length( p - sp ) * 900.0 ) * fallback;
        }
    }

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
