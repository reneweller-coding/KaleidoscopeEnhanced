#version 330 core
/*****************************************************************************\
 *                              SmockingDiamonds.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SMOCKING DIAMONDS: gathered smocking: a diamond lattice of stitch points draws the photo together, and between
 *  the points tubes of cloth fold; the gathering tightens and loosens, and the bar of the music runs through the
 *  points as a wave.
 *
 *  The photo is the cloth, the folds only shade it softly, with a dark pinch at every stitch.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the gathering's strength
 *    audioBarPhase   -> a wave of tightening runs along the rows of stitches with the bar (continuous)
 *
 *  Knobs: cellsP (the lattice's size), tubeP (how deep the tubes' shading is), hueP.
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
uniform float audioBarPhase;  ///< Position within the current bar, 0..1.

uniform float cellsP; ///< Cells knob: the lattice's size, 0..1.
uniform float tubeP;  ///< Tube knob: how deep the tubes' shading is, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    float N = 5.0 + 7.0 * clamp( cellsP, 0.0, 1.0 );
    vec2  u = rot2( 0.7853982 ) * p * N;
    vec2  f = fract( u ) - 0.5;
    float row = floor( u.y );
    float wave = 0.55 + 0.45 * sin( 6.2831853 * ( audioBarPhase - 0.11 * row ) );
    float A = ( 0.4 + 0.9 * clamp( audioSwell, 0.0, 1.0 ) ) * wave;
    float cx = cos( 6.2831853 * u.x ), cy = cos( 6.2831853 * u.y );
    vec2  g = vec2( -sin( 6.2831853 * u.x ) * cy, -cx * sin( 6.2831853 * u.y ) );
    vec2  d = rot2( -0.7853982 ) * g * ( 0.012 * A );
    vec3  c = imgLod( uv + d, 0.5 );
    float tube = 0.55 + 0.45 * cos( 3.14159265 * f.x * 2.0 ) * ( 0.6 + 0.4 * cos( 3.14159265 * f.y ) );
    float pinch = exp( -dot( f, f ) * 70.0 );
    vec3  col = c * mix( 1.0, tube, 0.35 + 0.5 * clamp( tubeP, 0.0, 1.0 ) ) * ( 1.0 - 0.45 * pinch * A );
    finish( col * 1.12 );
}
