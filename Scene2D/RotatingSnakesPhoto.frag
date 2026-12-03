#version 330 core
/*****************************************************************************\
 *                              RotatingSnakesPhoto.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ROTATING SNAKES PHOTO: Kitaoka's rotating snakes: rings of four tone steps -- dark, a dark middle tone, light, a
 *  light middle tone -- repeating round each ring, in a staggered lattice of rings that fills the whole picture;
 *  out of the corner of the eye every ring seems to turn, though it is still.
 *
 *  The four tones are taken from the photo at each place (its own colour, darkened, lightened).  The order of the
 *  steps creeps round the rings with the phase of the music, the contrast of the steps grows and fades with the
 *  swell.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase      -> the steps creep round the rings (integrated, continuous)
 *    audioSwell      -> the contrast between the tone steps
 *
 *  Knobs: sizeP (the size of the ring groups), hueP.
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
    float s = 0.4 - 0.16 * clamp( sizeP, 0.0, 1.0 );
    vec2  g = p / s;
    float row = floor( g.y + 0.5 );
    float xo = mod( row, 2.0 ) * 0.5;
    vec2  cell = vec2( floor( g.x + xo + 0.5 ) - xo, row );
    vec2  d = p - cell * s;
    float r = length( d ), a = atan( d.y, d.x );
    float rw = s * 0.085;
    float j = floor( r / rw );
    float u = ( a / 6.2831853 + 0.5 ) * 32.0 + 0.6 * audioPhase + 0.4 * j;
    float k = mod( floor( u ), 4.0 );
    vec3  c = imgLod( p * 0.8 + 0.5, 1.2 );
    float sw = clamp( audioSwell, 0.0, 1.0 );
    vec3  tone = k < 0.5 ? c * ( 0.22 - 0.1 * sw )
                         : ( k < 1.5 ? c * 0.62 : ( k < 2.5 ? mix( c, vec3( 1.0 ), 0.5 + 0.2 * sw ) : c * 1.05 ) );
    float inside = smoothstep( 0.5 * s * 0.96, 0.5 * s * 0.96 - 0.012, r );
    vec3  bg = imgLod( p * 0.8 + 0.5, 4.0 ) * 0.8;
    finish( mix( bg, tone, inside ) );
}
