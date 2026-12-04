#version 330 core
/*****************************************************************************\
 *                              SpectrumFilter.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  The photo re-lit by the song's own EQ curve: its luminance is
 *
 *         filtered per spatial frequency upstream (texFFT) so bass dissolves
 *         the image into broad shapes while hi-hats cut its edges back in.
 *
 *  The original photo's colours are kept and only re-lit by the ratio of
 *  filtered to original luminance (mixP controls how strongly). Where texFFT's
 *  "work" channel shows the filter changing the image most, the frame glows
 *  in imgPalette's tint (a photo-sampled colour arc driven by
 *  audioChromaHue/audioAdvance/audioValence), boosted by audioBeat. A soft
 *  bloom grows with audioBassSlow, an unsharp-mask sharpen is driven by
 *  audioHighSlow, and audioKick gives the result an overall brightness pulse.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).
// Blend/CfxFFT*.comp transform the photo's luminance, weight each spatial
// frequency by the matching audio band and transform back: bass dissolves the
// image into broad shapes, hi-hats cut its edges back in.
//
// texFFT: R = filtered luma, G = |filtered - original| (where the filter is
// working hardest), B = original luma.

uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D texFFT;        ///< <- requests the FFT pass
uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioBeat;      ///< Beat envelope, 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioHighSlow;  ///< The high band over about a second, 0..1.
uniform float audioBassSlow;  ///< The low band over about a second, 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

uniform float     mixP;         ///< how much of the filtered luma to take
uniform float     glowP;        ///< Glow / afterglow knob, 0..1.
uniform sampler2D tex1;         ///< The next photo (cross-faded in by interpolation).
uniform float     audioAdvance; ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                ///< backwards).
uniform float audioValence;     ///< Mood valence: 0 dark .. 1 bright.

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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 uv = gl_FragCoord.xy / resolution;

    // through both photo slots: read from tex0 alone, the photo changed in one frame at its cross-fade's end
    // (02.12.2026, Tools/check_photo_fade.py)
    vec3 photo = img( uv );
    vec4 fft = texture( texFFT, uv );

    float lf = fft.r;              // filtered luminance
    float work = fft.g;            // how much this region was changed
    float l0 = max( fft.b, 1e-4 ); // original luminance

    // Re-light the ORIGINAL colours with the filtered luminance: the picture
    // keeps its palette and only its structure is rewritten by the music.
    float ratio = clamp( lf / l0, 0.0, 4.0 );
    vec3  col = photo * mix( 1.0, ratio, 0.55 + 0.45 * mixP ) * 1.6;

    // Where the filter is doing the most work, glow in the chroma colour —
    // this is the visible trace of the spectrum acting on the image.
    vec3 tint = imgPalette( 0.0 ) * 1.35;
    // (The fast light at half its strength, the bloom's reach on the swell: with the filter's bands calmed
    // (ComputeFX::stepFFT) these were what was left of the scene's flicker on the review bench, 03.12.2026.)
    // (the beat 40 % over the glow since 04.12.2026, it was 75 %; a sixth since the evening: the glow lies over most
    // of the frame, and with the kick the beat brightened the whole picture by a tenth within three frames -- a jump of
    // 12.3 on the catalogue bench with the event piece, where the filter's mask itself no longer moves on the fast
    // bands)
    col += tint * work * ( 0.8 + 2.2 * glowP ) * ( 0.6 + 0.1 * audioBeat );

    // Sub-bass pushes a soft bloom (the low bands are the coarse structure).
    vec3  soft = vec3( 0.0 );
    float r = 0.004 + 0.014 * clamp( audioSwell, 0.0, 1.0 );
    for ( int i = 0; i < 6; ++i )
    {
        float t = float( i ) * 1.0472;
        soft += texture( texFFT, uv + vec2( cos( t ), sin( t ) ) * r ).rrr;
    }
    col += photo * ( soft / 6.0 ) * 0.30 * audioBassSlow;

    // Treble sharpens: unsharp mask against the filtered luma.
    float hi = lf - ( soft.r / 6.0 );
    // (on the slowed treble since 04.12.2026: the whole frame sharpened and softened with every hat -- a jump on
    // the catalogue bench with the event piece, where the hats come in)
    col += vec3( hi ) * audioHighSlow * 0.5;

    col *= 1.0 + 0.05 * audioKick; // (0.10 until 04.12.2026, see the glow above)
    col = col / ( 1.0 + col * 0.25 );
    fragColor = vec4( col, interpolation );
}
