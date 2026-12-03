#version 330 core
/*****************************************************************************\
 *                              RhythmLoomWeave.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  RHYTHM LOOM WEAVE: a loom weaving the music into cloth.
 *
 *  Thirty- two warp threads run top to bottom, one per spectrum band, lit by their band; the weft shuttle crosses
 *  on the scene clock, laying a new row each pass, and the cloth already woven scrolls slowly down carrying the
 *  photo in its weave (the photo is the pattern card).  The kick is the beater striking the row home (a flash along
 *  the fell line), the treble glints the shuttle.  Camera still.
 *
 *  Audio Reactivity:
 *    audioSpectrum[32] -> warp thread light (light)
 *    sceneAdvance      -> shuttle and cloth advance (continuous)
 *    audioKick         -> beater flash (light)
 *    audioHigh         -> shuttle glint (light)
 *    audioSwell        -> loom lamp (slow)
 *    audioLevel        -> brightness
 *
 *  Per-activation variety: pitchP (thread spacing), weaveP (pattern), hueP.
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
uniform float audioSwell;        ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioLevel;        ///< Overall loudness, 0..1.
uniform float audioChromaHue;    ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;      ///< Mood valence: 0 dark .. 1 bright.

uniform float pitchP; ///< Pitch knob, 0..1.
uniform float weaveP; ///< Weave knob: pattern, 0..1.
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  p = ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( aspect, 1.0 );

    float hue = ( hueP > 0.001 ) ? hueP : 0.0;
    float span = aspect * ( 0.8 + 0.15 * clamp( pitchP, 0.0, 1.0 ) );
    float weave = 1.0 + floor( clamp( weaveP, 0.0, 1.0 ) * 2.0 ); // 1 plain, 2 twill-ish, 3 satin-ish
    float lamp = 0.6 + 0.6 * clamp( audioSwell, 0.0, 1.0 );
    float clock = sceneAdvance * 0.6 + sceneTime * 0.12;
    float fell_y = 0.05; // the fell line: rows are beaten here
    float row_h = 0.022;
    float rows_done = clock * 1.5;        // rows woven so far (continuous)
    float shuttle_t = fract( rows_done ); // the shuttle's pass across the row

    // The loom frame: dark wood.
    vec3  col = vec3( 0.08, 0.06, 0.04 ) + imgPalette( hue * 0.159 + 0.6 ) * 0.03;
    float in_warp = step( abs( p.x ), span * 0.5 );
    // Warp: 32 threads, lit by their band; above the fell they hang taut.
    float tx = ( p.x / span + 0.5 ) * 32.0;
    int   band = int( clamp( floor( tx ), 0.0, 31.0 ) );
    float within = fract( tx ) - 0.5;
    float thread = smoothstep( 0.32, 0.18, abs( within ) );
    float e = clamp( audioSpectrum[band] * 1.6, 0.0, 1.0 );
    vec3  warp_col = mix( vec3( 0.85, 0.8, 0.7 ), imgPalette( hue * 0.159 + float( band ) / 32.0 ), 0.5 ) * lamp;
    // The heddles lift alternate threads above the fell (the shed), shown
    // as a gentle vertical offset that alternates per row on the clock.
    float shed = sin( rows_done * 3.14159 ) * ( mod( float( band ), 2.0 ) * 2.0 - 1.0 );
    float above = step( fell_y, p.y );
    col = mix( col, warp_col * ( 0.35 + 0.9 * e ) * ( 0.85 + 0.15 * shed * above ), thread * in_warp * above );
    // The cloth below the fell: rows scroll down; each row is a weft thread
    // over/under the warp by the weave pattern; the photo is the card that
    // decides the weft colour per row and thread.
    if ( p.y < fell_y && in_warp > 0.5 )
    {
        // The row at this place, counted from the first: the cloth runs down from the fell as rows are woven, and
        // a row keeps its number, its pattern card line and its over-and-under all the way.  Counted from the
        // fell with the woven fraction added, the rows ran up toward the fell and fell back a row at every new
        // one: the over-and-under flipped and every row took the card line two further on, at once (22 times its
        // neighbourhood on the recheck of the catalogue bench, 03.12.2026).
        float s = rows_done - ( fell_y - p.y ) / row_h;
        float row_idx = floor( s );
        float rw = fract( s ) - 0.5;
        float over = mod( floor( tx ) + row_idx * weave, 2.0 ); // weave pattern: which thread is on top
        vec2  card_uv = vec2( fract( tx / 32.0 ), fract( row_idx * 0.013 ) );
        vec3  weft = img( card_uv ) * 1.3;
        weft = mix( weft, weft * imgPalette( hue * 0.159 + 0.3 ) * 1.5, 0.3 ) * lamp;
        float weft_thread = smoothstep( 0.42, 0.3, abs( rw ) );
        vec3  cloth_warp = warp_col * ( 0.5 + 0.5 * e );
        vec3  cloth = mix( cloth_warp * thread + col * ( 1.0 - thread ), weft, weft_thread * over );
        cloth = mix( cloth, weft, weft_thread * ( 1.0 - over ) * 0.35 );
        col = cloth;
    }
    // The fell line and the beater: a flash on the kick.
    col += imgPalette( hue * 0.159 + 0.9 ) * smoothstep( 0.01, 0.0, abs( p.y - fell_y ) ) * in_warp
           // (03.12.2026: the drums' light at 40 %, the catalogue bench counted it as flicker or a jump)
           * ( 0.3 + 0.6 * audioKick );
    // The shuttle: a bright bobbin crossing at the fell on the clock.
    float sx = ( shuttle_t * 2.0 - 1.0 ) * span * 0.5 * ( mod( floor( rows_done ), 2.0 ) * 2.0 - 1.0 );
    float shuttle = smoothstep( 0.05, 0.03, abs( p.x - sx ) ) * smoothstep( 0.02, 0.012, abs( p.y - fell_y - 0.02 ) );
    col = mix( col, vec3( 0.9, 0.75, 0.45 ) * lamp, shuttle );
    // (03.12.2026: the drums' light at 40 %, the catalogue bench counted it as flicker or a jump)
    col += vec3( 1.0 ) * shuttle * clamp( audioHigh * 0.8, 0.0, 1.0 ) * 0.6;
    // The weft trailing from the shuttle back to the selvedge.
    float trailing = step( min( sx, -span * 0.5 * ( mod( floor( rows_done ), 2.0 ) * 2.0 - 1.0 ) ), p.x )
                     * step( p.x, max( sx, -span * 0.5 * ( mod( floor( rows_done ), 2.0 ) * 2.0 - 1.0 ) ) );
    col += imgPalette( hue * 0.159 + 0.3 ) * smoothstep( 0.006, 0.0, abs( p.y - fell_y - 0.02 ) ) * trailing * 0.6;
    // Loom side rails.
    col = mix( col, vec3( 0.3, 0.2, 0.1 ) * lamp, smoothstep( 0.02, 0.0, abs( abs( p.x ) - span * 0.5 - 0.03 ) ) );
    col *= 0.75 + 0.5 * audioLevel;

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
