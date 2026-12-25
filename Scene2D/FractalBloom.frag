#version 330 core
/*****************************************************************************\
 *                              FractalBloom.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Adapted from kishimisu's GLSL-tutorial fractal (2023) — https://www.shadertoy.com/view/mtyGWy  (palette by iq:
 *  iquilezles.org/articles/palettes) Original licensed CC BY-NC-SA 4.0 (attribution kept per the licence).
 *
 *  A glowing fractal "flower": a domain-repeating kaleidoscope of bright rings.
 *  Adapted to our engine:
 *    * Shadertoy -> ours (gl_FragCoord/resolution/time, GLSL 1.20).
 *    * IMAGE-FORWARD: the source image tiles into the fractal petals and tints the
 *      palette, and drifts through as a faint backdrop.
 *    * Audio-reactive & JUMP-FREE: gentle spin/animation via audioPhase; beats and
 *      onsets brighten the bloom; centroid/valence grade the palette.
 *
 *  @author kishimisu (the original shader, CC BY-NC-SA 4.0), René Weller (adaptation); palette after Inigo Quilez
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float audioPhase; ///< Rotation phase driven by the music (integrated, never jumps).

// Per-activation variety (re-rolled each activation; 0 = default):
uniform float iterZoomP;     ///< per-iteration zoom (0 -> 1.5; 1.3 = airy, 1.8 = dense)
uniform float ringFreqP;     ///< ring frequency     (0 -> 8.0; 5 = broad, 12 = filigree)
uniform float audioBeat;     ///< Beat envelope, 0..1.
uniform float audioOnset;    ///< Onset envelope (any instrument), 0..1.
uniform float audioLevel;    ///< Overall loudness, 0..1.
uniform float audioCentroid; ///< Spectral centroid (brightness of the sound), 0..1.
uniform float audioValence;  ///< Mood valence: 0 dark .. 1 bright.


uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).

/**  2D rotation matrix.
 *
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The rotation matrix.
 **/
mat2 rot( float a )
{
    float c = cos( a ), s = sin( a );
    return mat2( c, -s, s, c );
}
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
/**  iq-style cosine palette (https://www.shadertoy.com/view/dlVSDK).
 *
 * @param t  Position on the palette. (in)
 *
 * @return
 *   The colour (RGB).
 **/
vec3 palette( float t )
{
    return imgPalette( t );
}




/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 uv = ( 2.0 * gl_FragCoord.xy - resolution ) / resolution.y;
    uv = rot( audioPhase * 0.2 ) * uv; // gentle jump-free spin
    vec2  uv0 = uv;
    float T = time + audioPhase * 0.3;

    // Per-activation fractal character (constant during the scene):
    float iter_zoom = ( iterZoomP <= 0.01 ) ? 1.5 : iterZoomP;
    float ring_freq = ( ringFreqP <= 0.01 ) ? 8.0 : ringFreqP;

    vec3 col = vec3( 0.0 );
    for ( int i = 0; i < 4; ++i )
    {
        uv = fract( uv * iter_zoom ) - 0.5;
        float d = length( uv ) * exp( -length( uv0 ) );
        vec3  c = palette( length( uv0 ) + float( i ) * 0.4 + T * 0.4 );

        // The picture tiles into each fractal cell (a drifting crop, so the
        // fractal is coloured by the ever-changing image).
        vec3 pic = img(
            1.0 - abs( fract( 0.5 * ( uv + 0.5 + 0.12 * vec2( cos( T * 0.1 ), sin( T * 0.08 ) ) ) ) * 2.0 - 1.0 ) );
        c *= mix( vec3( 1.0 ), pic * 1.7, 0.6 );

        // Each level a quarter of the rings' period after the one before, and the phase running out from the centre:
        // every cell of every level had its ring at the same phase, the frame lit when they met the cells' centres
        // and fell to a tenth of that light within 0.3 s, every 2.8 s (13 flat frames on the catalogue bench,
        // 03.12.2026).  The rings travel outward now and the levels take turns.
        d = sin( d * ring_freq + T + float( i ) * 0.785398 + length( uv0 ) * 1.5 ) / ring_freq;
        d = abs( d );
        d = pow( 0.01 / d, 1.2 );
        col += c * d;
    }

    // beat glow (03.12.2026: at 40 %, the whole frame half as bright again on a beat)
    col *= 1.0 + 0.2 * audioBeat + 0.12 * audioOnset;

    // Mood grade.
    col *= mix( vec3( 0.75, 0.85, 1.20 ), vec3( 1.25, 1.05, 0.75 ), audioCentroid );
    float lum = dot( col, vec3( 0.299, 0.587, 0.114 ) );
    col = mix( vec3( lum ), col, 0.6 + 0.6 * audioValence );

    // Faint image backdrop so the picture reads even in the dark gaps.
    col += img( uv0 * 0.5 + 0.5 ) * 0.05 * ( 0.4 + 0.6 * audioLevel );

    // At most 3 (27.11.2026): the rings' pow( 0.01 / d, 1.2 ) has no upper bound, and with 16-bit intermediates the
    // bloom took all of it -- the median frame went from 0.15 to 0.41 luma.  An 8-bit target holds 1 either way.
    fragColor = vec4( min( col, vec3( 3.0 ) ), 1.0 );
}
