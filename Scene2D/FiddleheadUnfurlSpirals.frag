#version 330 core
/*****************************************************************************\
 *                              FiddleheadUnfurlSpirals.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  FIDDLEHEAD UNFURL SPIRALS: fern fronds unfurling: spirals that open, hundreds side by side, each in another
 *  phase; the photo colours the fronds.
 *
 *  Every cell holds a spiral whose arm is drawn up to a length that breathes between a tight crozier and an open,
 *  only slightly curled frond; the phases run through the field as a wave, and the cycle is tied to the phrase.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhrasePos -> the unfurling: the length of the arm over the phrase (periodic)
 *    audioAdvance   -> the phases run through the field (integrated)
 *
 *  Knobs: sizeP (the size of the cells), hueP.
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
uniform float audioPhrasePos; ///< Position within the current 8-bar phrase, 0..1.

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
/**  Luminance of a colour (Rec. 601 weights).
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The luminance.
 **/
float luma( vec3 c )
{
    return dot( c, vec3( 0.299, 0.587, 0.114 ) );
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
    vec2  p = screenP();
    float S = 0.16 + 0.12 * clamp( sizeP, 0.0, 1.0 );
    vec2  q = p / S;
    vec2  ci = floor( q + 0.5 );
    vec2  gv = q - ci;
    float r = length( gv );
    float th = atan( gv.y, gv.x );
    float hnd = mod( ci.x + ci.y, 2.0 ) < 0.5 ? 1.0 : -1.0;
    float ph = 6.2831853 * audioPhrasePos + 0.6 * ci.x + 0.4 * ci.y + 0.02 * audioAdvance;
    float open = 0.5 - 0.5 * cos( ph );
    float turns = 3.2 - 1.9 * open;
    float c = 0.5 / ( turns * 6.2831853 );
    float thv = hnd * th;
    float nn = floor( ( r / c - thv ) / 6.2831853 + 0.5 );
    float arc = thv + 6.2831853 * nn;
    float d = abs( r - c * arc );
    float len = turns * 6.2831853;
    float inside = step( 0.0, arc ) * step( arc, len );
    float wd = 0.035 * ( 1.0 - 0.6 * arc / len ) + 0.01;
    float arm = ( 1.0 - smoothstep( wd * 0.6, wd, d ) ) * inside;
    vec3  col0 = imgLod( p * 0.85 + 0.5, 0.8 );
    vec3  col1 = imgLod( ( ci * S ) * 0.85 + 0.5, 1.5 );
    col1 = mix( vec3( luma( col1 ) ), col1, 1.4 );
    vec3  bg = col0 * 0.22;
    float tip = 1.0
                - smoothstep( 0.0, 0.06,
                              length( gv - c * len * vec2( cos( hnd * len ), sin( hnd * len ) ) * vec2( 1.0, 1.0 ) ) );
    vec3  col = mix( bg, col1 * ( 0.8 + 0.5 * ( 1.0 - arc / max( len, 1e-3 ) ) ) * 1.25, arm );
    finish( col );
}
