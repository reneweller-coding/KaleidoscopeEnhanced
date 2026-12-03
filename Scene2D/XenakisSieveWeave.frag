#version 330 core
/*****************************************************************************\
 *                              XenakisSieveWeave.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  XENAKIS SIEVE WEAVE: Xenakis' sieves: patterns of rhythm and pitch arise from superposed residue classes (modulo
 *  patterns); the picture is a weave of stripes that shine only where several sieves are open at once, with the
 *  photo as the colour.
 *
 *  Four sieves (two along the rows, two along the columns, moduli between three and nine) are blended, and the
 *  moduli glide with the harmony.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the moduli glide (integrated)
 *    audioAdvance     -> the phases of the sieves run on
 *
 *  Knobs: sizeP (the cell size), hueP.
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
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).

uniform float sizeP; ///< Size knob, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  A residue class of the Xenakis sieve, soft: 1 where the index is in the class.
 *
 * @param i   The cell index. (in)
 * @param m   The modulus. (in)
 * @param ph  The phase. (in)
 * @param w   The width of the class. (in)
 *
 * @return
 *   The value 0..1.
 **/
float sieve( float i, float m, float ph, float w )
{
    float x = fract( i / m + ph );
    float d = min( x, 1.0 - x ) * m;
    return 1.0 - smoothstep( w, w + 0.4, d );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  fc = gl_FragCoord.xy;
    float px = resolution.y / 270.0;
    float C = ( 6.0 + 8.0 * clamp( sizeP, 0.0, 1.0 ) ) * px;
    vec2  g = fc / C;
    vec2  ci = floor( g );
    vec2  f = fract( g );
    float t = 0.02 * audioHarmAdvance + 0.01 * sceneTime;
    float ph = 0.01 * audioAdvance;
    float m1 = 3.0 + 3.0 * ( 0.5 + 0.5 * sin( t ) );
    float m2 = 5.0 + 3.0 * ( 0.5 + 0.5 * sin( 1.3 * t + 1.0 ) );
    float m3 = 4.0 + 4.0 * ( 0.5 + 0.5 * sin( 0.9 * t + 2.0 ) );
    float m4 = 6.0 + 3.0 * ( 0.5 + 0.5 * sin( 1.7 * t + 4.0 ) );
    float s1 = sieve( ci.x, m1, ph, 0.9 );
    float s2 = sieve( ci.x, m2, 0.31 + ph * 1.3, 0.9 );
    float s3 = sieve( ci.y, m3, 0.17 - ph, 0.9 );
    float s4 = sieve( ci.y, m4, 0.53 + ph * 0.7, 0.9 );
    float cnt = s1 + s2 + s3 + s4;
    float lit = smoothstep( 1.1, 1.9, cnt );
    vec2  uvp = ( fc - 0.5 * resolution ) / resolution.y * 0.85 + 0.5;
    vec3  c = imgLod( uvp, 0.5 );
    float edge = smoothstep( 0.0, 0.08, min( min( f.x, 1.0 - f.x ), min( f.y, 1.0 - f.y ) ) );
    vec3  col = c * lit * ( 0.5 + 0.5 * edge ) + imgLod( uvp, 2.5 ) * 0.1;
    finish( col * 1.3 );
}
