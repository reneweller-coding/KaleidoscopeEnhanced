#version 330 core
/*****************************************************************************\
 *                              PlasmaFlow.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  The source image MARBLED and refracted by a flowing plasma field, folded into mirror symmetry so it reads like
 *  liquid stained glass.
 *
 *  The plasma is no longer the picture (it used to be a full-screen sine field with the image as a 40% tint) -
 *  instead the plasma is a FLOW that warps the actual picture, and its iridescence tints the folded image.  So the
 *  *image* is the star.
 *
 *    sidesP/scaleP/flowAmtP -> per-activation character (fold, scale, marbling)
 *    audioSwell   -> plasma scale + warp breathing (slow; loudness -> size)
 *    audioValence -> iridescence saturation; audioCentroid -> slow hue drift
 *    audioPhase   -> smooth flow (jump-free); audioBarPhase -> per-bar hue sweep
 *    audioBeat    -> sheen; audioLevel -> picture brightness
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float audioBeat;     ///< Beat envelope, 0..1.
uniform float audioLevel;    ///< Overall loudness, 0..1.
uniform float audioCentroid; ///< Spectral centroid (brightness of the sound), 0..1.
uniform float audioValence;  ///< Mood valence: 0 dark .. 1 bright.
uniform float audioPhase;    ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;    ///< slow loudness swell -> plasma scale/warp breathe
uniform float audioBarPhase; ///< 0..1 per bar -> gentle per-bar hue sweep

// Per-activation variety (re-rolled each activation; 0 = default):
uniform int   sidesP;         ///< mirror fold count (0 -> 4; 2..8)
uniform float scaleP;         ///< plasma scale      (0 -> 6.0; 3.5 = broad, 8 = busy)
uniform float flowAmtP;       ///< marbling strength (0 -> 0.10; 0.06..0.16)
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).

const float Pi = 3.14159265358979; ///< Pi.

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

/**  Kaleidoscope fold of the coordinate with the given mirrors.
 *
 * @param p      The coordinate (centred). (in)
 * @param sides  Number of mirrors. (in)
 *
 * @return
 *   The folded coordinate.
 **/
vec2 kaleido( vec2 p, float sides )
{
    float a = atan( p.y, p.x );
    float r = length( p );
    float seg = Pi / sides;
    a = mod( a + Pi, 2.0 * seg ) - seg;
    a = abs( a );
    return vec2( cos( a ), sin( a ) ) * r;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 uv = gl_FragCoord.xy / resolution.xy;
    vec2 p = ( gl_FragCoord.xy - 0.5 * resolution.xy ) / resolution.y;

    p = rot( audioPhase * 0.2 + time * 0.02 ) * p;

    // Mirror symmetry: FIXED per activation.  (The old floor(valence) fold
    // snapped the whole frame; the old arousal-driven scale rescaled the
    // entire sine field every frame -> the "Gezappel".)
    vec2 fp = kaleido( p, float( ( sidesP >= 2 ) ? sidesP : 4 ) );

    float t = time * 0.2 + audioPhase * 0.5;
    // Plasma scale is constant per activation and breathes only with the
    // SLOW swell (loudness -> size).
    float scale = ( ( scaleP <= 0.01 ) ? 6.0 : scaleP ) * ( 1.0 + 0.06 * audioSwell );
    vec2  q = fp * scale;

    // Plasma value.
    float v = sin( q.x + t );
    v += sin( q.y * 1.3 + t * 1.1 );
    v += sin( ( q.x + q.y ) * 0.7 + t * 0.8 );
    float cx = q.x + 2.0 * sin( t * 0.3 );
    float cy = q.y + 2.0 * cos( t * 0.4 );
    v += sin( sqrt( cx * cx + cy * cy ) * 1.2 + t * 1.5 );
    v *= 0.25; // ~[-1, 1]

    // Plasma FLOW warps the folded picture (marbling).  The warp amplitude
    // breathes only with the SLOW swell (the old audioLevel term wobbled it).
    vec2  flow = vec2( sin( q.y * 1.3 + t * 1.1 ), cos( q.x + t ) );
    float flow_amt = ( ( flowAmtP <= 0.001 ) ? 0.10 : flowAmtP )
                     * ( 0.7 + 0.5 * audioSwell );
    vec2  iuv = fp * 0.6 + 0.5 + flow * v * flow_amt;
    vec3  pic = img( 1.0 - abs( fract( 0.5 * ( iuv ) ) * 2.0 - 1.0 ) );

    // Iridescent plasma sheen tints the picture.  The hue moves only via slow
    // terms (the old audioPitch key jumped with every note) and sweeps gently
    // once per bar (continuous across the bar wrap).
    float hue = fract( 0.5 + 0.5 * v + time * 0.01 + 0.08 * audioCentroid
                       + 0.10 * sin( audioBarPhase * 6.28318 ) );
    vec3  sheen = hsv2rgb( vec3( hue, 0.45 + 0.55 * audioValence, 1.0 ) );

    vec3 col = pic * ( 0.75 + 0.45 * audioLevel );
    col = mix( col, col * sheen * 1.7, 0.5 );   // marble the image
    col += sheen * ( 0.10 + 0.13 * audioBeat ); // beat sheen
    col *= ( 1.0 + 0.15 * audioSwell );

    fragColor = vec4( clamp( col, 0.0, 1.0 ), 1.0 );
}
