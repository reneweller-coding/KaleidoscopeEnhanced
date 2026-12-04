#version 330 core
/*****************************************************************************\
 *                              StereoSpectrum.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Stereo spectrum analyzer with 32 frequency bands per side.
 *
 *  Bass sits at the centre and treble runs out to the edges; the LEFT half's bar heights are scaled by the LEFT
 *  channel's energy and the RIGHT half by the RIGHT channel, so a wide stereo mix makes the two sides visibly
 *  differ.  The bars are filled with the (mirror-folded) source image and tinted across the rainbow; the central
 *  seam glows with the overall stereo width.  Many more bands and far more deflection than the old 3-per-side
 *  version.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float audioSpectrum[32];     ///< 32 log-spaced bands, 0..1 (self-normalised)
uniform float audioSpectrumSlow[32]; ///< The spectrum bands over half a second, 0..1: geometry may follow them (rule
                                     ///< V7d).
uniform vec3  audioStereoL;          ///< (low, mid, high) energies, LEFT channel
uniform vec3  audioStereoR;          ///< (low, mid, high) energies, RIGHT channel
uniform float audioStereo;           ///< overall stereo width 0..1
uniform float audioBeat;             ///< Beat envelope, 0..1.
uniform float audioPhase;            ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioBarPhase;         ///< 0..1 per bar -> gentle rainbow sweep

// Per-activation variety (re-rolled each activation; 0 = default):
uniform float ledP;           ///< LED row count (0 -> continuous bars; 10..22)
uniform float spanP;          ///< rainbow span  (0 -> 0.85; 0.5 = tight, 1.0 = full)
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.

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


/**  IMG-PALETTE (house standard): colours come from a rotating arc in the CURRENT slideshow image, so every
 * activation inherits a fresh palette from the photos; the arc follows the musical key (audioChromaHue is circular-
 * slewed = jump-free) with a slow advance drift, valence shapes saturation.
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

/**  HSV (all 0..1) to RGB.
 *
 * @param c  Hue, saturation and value, all 0..1. (in)
 *
 * @return
 *   The RGB colour.
 **/
vec3 hsv2rgb( vec3 c )
{
    vec3 p = imgPalette( c.x ) * 1.35; // photo-arc palette (house standard)
    return c.z * mix( vec3( 1.0 ), p, c.y );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 uv = gl_FragCoord.xy / resolution.xy;

    bool  left_half = uv.x < 0.5;
    float hx = left_half ? ( 0.5 - uv.x ) * 2.0 : ( uv.x - 0.5 ) * 2.0; // 0 centre .. 1 edge

    // Band index: bass in the middle, treble at the edges.
    float binf = clamp( hx * 32.0, 0.0, 31.0 );
    int   bin = int( binf );
    float amp = audioSpectrum[bin];
    // (a slow twin for what places things: rule V7d, 03.12.2026)
    float amp_s = audioSpectrumSlow[bin];

    // Per-channel gain so left/right differ with the stereo image.
    vec3  ch = left_half ? audioStereoL : audioStereoR;
    float gain = 0.55 + 0.9 * ( ( ch.x + ch.y + ch.z ) / 3.0 );
    // (no factor of the beat: every bar was a third higher within a frame of every beat -- rule V7d, 03.12.2026)
    float bar_h = clamp( amp_s * gain * 1.15, 0.0, 1.0 );

    // MIRRORED bars: they grow from the horizontal centre line up AND down
    // (classic symmetric EQ - much more balanced than the old bottom-up bars).
    float yy = abs( uv.y - 0.5 ) * 2.0;                         // 0 centre .. 1 edge
    float below = smoothstep( bar_h + 0.02, bar_h - 0.02, yy ); // 1 inside the bar

    // Thin gaps between the bars.
    float gap = smoothstep( 0.10, 0.22, fract( binf ) ) * smoothstep( 0.10, 0.22, 1.0 - fract( binf ) );
    gap = max( gap, 0.25 ); // never fully black between bars

    // LED segmentation: quantised rows with slim dark separators (0 = the
    // continuous-bar look).
    float led = 1.0;
    if ( ledP >= 1.0 )
    {
        float segd = 0.5 - abs( fract( yy * ledP ) - 0.5 ); // 0 at row boundary
        led = 0.55 + 0.45 * smoothstep( 0.08, 0.18, segd );
    }

    // Mirror-folded image fills the bars.
    vec3 pic = img( vec2( hx, uv.y ) );

    // Rainbow across the bands, sweeping gently once per bar (continuous).
    float span = ( spanP <= 0.01 ) ? 0.85 : spanP;
    vec3  bc = hsv2rgb( vec3( fract( binf / 32.0 * span + time * 0.02
                                     + 0.10 * sin( audioBarPhase * 6.28318 ) ),
                              0.75, 1.0 ) );

    vec3 col = pic * 0.18; // dim always-on backdrop
    col += pic * ( 0.85 * below * gap * led );
    col = mix( col, col * bc * 1.7, 0.5 * below * gap );
    col += bc * below * gap * led * ( 0.15 + 0.35 * amp + 0.35 * audioBeat );

    // Bright tip line along both bar ends + a soft afterglow above the tip.
    float tip = smoothstep( 0.018, 0.0, abs( yy - bar_h ) ) * gap;
    col += bc * tip * ( 1.0 + 0.3 * sin( uv.x * 60.0 + audioPhase * 2.0 ) );
    col += bc * exp( -max( yy - bar_h, 0.0 ) * 9.0 ) * 0.22 * amp * gap;

    // Central seam glows with the stereo width.
    float seam = smoothstep( 0.035, 0.0, abs( uv.x - 0.5 ) );
    col += vec3( 1.0 ) * seam * ( 0.10 + 0.90 * audioStereo );

    fragColor = vec4( clamp( col, 0.0, 1.0 ), 1.0 );
}
