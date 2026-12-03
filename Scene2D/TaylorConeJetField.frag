#version 330 core
/*****************************************************************************\
 *                              TaylorConeJetField.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TAYLOR CONE JET FIELD: Taylor cones: an electric field pulls liquid into cones with jets at the tip; the photo
 *  colours the cones, and the jets sway in a field of points.
 *
 *  Every cell holds a cone from a broad base to a tip, a thin jet leaves the tip and sways in a wave, and the jets'
 *  length grows with the field.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the field strength: the cones grow taller and the jets longer
 *    audioAdvance -> the jets sway (integrated)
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
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float sizeP; ///< Size knob, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

/**  Pseudo-random number 0..1 from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash21( vec2 p )
{
    vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.x + p3.y ) * p3.z );
}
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
    float S = 0.18 + 0.12 * clamp( sizeP, 0.0, 1.0 );
    vec2  g = vec2( p.x, p.y + 0.5 ) / S;
    vec2  gi = floor( g );
    vec2  f = fract( g );
    float h = hash21( gi );
    float fld = 0.45 + 0.5 * clamp( audioSwell, 0.0, 1.0 );
    float H = ( 0.45 + 0.2 * h ) * fld;
    float x = f.x - 0.5;
    float y = f.y;
    float cone = ( 1.0 - smoothstep( 0.0, 0.03, abs( x ) - 0.38 * pow( clamp( 1.0 - y / H, 0.0, 1.0 ), 1.4 ) ) )
                 * step( 0.0, y ) * step( y, H );
    float tip = H;
    float jlen = 0.45 * fld;
    float sway = 0.07 * sin( 9.0 * ( y - tip ) - 0.1 * audioAdvance * 3.0 - 2.0 * sceneTime + 6.28 * h ) * ( y - tip )
                 * 3.0;
    float jet = ( 1.0 - smoothstep( 0.0, 0.012, abs( x - sway ) - 0.01 ) ) * step( tip, y ) * step( y, tip + jlen )
                * ( 1.0 - smoothstep( tip + jlen * 0.8, tip + jlen, y ) );
    vec3  c = imgLod( ( vec2( gi.x + 0.5, gi.y + 0.5 ) * S - vec2( 0.0, 0.5 ) ) * 0.85 + 0.5, 1.3 );
    c = mix( vec3( luma( c ) ), c, 1.4 );
    vec3  pc = imgLod( p * 0.85 + 0.5, 0.8 );
    float shade = 0.6 + 0.6 * sqrt( max( 1.0 - pow( x / max( 0.38 * ( 1.0 - y / H ), 0.04 ), 2.0 ), 0.0 ) );
    vec3  col = pc * 0.3;
    col = mix( col, c * shade * 1.3, cone );
    col = mix( col, vec3( 1.0, 0.95, 0.85 ) * ( 0.6 + 0.6 * luma( c ) ), jet );
    finish( col );
}
