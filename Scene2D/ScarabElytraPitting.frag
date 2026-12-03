#version 330 core
/*****************************************************************************\
 *                              ScarabElytraPitting.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SCARAB ELYTRA PITTING: beetle wing covers: rows of pits and ribs with a sheen; the photo colours pits and ribs,
 *  and the light glides over the rows.
 *
 *  The rows run diagonally; in every row there are pits (small domes dented inwards) between thin ribs, each lit by
 *  a light that wanders, with a metallic colour shift from the photo.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the light glides over the rows (integrated)
 *    audioSpread  -> the number of rows (smoothed)
 *
 *  Knobs: sizeP (the size of the pits), hueP.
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
uniform float audioSpread;    ///< Spectral spread, 0..1.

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
    float S = ( 0.05 + 0.04 * clamp( sizeP, 0.0, 1.0 ) ) * ( 1.0 + 0.2 * clamp( audioSpread, 0.0, 1.0 ) );
    vec2  q = rot2( 0.5 ) * p / S;
    float row = floor( q.y );
    float fy = fract( q.y ) - 0.5;
    float fx = fract( q.x + 0.5 * mod( row, 2.0 ) ) - 0.5;
    vec2  cell = vec2( floor( q.x + 0.5 * mod( row, 2.0 ) ), row );
    vec2  gv = vec2( fx, fy );
    float d = length( gv );
    float la = 0.03 * audioAdvance + 0.05 * sceneTime;
    vec3  L = normalize( vec3( 0.6 * cos( la ), 0.6 * sin( la ), 0.6 ) );
    float z = sqrt( max( 0.2 - d * d, 0.0 ) ) * -2.0;
    vec3  n = normalize( vec3( -gv * 2.0 * -1.0, 0.7 ) );
    float dif = 0.5 + 0.7 * max( dot( n * vec3( -1.0, -1.0, 1.0 ), L ), 0.0 );
    float pit = 1.0 - smoothstep( 0.32, 0.42, d );
    vec3  c = imgLod( ( rot2( -0.5 ) * ( cell + 0.5 ) * S ) * 0.85 + 0.5, 1.2 );
    c = mix( vec3( luma( c ) ), c, 1.4 );
    vec3  metal = 0.5 + 0.5 * cos( 6.2831853 * ( vec3( 0.0, 0.33, 0.67 ) + luma( c ) * 0.8 + 0.2 * dif ) );
    float rib = 1.0 - smoothstep( 0.0, 0.1, abs( abs( fy ) - 0.5 ) );
    vec3  col = mix( c * 0.85, c * dif * 1.25, pit ) * mix( vec3( 1.0 ), metal * 1.2, 0.35 );
    col = mix( col, c * 1.4 + 0.1, rib * 0.5 );
    finish( col * 1.1 );
}
