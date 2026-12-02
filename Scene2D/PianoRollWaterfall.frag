#version 330 core
/*****************************************************************************\
 *                              PianoRollWaterfall.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PIANO ROLL WATERFALL: the melody falling onto a keyboard.
 *
 *  The 96-sample melody history is drawn as note bars descending toward a keyboard along the bottom -- the newest
 *  sample just above the keys, the oldest at the top -- scrolling steadily with the sample clock; the key of each
 *  sounding pitch class lights (chroma), the hammer flashes on the kick, the photo is the piano's lid mirror and
 *  the bars' colour. Camera fixed above the keys.
 *
 *  Audio Reactivity:
 *    audioMelody[96] / audioMelodyHead / audioMelodyPhase -> the falling bars (continuous history, gliding)
 *    audioChroma[12] -> key light (light)
 *    audioKick       -> hammer flash (light)
 *    audioSwell      -> stage light (slow)
 *    audioLevel      -> brightness
 *
 *  Per-activation variety: octavesP, widthP, hueP.
 *
 *  @author René Weller
 */
out vec4          fragColor;     ///< The pixel's colour (output).
uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneAdvance;     ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float sceneTime;        ///< Seconds since this scene was activated.
uniform float audioAdvance;     ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                ///< backwards).
uniform float audioMelody[96];  ///< The melody: the dominant pitch every ~80 ms, a ring of 96 (~7.7 s); 0 = no clear
                                ///< pitch.
uniform float audioMelodyHead;  ///< Head of the audioMelody ring as a position 0..1 (the newest sample just behind it).
uniform float audioMelodyPhase; ///< Progress toward the next audioMelody sample, 0..1 (the history glides by it).
uniform float audioChroma[12];  ///< Pitch-class energies (12 values).
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioLevel;       ///< Overall loudness, 0..1.
uniform float audioChromaHue;   ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;     ///< Mood valence: 0 dark .. 1 bright.

uniform float octavesP; ///< Octaves knob, 0..1.
uniform float widthP;   ///< Width knob, 0..1.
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

/**  The melody at an age on the screen, gliding with the step under way.
 *
 * @param ago  Samples ago (0 = the newest edge, continuous). (in)
 * @param vis  How far the segment there is shown: the newest fades in over its first step, the oldest out. (out)
 *
 * @return
 *   The melody pitch, 0..1.
 *
 * The ring is read at ago - audioMelodyPhase, so the history scrolls continuously; the segment between two samples
 * fades by its own age (whole steps plus the step under way), which runs on through a step.  Until 02.12.2026 the
 * history sat on the ring's whole steps -- everything moved one sample every 80 ms -- and the newest edge was mixed
 * with the ring's write head, the oldest sample.
 **/
