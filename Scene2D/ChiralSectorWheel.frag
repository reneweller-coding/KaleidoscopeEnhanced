#version 330 core
/*****************************************************************************\
 *                              ChiralSectorWheel.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CHIRAL SECTOR WHEEL: a wheel of sectors that turn alternately clockwise and against the clock; the photo in each
 *  sector turns with it, so at the seams the photo runs together and slides past itself in opposite directions,
 *  like the teeth of gears that do not mesh.
 *
 *  The speed of the turning follows the drive of the music and the number of sectors the key (crossing over from
 *  one count to the next).
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the speed of the turning (integrated)
 *    audioHarmAdvance -> the number of sectors (crossing over)
 *
 *  Knobs: zoomP (the zoom into the photo), hueP.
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

uniform float zoomP; ///< Zoom knob, 0..1.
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

/**  The wheel with a given number of sectors.
 *
 * @param p  The pixel. (in)
 * @param n  The number of sectors (even). (in)
 *
 * @return
 *   The colour.
 **/
vec3 chiralWheel( vec2 p, float n )
{
    float a = atan( p.y, p.x );
    float k = floor( a / ( 6.2831853 / n ) );
    float dirr = mod( k, 2.0 ) < 0.5 ? 1.0 : -1.0;
    float ang = dirr * ( 0.02 * audioAdvance + 0.01 * sceneTime );
    float z = 0.7 + 0.9 * clamp( zoomP, 0.0, 1.0 );
    vec3  c = imgLod( rot2( ang ) * p * z * 0.8 + 0.5, 0.7 );
    float seam = exp( -pow( abs( fract( a / ( 6.2831853 / n ) ) - 0.0 ) * length( p ) * n / 0.15 * 0.2, 2.0 ) );
    return c * ( 1.0 - 0.3 * seam );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float n = 2.0 * ( 3.0 + 4.0 * ( 0.5 + 0.5 * sin( 0.45 * audioHarmAdvance ) ) );
    float n0 = 2.0 * floor( 0.5 * n );
    finish( mix( chiralWheel( p, n0 ), chiralWheel( p, n0 + 2.0 ), smoothstep( 0.0, 1.0, fract( 0.5 * n ) ) ) * 1.05 );
}
