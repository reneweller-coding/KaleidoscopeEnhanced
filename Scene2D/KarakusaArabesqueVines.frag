#version 330 core
/*****************************************************************************\
 *                              KarakusaArabesqueVines.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  KARAKUSA ARABESQUE VINES: karakusa vines: endless spiral tendrils with leaves that fill the picture; the photo
 *  colours the leaves, and the vines grow on with the advance without ending.
 *
 *  Every cell has a spiral vine whose arms are shifted outwards (so it seems to grow), leaves alternate to the two
 *  sides of the vine, and the vine's handedness changes from cell to cell.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance     -> the vines grow on (the spiral phase) (integrated)
 *    audioHarmAdvance -> the winding changes (integrated)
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
    float S = 0.28 + 0.2 * clamp( sizeP, 0.0, 1.0 );
    vec2  q = p / S;
    vec2  ci = floor( q + 0.5 );
    vec2  gv = ( q - ci );
    float hnd = mod( ci.x + ci.y, 2.0 ) < 0.5 ? 1.0 : -1.0;
    float r = length( gv );
    float th = atan( gv.y, gv.x );
    float K = 3.0 + 1.0 * sin( 0.05 * audioHarmAdvance + 0.02 * sceneTime );
    float s = r * K - hnd * th / 6.2831853 - hnd * ( 0.02 * audioAdvance + 0.03 * sceneTime );
    float v = fract( s ) - 0.5;
    float tau = r * K * 4.0;
    float sd = mod( floor( tau ), 2.0 ) < 0.5 ? 1.0 : -1.0;
    float tf = fract( tau ) - 0.5;
    float vine = 1.0 - smoothstep( 0.03, 0.07, abs( v ) );
    vec2  lv = vec2( ( v - sd * 0.28 ) / 0.26, tf / 0.4 );
    float leaf = 1.0 - smoothstep( 0.85, 1.0, dot( lv, lv ) );
    float mid = 1.0 - smoothstep( 0.0, 0.06, abs( lv.x ) );
    float cutr = smoothstep( 0.62, 0.55, r );
    vec3  c = imgLod( ( ci * S + gv * S ) * 0.85 + 0.5, 0.8 );
    vec3  lc = imgLod( ( ci * S + gv * S ) * 0.85 + 0.5, 1.8 );
    lc = mix( vec3( luma( lc ) ), lc, 1.5 );
    vec3 base = c * 0.3;
    vec3 col = base;
    col = mix( col, lc * ( 0.75 + 0.45 * mid ), leaf * cutr * 0.95 );
    col = mix( col, vec3( 0.95, 0.82, 0.45 ), vine * cutr * 0.9 );
    finish( col * 1.15 );
}
