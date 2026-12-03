#version 330 core
/*****************************************************************************\
 *                              ReuleauxRotorRows.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  REULEAUX ROTOR ROWS: Reuleaux triangles (curves of constant width) turning in rows of square chambers as in the
 *  Wankel engine, brushing almost every corner of the chamber as they go; each rotor carries a piece of the photo
 *  that turns with it, its centre wandering a little as it rolls.
 *
 *  The rotors turn with the drive of the music, each row's phase a little behind the one above.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the rotation of the rotors (integrated), each row a little later
 *    audioSwell      -> the light on the rotors
 *
 *  Knobs: sizeP (the size of the chambers), hueP.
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
    float w = 0.42 - 0.16 * clamp( sizeP, 0.0, 1.0 );
    vec2  cell = floor( p / w + 0.5 );
    vec2  d = p - cell * w;
    float th = 0.35 * audioAdvance + 0.12 * sceneTime + 0.8 * cell.y + 0.3 * cell.x;
    vec2  cen = 0.07 * w * vec2( cos( 3.0 * th + 1.0 ), sin( 3.0 * th + 1.0 ) ) * 0.0
                + 0.045 * w * vec2( cos( 3.0 * th ), sin( 3.0 * th ) );
    float R = w / sqrt( 3.0 );
    float ok = 1.0;
    float mind = 0.0;
    for ( int k = 0; k < 3; ++k )
    {
        float a = th + 2.0943951 * float( k );
        vec2  V = cen + R * vec2( cos( a ), sin( a ) );
        float dk = length( d - V ) - w * 0.98;
        mind = max( mind, dk );
    }
    float rotor = smoothstep( 0.012, -0.012, mind );
    float chamber = smoothstep( 0.012, 0.0, max( abs( d.x ), abs( d.y ) ) - 0.5 * w );
    vec2  uv = rot2( -th ) * ( d - cen ) / w * 0.8 + 0.5 + 0.1 * vec2( sin( cell.x ), cos( cell.y ) );
    vec3  c = imgLod( uv, 0.8 );
    vec3  bg = vec3( 0.05 ) + 0.1 * imgLod( p * 0.8 + 0.5, 4.0 );
    vec3  col = mix( bg, c * ( 0.85 + 0.3 * clamp( audioSwell, 0.0, 1.0 ) ), rotor * chamber );
    float frame = smoothstep( 0.012, 0.0, abs( max( abs( d.x ), abs( d.y ) ) - 0.5 * w ) );
    finish( ( col + 0.35 * frame ) * 1.1 );
}
