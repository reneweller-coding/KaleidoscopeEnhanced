#version 330 core
/*****************************************************************************\
 *                              HoneyCoilRopeCarpet.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  HONEY COIL ROPE CARPET: the honey rope: a thread that falls on a surface coils up into spirals; the picture is a
 *  carpet of spirals whose turns change with the height of fall, and the photo sets colour and gloss.
 *
 *  Every cell holds a coil of thick rope (shaded like a cylinder and glossy), the number of turns and the radius
 *  follow the fall height, and the coils turn slowly.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the height of the fall (more turns, wider coils)
 *    audioAdvance -> the coils turn (integrated)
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
    float S = 0.2 + 0.14 * clamp( sizeP, 0.0, 1.0 );
    vec2  q = p / S;
    vec2  ci = floor( q + 0.5 );
    vec2  gv = q - ci;
    float r = length( gv );
    float th = atan( gv.y, gv.x );
    float hnd = mod( ci.x + ci.y, 2.0 ) < 0.5 ? 1.0 : -1.0;
    float turns = 2.0 + 3.0 * ( 0.4 + 0.6 * clamp( audioSwell, 0.0, 1.0 ) );
    float s = r * turns * 1.2 - hnd * th / 6.2831853 - hnd * ( 0.015 * audioAdvance + 0.03 * sceneTime );
    float v = abs( fract( s ) - 0.5 ) * 2.0;
    float rope = 1.0 - smoothstep( 0.7, 0.92, v );
    float cyl = sqrt( max( 1.0 - v * v / 0.55, 0.0 ) );
    vec3  c = imgLod( ( ci * S + gv * S ) * 0.85 + 0.5, 1.0 );
    c = mix( vec3( luma( c ) ), c, 1.3 );
    vec3  honey = mix( vec3( 0.95, 0.65, 0.15 ), c * 1.3, 0.45 );
    float spec = pow( max( 0.0, 1.0 - abs( v - 0.0 ) * 2.5 ), 3.0 ) * 0.5;
    float inside = smoothstep( 0.58, 0.5, r );
    vec3  col = honey * ( 0.45 + 0.7 * cyl ) * rope + spec * rope * vec3( 1.0, 0.95, 0.8 );
    vec3  bg = imgLod( p * 0.85 + 0.5, 2.0 ) * 0.2;
    finish( mix( bg, col * 1.15, rope * inside ) );
}
