#version 330 core
/*****************************************************************************\
 *                              KagomeFlatBandLoopStates.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  KAGOME FLAT BAND LOOP STATES: flat bands in the kagome lattice: electrons sit in compact loops round the
 *  hexagons and cannot move; the picture shows a lattice of glowing hexagon loops whose phases alternate, with the
 *  photo as the lattice background.
 *
 *  Every hexagon carries a ring of light whose phase runs through three classes, and the triangles between the
 *  hexagons stay dark.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the phases drift (integrated)
 *    audioSpread  -> the size of the lattice (smoothed)
 *
 *  Knobs: sizeP (the size of the hexagons), hueP.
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
    float S = ( 0.09 + 0.07 * clamp( sizeP, 0.0, 1.0 ) ) * ( 1.0 + 0.2 * clamp( audioSpread, 0.0, 1.0 ) );
    vec2  q = p / S;
    vec2  r2 = vec2( 1.0, 1.7320508 );
    vec2  h = r2 * 0.5;
    vec2  a = mod( q, r2 ) - h;
    vec2  b = mod( q - h, r2 ) - h;
    vec2  gv = dot( a, a ) < dot( b, b ) ? a : b;
    vec2  id = q - gv;
    float hd = max( abs( gv.x ) * 0.8660254 + abs( gv.y ) * 0.5, abs( gv.y ) ) * 2.0;
    float cls = mod( floor( id.x * 1.0 + 0.5 ) + 2.0 * floor( id.y / 1.7320508 + 0.5 ), 3.0 );
    float ph = 6.2831853 * ( 0.06 * audioAdvance + 0.05 * sceneTime ) + 2.0943951 * cls;
    float ring = exp( -pow( ( hd - 0.8 ) / 0.07, 2.0 ) );
    float around = atan( gv.y, gv.x );
    float loop = 0.55 + 0.45 * cos( 3.0 * around - ph );
    vec3  c = imgLod( id * S * 0.85 + 0.5, 1.5 );
    c = mix( vec3( luma( c ) ), c, 1.4 );
    vec3  bg = imgLod( p * 0.85 + 0.5, 1.2 ) * 0.35;
    vec3  col = bg + c * 1.6 * ring * loop + c * exp( -pow( ( hd - 0.8 ) / 0.22, 2.0 ) ) * 0.15;
    float tri = smoothstep( 0.82, 1.0, hd );
    col *= 1.0 - 0.45 * tri;
    finish( col * 1.1 );
}
