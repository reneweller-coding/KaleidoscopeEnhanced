#version 330 core
/*****************************************************************************\
 *                              FraserSpiralPhoto.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  FRASER SPIRAL PHOTO: Fraser's spiral: concentric circles made of short slanting cord pieces, each ring of pieces
 *  slanting one way and the next the other, on a chequered ground: the eye sees one spiral, though the rings are
 *  all circles.
 *
 *  The pieces and the ground are the photo's own tones, light and dark.  The slant of the pieces grows with the
 *  swell of the music and the number of rings follows the key (crossing over from one count to the next).
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the slant of the pieces
 *    audioHarmAdvance -> the number of rings, with the chords (crossing over)
 *
 *  Knobs: ringP (how many rings), hueP.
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
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).

uniform float ringP; ///< Ring knob, 0..1.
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

/**  The picture with a given number of rings.
 *
 * @param p  The pixel. (in)
 * @param N  The number of rings to the radius 0.5. (in)
 *
 * @return
 *   The colour.
 **/
vec3 fraserRings( vec2 p, float N )
{
    float r = length( p ) + 0.001, a = atan( p.y, p.x );
    float rr = r * N * 2.0;
    float j = floor( rr );
    float fr = fract( rr );
    float nb = 30.0;
    float u = ( a / 6.2831853 + 0.5 ) * nb;
    float fa = fract( u );
    float par = mod( floor( u ) + j, 2.0 );
    float asp = clamp( 6.2831853 * r * 2.0 * N / nb, 0.4, 3.5 );
    vec2  lc = vec2( ( fa - 0.5 ) * asp, fr - 0.5 );
    float al = ( 0.45 + 0.5 * clamp( audioSwell, 0.0, 1.0 ) ) * ( mod( j, 2.0 ) < 0.5 ? 1.0 : -1.0 );
    vec2  q = rot2( al ) * lc;
    float el = smoothstep( 0.06, 0.0, abs( q.x ) - 0.6 * asp * 0.5 ) * smoothstep( 0.06, 0.0, abs( q.y ) - 0.17 );
    vec3  c = imgLod( p * 0.8 + 0.5, 1.2 );
    vec3  light = c * 1.2, dark = c * 0.14;
    float bg_t = mod( floor( a / 6.2831853 * 10.0 + 5.0 ) + j, 2.0 );
    vec3  bg = mix( c * 0.5, c * 0.8, bg_t );
    return mix( bg, par < 0.5 ? dark : light, el );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float N = 5.0 + 5.0 * clamp( ringP, 0.0, 1.0 ) + 3.0 * ( 0.5 + 0.5 * sin( 0.45 * audioHarmAdvance ) );
    float n0 = floor( N );
    vec3  col = mix( fraserRings( p, n0 ), fraserRings( p, n0 + 1.0 ), smoothstep( 0.0, 1.0, fract( N ) ) );
    finish( col );
}
