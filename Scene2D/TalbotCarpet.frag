#version 330 core
/*****************************************************************************\
 *                              TalbotCarpet.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TALBOT CARPET: the quantum carpet -- light behind a grating repeats itself at the Talbot distance, and in
 *  between it forms images of the grating at every rational fraction, halved, thirded, shifted: a fractal weave of
 *  ever finer copies.
 *
 *  The carpet rolls past endlessly (it is periodic in the propagation direction), mirrored about the centre; its
 *  brightness lays bare the photo, its phase tints it.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the carpet rolls (integrated)
 *    audioSectionId  -> each section changes the slit width (the carpet's character; crossfaded over four seconds)
 *    audioKick       -> the brightest knots flash (light)
 *
 *  Knobs: periodP (grating periods across the frame), slitP (the first slit width), photoP (photo share), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;        ///< Seconds since this scene was activated.
uniform float sceneAdvance;     ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;     ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                ///< backwards).
uniform float audioLevel;       ///< Overall loudness, 0..1.
uniform float audioValence;     ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue;   ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSectionId; ///< Slot of the current song section in the analyzer's fingerprint store (-1: none yet).
uniform float audioSectionAge;  ///< Seconds since the current song section began.
uniform float audioSectionPrev; ///< Slot of the previous song section.

uniform float periodP; ///< Period knob: grating periods across the frame, 0..1.
uniform float slitP;   ///< Slit knob: the first slit width, 0..1.
uniform float photoP;  ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  The carpet's complex amplitude: the grating's Fourier series propagated (Fresnel), 25 orders.
 *
 * @param x  The transverse coordinate, in grating periods. (in)
 * @param z  The propagation distance, in Talbot lengths. (in)
 * @param w  The slit width, a fraction of the period. (in)
 *
 * @return
 *   The complex amplitude.
 **/
vec2 carpet( float x, float z, float w )
{
    vec2 s = vec2( 0.0 );
    for ( int n = -12; n <= 12; ++n )
    {
        float fn = float( n );
        float cn = n == 0 ? w : sin( 3.14159265 * fn * w ) / ( 3.14159265 * fn ); // a slit of width w
        float ph = 6.2831853 * fn * x - 3.14159265 * fn * fn * z * 2.0;           // Talbot length: z = 1 is one period
        s += cn * vec2( cos( ph ), sin( ph ) );
    }
    return s;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float periods = 3.0 + 5.0 * clamp( periodP, 0.0, 1.0 );
    float x = p.x * periods;
    float z = abs( p.y ) * 1.2 + 0.03 * sceneTime + 0.004 * audioAdvance;
    float k = floor( clamp( slitP, 0.0, 0.999 ) * 3.0 ) + max( audioSectionId, 0.0 );
    // The section before is audioSectionPrev: the ids are slots of the analyser's store, not a count, so "the id
    // minus one" was another look than the one on screen and the picture jumped at the change (03.12.2026).
    float w_now = 0.12 + 0.08 * mod( k, 3.0 ),
          w_before = 0.12 + 0.08 * mod( k - max( audioSectionId, 0.0 ) + max( audioSectionPrev, 0.0 ), 3.0 );
    float m = smoothstep( 0.0, 4.0, audioSectionAge );
    vec2  a = mix( carpet( x, z, w_before ), carpet( x, z, w_now ), m );
    float I = dot( a, a );
    float lit = 1.0 - exp( -I * 6.0 );
    float ph = atan( a.y, a.x ) / 6.2831853;
    vec2  uv = p * 0.7 + 0.5;
    vec3  photo = imgLod( uv, 0.6 );
    vec3  tone = imgPalette( ph + 0.03 * audioPhase );
    vec3  col = mix( tone * 1.2, photo * 1.4, 0.35 + 0.5 * clamp( photoP, 0.0, 1.0 ) ) * lit + photo * 0.05;
    col += mix( tone, vec3( 1.0 ), 0.6 ) * smoothstep( 0.85, 1.0, lit ) * 0.25 * ( 0.5 + clamp( audioKick, 0.0, 1.0 ) );
    finish( col );
}
