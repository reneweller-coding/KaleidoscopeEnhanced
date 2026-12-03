#version 330 core
/*****************************************************************************\
 *                              IkedaSpiralCarpet.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  IKEDA SPIRAL CARPET: the Ikeda map: a laser beam in a ring resonator with spiral arms; the photo lies as a
 *  carpet that runs through the map, and the spirals form whirls of photo colours.
 *
 *  The map z -> 1 + u z exp(i(0.4 - 6/(1+|z|^2))) is applied a gliding number of times to the point under every
 *  pixel, and the photo is read where it lands; neighbouring numbers of steps are cross-faded.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSpread      -> the parameter u (how strongly the arms wind) (smoothed)
 *    audioHarmAdvance -> the number of steps glides (integrated)
 *    audioAdvance     -> the phase turns
 *
 *  Knobs: sizeP (the zoom), hueP.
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
uniform float audioSpread;      ///< Spectral spread, 0..1.
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).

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

/**  One step of the Ikeda map.
 *
 * @param z   The complex number. (in)
 * @param u   The parameter u. (in)
 * @param ph  The phase. (in)
 *
 * @return
 *   The next point.
 **/
vec2 ikeda( vec2 z, float u, float ph )
{
    float t = 0.4 + ph - 6.0 / ( 1.0 + dot( z, z ) );
    float c = cos( t );
    float s = sin( t );
    return vec2( 1.0, 0.0 ) + u * vec2( z.x * c - z.y * s, z.x * s + z.y * c );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float zoom = 1.6 + 1.6 * ( 1.0 - clamp( sizeP, 0.0, 1.0 ) );
    vec2  z = p * zoom + vec2( 0.3, 0.0 );
    float u = 0.78 + 0.14 * clamp( audioSpread, 0.0, 1.0 ) + 0.02 * sin( 0.03 * sceneTime );
    float ph = 0.05 * sin( 0.02 * audioAdvance + 0.03 * sceneTime );
    float nf = 2.0 + 5.0 * ( 0.5 + 0.5 * sin( 0.04 * audioHarmAdvance + 0.02 * sceneTime ) );
    vec3  sum = vec3( 0.0 );
    float ws = 0.0;
    for ( int n = 0; n < 8; ++n )
    {
        float w = clamp( 1.0 - abs( nf - float( n ) ), 0.0, 1.0 );
        if ( w > 0.0 )
        {
            vec3 c = imgLod( z * 0.25 + 0.5, 0.6 );
            sum += c * w;
            ws += w;
        }
        z = ikeda( z, u, ph );
        z = clamp( z, vec2( -8.0 ), vec2( 8.0 ) );
    }
    finish( sum / max( ws, 1e-3 ) * 1.15 );
}
