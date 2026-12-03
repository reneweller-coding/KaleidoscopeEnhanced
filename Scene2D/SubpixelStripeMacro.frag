#version 330 core
/*****************************************************************************\
 *                              SubpixelStripeMacro.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SUBPIXEL STRIPE MACRO: the photo as a macro lens sees it on a liquid-crystal display: every picture point is a
 *  triple of red, green and blue stripes with black between, the magnification wanders from pixel to a whole
 *  picture and back, and at every step another moiré of the stripes with the photo's own structure appears.
 *
 *  The stripes are slightly tilted, and the tilt turns with the harmony.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance      -> the magnification wanders (integrated)
 *    audioHarmAdvance  -> the tilt of the stripes
 *
 *  Knobs: sizeP (the slowest magnification), hueP.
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
/**  2D rotation matrix.
 *
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The rotation matrix.
 **/
mat2 rot2( float a )
{
    float c = cos( a ), s = sin( a );
    return mat2( c, -s, s, c );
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
    vec2  fc = gl_FragCoord.xy - 0.5 * resolution;
    float lp = mix( 1.9, 2.8, clamp( sizeP, 0.0, 1.0 ) );
    float P = exp( mix( 1.6, lp + 0.8, 0.5 + 0.5 * sin( 0.05 * sceneTime + 0.04 * audioAdvance ) ) );
    P = max( P, 4.0 );
    float pb = P;
    P *= resolution.y / 270.0;
    float ang = 0.12 * sin( 0.2 * audioHarmAdvance ) + 0.03 * sin( 0.07 * sceneTime );
    vec2  r = rot2( ang ) * fc;
    float fx = r.x / P;
    float ix = floor( fx );
    float fr = fract( fx );
    int   ch = int( floor( fr * 3.0 ) );
    float sx = fract( fr * 3.0 );
    float stripe = smoothstep( 0.0, 0.18, sx ) * ( 1.0 - smoothstep( 0.82, 1.0, sx ) );
    float iy = floor( r.y / ( P * 1.0 ) );
    float fy = fract( r.y / P );
    float rowm = smoothstep( 0.0, 0.1, fy ) * ( 1.0 - smoothstep( 0.88, 1.0, fy ) );
    vec2  pc = vec2( ( ix + 0.5 ) * P, ( iy + 0.5 ) * P );
    vec3  c = imgLod( rot2( -ang ) * pc / resolution.y * 0.8 + 0.5, log2( max( pb, 1.0 ) ) - 0.5 );
    vec3  glow = imgLod( fc / resolution.y * 0.8 + 0.5, log2( max( pb, 1.0 ) ) );
    float v = ch == 0 ? c.r : ( ch == 1 ? c.g : c.b );
    vec3  m = ch == 0 ? vec3( 1.0, 0.1, 0.05 ) : ( ch == 1 ? vec3( 0.1, 1.0, 0.15 ) : vec3( 0.1, 0.25, 1.0 ) );
    vec3  col = m * v * stripe * rowm * 1.5 + glow * 0.2;
    finish( col );
}
