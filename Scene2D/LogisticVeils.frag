#version 330 core
/*****************************************************************************\
 *                              LogisticVeils.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  LOGISTIC VEILS: the bifurcation diagram of the logistic map x -> r x (1 - x) hung as veils -- each column a
 *  value of r, its brightness the density of the orbit there: one bright thread splitting in two, four, eight,
 *  dissolving into the chaotic veils with their dark windows of order.
 *
 *  Mirrored about the middle and rolling endlessly sideways through the parameter range, as if the curtains were
 *  drawn past.  The veils glow in the photo's colours.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the range of r shown: quiet music lingers in the period doublings, loud music in the chaos
 *    audioDropSlow   -> a drop lights the veils up (light, eased)
 *    audioAdvance    -> the curtains roll (integrated)
 *    audioKick       -> the threads flash (light)
 *
 *  Knobs: spanP (how wide a range of r), glowP (how soft the threads are), photoP (photo share), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;      ///< Seconds since this scene was activated.
uniform float sceneAdvance;   ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioDropSlow;  ///< The drop's envelope with an eased rise (half a second), 0..1: geometry may follow it
                              ///< (rule V7d).

uniform float spanP;  ///< Span knob: how wide a range of r, 0..1.
uniform float glowP;  ///< Glow / afterglow knob, 0..1.
uniform float photoP; ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

/**  Mirror-repeat in the shader (the engine's textures mirror, the editor's repeat -- doing it here makes both
 * identical).
 *
 * @param uv  The coordinate, any range. (in)
 *
 * @return
 *   The coordinate mirror-repeated into 0..1.
 *
 * Identity inside [0,1].
 **/
vec2 mirrorUV( vec2 uv )
{
    return 1.0 - abs( fract( uv * 0.5 ) * 2.0 - 1.0 );
}
/**  The photo at a mip level: lod 0 is full detail, ~4 a soft field, ~7 broad masses.
 *
 * @param uv   Coordinate in the photo (mirror-repeated outside 0..1). (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The cross-faded photo colour (RGB).
 **/
vec3 imgLod( vec2 uv, float lod )
{
    uv = mirrorUV( uv );
    return ( interpolation * textureLod( tex0, uv, lod ) + ( 1.0 - interpolation ) * textureLod( tex1, uv, lod ) ).rgb;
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
    vec3  pc = imgLod( clamp( vec2( 0.5 ) + rad * vec2( cos( ang ), sin( ang ) ), 0.0, 1.0 ), 4.0 );
    float pg = dot( pc, vec3( 0.333 ) );
    return mix( vec3( pg ), pc, 0.55 + 0.45 * audioValence );
}

/**  Centred coordinates: y in -0.5..0.5, x scaled by the aspect.
 *
 * @return
 *   The pixel's centred coordinate (y in -0.5..0.5, x scaled by the aspect).
 **/
vec2 screenP()
{
    return ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( resolution.x / resolution.y, 1.0 );
}
/**  House finish: loudness brightness and the soft highlight roll-off.
 *
 * @param col  The scene's colour; written to fragColor after the finish. (in)
 **/
void finish( vec3 col )
{
    col *= 0.9 + 0.2 * audioLevel;
    vec3 t = max( col, 0.0 );
    t /= 1.0 + 0.35 * max( t.r, max( t.g, t.b ) );
    fragColor = vec4( clamp( t, 0.0, 1.0 ), 1.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 p = screenP();
    vec2 q = vec2( p.x, abs( p.y ) );
    // the window of r: a slow back and forth between 2.9 and 4, pushed toward the chaos by the music
    float roll = 0.5 + 0.5 * sin( 0.02 * sceneTime + 0.004 * audioAdvance );
    float lo = 3.35 + 0.35 * roll * ( 0.6 + 0.4 * clamp( audioSwell, 0.0, 1.0 ) ); // always reaching into the chaos
    float span = 0.2 + 0.4 * clamp( spanP, 0.0, 1.0 );
    float r = clamp( lo + ( q.x / 1.7777778 + 0.5 ) * span, 2.5, 4.0 );
    float y = 1.0 - q.y * 2.0; // x of the map, 0 at the edges .. 1 in the middle
    float pix = 2.0 / resolution.y;
    // (at least 2.5 pixels since 04.12.2026, 1.5 until then: in the chaos the orbit's points are a new scatter every
    // frame, and a pixel and a half apart they sparkled -- the shimmer measure 1.06 on the catalogue bench)
    float sig = pix * ( 2.5 + 4.0 * clamp( glowP, 0.0, 1.0 ) );
    // the orbit's density at this height: count the orbit points falling near it (after a run-in)
    float x = 0.3;
    for ( int i = 0; i < 60; ++i )
        x = r * x * ( 1.0 - x );
    float dens = 0.0;
    for ( int i = 0; i < 160; ++i )
    {
        x = r * x * ( 1.0 - x );
        float d = ( x - y ) / sig;
        dens += exp( -d * d );
    }
    dens = 1.0 - exp( -dens * 0.12 );
    vec2 uv = p * 0.7 + 0.5 + vec2( 0.0, 0.2 * ( r - 3.4 ) );
    vec3 photo = imgLod( uv, 1.0 );
    vec3 tone = imgPalette( 0.25 + 0.5 * ( r - 2.9 ) + 0.03 * audioPhase );
    vec3 veil = mix( tone * 1.3, photo * 1.4, 0.3 + 0.5 * clamp( photoP, 0.0, 1.0 ) );
    vec3 col = imgLod( uv, 3.0 ) * 0.08
               // (the kick and the eased drop at 40 % since 04.12.2026: 0.6 kick and 0.5 of the raw drop, V7d)
               + veil * dens
                     * ( 0.8 + 0.32 * clamp( audioKick, 0.0, 1.0 ) * dens + 0.32 * clamp( audioDropSlow, 0.0, 1.0 ) );
    finish( col );
}
