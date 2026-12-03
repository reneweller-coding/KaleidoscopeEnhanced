#version 330 core
/*****************************************************************************\
 *                              ScreenDoorMoire.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SCREEN DOOR MOIRE: two fly screens in front of the photo, turned against each other and shifted a little: the
 *  moire rosettes wander across the picture, their meshes drawn as fine dark threads over the photo's own colours,
 *  the picture itself a little pushed aside by the rosettes' lattice.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase      -> the turn of the second screen (integrated)
 *    audioSpread     -> the mesh width
 *
 *  Knobs: meshP (the base mesh), turnP (the base angle between the screens), hueP.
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

uniform float meshP; ///< Mesh knob: the base mesh, 0..1.
uniform float turnP; ///< Turn knob: the base angle between the screens, 0..1.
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
    vec2  uv = p * 0.8 + 0.5;
    float t = sceneTime * 0.2 + 1.5 * audioPhase;
    float N = ( 30.0 + 40.0 * clamp( meshP, 0.0, 1.0 ) ) * ( 0.9 + 0.2 * clamp( audioSpread, 0.0, 1.0 ) );
    float a2 = 0.04 + 0.12 * clamp( turnP, 0.0, 1.0 ) + 0.02 * sin( 0.3 * t );
    vec2  q1 = p * N;
    vec2  q2 = rot2( a2 ) * p * N + 0.3 * t;
    vec2  f1 = abs( fract( q1 ) - 0.5 ), f2 = abs( fract( q2 ) - 0.5 );
    float m1 = smoothstep( 0.32, 0.46, max( f1.x, f1.y ) );
    float m2 = smoothstep( 0.32, 0.46, max( f2.x, f2.y ) );
    float mesh = 1.0 - 0.65 * max( m1, m2 ) * ( 0.5 + 0.5 * max( m1, m2 ) );
    vec2  sh = 0.004
               * ( vec2( sin( 6.2831853 * q1.x ), sin( 6.2831853 * q1.y ) )
                   + vec2( sin( 6.2831853 * q2.x ), sin( 6.2831853 * q2.y ) ) );
    vec3  col = imgLod( uv + sh, 0.5 ) * mesh * 1.1;
    finish( col );
}