float melodyAt( float ago, out float vis )
{
    float ph = clamp( audioMelodyPhase, 0.0, 1.0 );
    int   hi = int( audioMelodyHead * 96.0 + 0.5 ) % 96;
    float k = clamp( ago - ph, -1.0, 94.0 );
    float k0 = floor( k );
    float s = k0 + ph; // the segment's own age
    vis = smoothstep( 0.0, 1.0, s ) * ( 1.0 - smoothstep( 92.0, 94.0, s ) );
    int i0 = int( k0 );
    return mix( audioMelody[( hi + 95 - max( i0, 0 ) ) % 96], audioMelody[( hi + 95 - min( i0 + 1, 95 ) ) % 96],
                k - k0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  p = ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( aspect, 1.0 );

    float hue = ( hueP > 0.001 ) ? hueP : 0.0;
    float octaves = 2.0 + 2.0 * clamp( octavesP, 0.0, 1.0 );
    float keys = octaves * 12.0;
    float span = aspect * ( 0.85 + 0.12 * clamp( widthP, 0.0, 1.0 ) );
    float light = 0.6 + 0.6 * clamp( audioSwell, 0.0, 1.0 );
    float key_top = -0.28;

    // The lid: the photo mirrored and dark above the keys (the piano's
    // polished lid), the stage light on it.
    vec3 col = img( vec2( p.x / aspect + 0.5, 0.9 - ( p.y + 0.5 ) * 0.4 ) ) * imgPalette( hue * 0.159 + 0.6 ) * 0.45
                   * light
               + 0.03;
    col *= 0.5 + 0.5 * smoothstep( 0.5, key_top, p.y );
    // Key lanes on the lid: faint lines so the bars have a grid to fall along.
    col += vec3( 0.05 ) * pow( 0.5 + 0.5 * cos( ( p.x / span + 0.5 ) * keys * 6.2831853 ), 30.0 )
           * step( abs( p.x ), span * 0.5 ) * step( key_top, p.y );
    // The bars: for each screen row above the keys, the age of the sample
    // (rows nearer the keys are newer); the pitch gives the x position.
    float ago = ( p.y - key_top ) / ( 0.5 - key_top ) * 90.0;
    if ( p.y > key_top && p.y < 0.5 )
    {
        float vis;
        float m = melodyAt( ago, vis );
        // A bar exists where the melody value is non-zero: its x is the
        // pitch mapped onto the keys.
        float key = floor( m * keys ); // quantised to a key: bars, not a wavy line
        float x = ( ( key + 0.5 ) / keys - 0.5 ) * span;
        float key_w = span / keys;
        float bar = smoothstep( key_w * 0.5, key_w * 0.42, abs( p.x - x ) ) * step( 0.02, m ) * vis;
        // The bar segments: brightness by the age (newest bright), colour
        // by the pitch class of the sample.
        int  cls = int( mod( floor( m * keys ), 12.0 ) );
        vec3 bc = imgPalette( hue * 0.159 + float( cls ) / 12.0 ) * 1.5 + 0.2;
        col = mix( col, bc * ( 1.0 - ago / 96.0 * 0.6 ) * light, bar * 0.9 );
        col += bc * exp( -abs( p.x - x ) * 12.0 ) * step( 0.02, m ) * 0.2 * ( 1.0 - ago / 96.0 ) * vis;
    }
    // The keyboard: white and black keys; the sounding classes light.
    if ( p.y <= key_top && p.y > -0.5 )
    {
        float kx = ( p.x / span + 0.5 ) * keys;
        float ki = floor( kx );
        float kf = fract( kx );
        int   cls = int( mod( ki, 12.0 ) );
        bool  black = ( cls == 1 || cls == 3 || cls == 6 || cls == 8 || cls == 10 );
        float e = clamp( audioChroma[cls] * 1.5, 0.0, 1.0 );
        vec3  white = vec3( 0.92, 0.9, 0.85 ) * light;
        vec3  black_key = vec3( 0.08, 0.08, 0.09 );
        float black_zone = step( key_top - 0.13, p.y ); // black keys are short
        vec3  key = ( black && black_zone > 0.5 ) ? black_key : white;
        float gap = smoothstep( 0.06, 0.0, min( kf, 1.0 - kf ) ) * 0.6;
        key *= 1.0 - gap;
        vec3 lit = imgPalette( hue * 0.159 + float( cls ) / 12.0 ) * 1.6 + 0.2;
        key = mix( key, lit, e * 0.8 );
        key += lit * audioKick * e * 0.6;
        col = mix( col, key, step( abs( p.x ), span * 0.5 ) );
        // Key front edge.
        col *= 0.75 + 0.25 * smoothstep( -0.5, -0.45, p.y );
    }
    // The hammer line: a bright rule at the key top, flashing on the kick.
    col += imgPalette( hue * 0.159 + 0.9 ) * smoothstep( 0.005, 0.0, abs( p.y - key_top ) )
           * step( abs( p.x ), span * 0.5 ) * ( 0.3 + 1.2 * audioKick );
    col *= 0.75 + 0.5 * audioLevel;

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
