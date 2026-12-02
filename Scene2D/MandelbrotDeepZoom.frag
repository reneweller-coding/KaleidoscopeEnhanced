#version 330 core
/*****************************************************************************\
 *                              MandelbrotDeepZoom.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Displays the deep-zoom Mandelbrot fractal computed by Engine/CfxMandelbrot.comp (`texMandelbrot`): a real
 *  infinite mathematical zoom (double-single emulated precision, roughly 10,000x deeper than plain float32 before
 *  banding) rather than the photo-based Droste dive already in the catalogue.
 *
 *  R holds the smooth escape-time (negative = never escaped, an interior point), G an orbit-trap distance used to
 *  shade interior detail. Colour comes from imgPalette (the photo's own arc, key-locked) cycling with escape time,
 *  so every dive still carries the picture's colour family even though the STRUCTURE is pure mathematics. audioBeat
 *  pulses the rim brightness, audioCentroid tilts the palette's cycling speed. If the compute sim is unavailable,
 *  texMandelbrot reads 0 -> a flat dark field remains (R=0 reads as freshly-escaped, not garbage).
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform sampler2D texMandelbrot; ///< The deep-zoom iteration image (from the compute pass).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioCentroid;  ///< Spectral centroid (brightness of the sound), 0..1.
uniform float audioBeat;      ///< Beat envelope, 0..1.
uniform float audioOnset;     ///< Onset envelope (any instrument), 0..1.
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioLevel;     ///< Overall loudness, 0..1.

// Per-activation variety (re-rolled each activation; 0 = default):
uniform float cycleP; ///< colour-cycle speed across escape time (0 -> 1.0; 0.6..1.8)
uniform float glowP;  ///< rim brightness (0 -> 1.0; 0.7..1.4)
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
    return ( interpolation * texture( tex0, uv )
             + ( 1.0 - interpolation ) * texture( tex1, uv ) )
        .rgb;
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

/**  Rotates a colour's hue by an angle (about the grey axis).
 *
 * @param c  The colour. (in)
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The colour with its hue turned.
 **/
vec3 hueRot( vec3 c, float a )
{
    vec3  k = vec3( 0.57735026919 );
    float cs = cos( a ), sn = sin( a );
    return c * cs + cross( k, c ) * sn + k * dot( k, c ) * ( 1.0 - cs );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 uv = gl_FragCoord.xy / resolution;
    vec2 field = texture( texMandelbrot, uv ).rg;

    float cycle_v = ( cycleP <= 0.01 ) ? 1.0 : cycleP;
    float glow_v = ( glowP <= 0.01 ) ? 1.0 : glowP;

    vec3 col;
    if ( field.r < 0.0 )
    {
        // Interior (never escaped): shade from the orbit-trap distance.
        // Real orbit-trap values often cluster in a narrow range across a
        // whole interior "lake", so a plain linear map to brightness reads
        // as flat grey; banding (sin of a STEEP trap multiple) turns even a
        // narrow range into visible rings, the classic deep-zoom interior
        // treatment, instead of a uniform wash.
        float trap = field.g;
        float band = 0.5 + 0.5 * sin( trap * 40.0 );
        col = imgPalette( 0.15 + trap * 0.5 + band * 0.1 ) * ( 0.22 + 0.55 * band );
    }
    else
    {
        // Escaped: colour cycles with smooth escape time, phase-shifted
        // gently over time so the SAME structure slowly shifts palette
        // position even while the zoom itself is between resets.
        float t = field.r * cycle_v * 3.0 + time * 0.015 + audioPhase * 0.02;
        col = imgPalette( t ) * 2.2;

        // Rim glow: fresh escapees (low field.r within an escaped pixel's
        // own local neighbourhood isn't available here, so use field.r's
        // own high-frequency component as a cheap boundary-detail proxy)
        // pulse brighter on the beat.
        float rim = 1.0 - abs( fract( field.r * cycle_v * 3.0 ) * 2.0 - 1.0 );
        col += imgPalette( t + 0.3 ) * pow( rim, 4.0 ) * ( 0.6 + 0.6 * audioBeat ) * glow_v;
    }

    if ( hueP > 0.001 )
        col = hueRot( col, hueP );

    col *= glow_v * ( 1.1 + 0.3 * audioCentroid );
    col *= 1.0 + 0.35 * audioLevel;
    col += col * audioOnset * 0.15;

    vec3 cat_tone = clamp( col, 0.0, 1.0 ) * 0.8;
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( cat_tone, 1.0 );
}
