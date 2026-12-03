#version 330 core
/*****************************************************************************\
 *                              WaveBlockingOpposingCurrent.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  WAVE BLOCKING OPPOSING CURRENT: waves running against a current: as the current grows toward the right of the
 *  picture the waves grow shorter, steeper and higher, until at one place they stand still (they are blocked, the
 *  current as fast as their group) and break; the photo is piled up there, the waves crowding into the blocking
 *  line.
 *
 *  The wave numbers follow from the dispersion relation with the current (found step by step along the picture),
 *  the current follows the swell of the music, the wavelength the key.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the strength of the current
 *    audioHarmAdvance -> the wavelength at the source follows the key
 *    audioAdvance    -> the waves run (integrated)
 *
 *  Knobs: heightP (the height of the waves), hueP.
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

uniform float heightP; ///< Height knob, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    float asp = resolution.x / resolution.y;
    float tt = 0.5 * sceneTime + 0.4 * audioAdvance;
    float U0 = 0.12 + 0.2 * clamp( audioSwell, 0.0, 1.0 );
    float gg = 1.0;
    vec2  dir0 = normalize( vec2( 1.0, 0.25 * sin( 0.03 * sceneTime ) ) );
    float xs = dot( p, dir0 );
    float D = 0.0, eta = 0.0, G = 0.0;
    for ( int j = 0; j < 3; ++j )
    {
        float     fj = float( j );
        float     w0 = ( 0.55 + 0.35 * fj ) * ( 1.0 + 0.2 * sin( 0.45 * audioHarmAdvance ) );
        float     th = 0.0;
        float     amp = 0.0;
        float     kloc = 0.0;
        float     x0 = -0.5 * asp;
        const int NS = 36;
        float     dx = ( xs - x0 ) / float( NS );
        for ( int s = 0; s < NS; ++s )
        {
            float xx = x0 + ( float( s ) + 0.5 ) * dx;
            float U = U0 * smoothstep( -0.4 * asp, 0.45 * asp, xx ) * 2.4;
            float disc = max( gg - 4.0 * U * w0, 0.0 );
            float sr = U > 1e-4 ? ( sqrt( gg ) - sqrt( disc ) ) / ( 2.0 * U ) : w0 / sqrt( gg );
            kloc = sr * sr;
            th += kloc * dx;
        }
        float cg = 0.5 * sqrt( gg / max( kloc, 1e-3 ) ) - U0 * smoothstep( -0.4 * asp, 0.45 * asp, xs ) * 2.4;
        amp = ( 0.06 + 0.1 * clamp( heightP, 0.0, 1.0 ) ) * inversesqrt( clamp( abs( cg ) + 0.05, 0.05, 2.0 ) ) * 0.6;
        float ph = th - w0 * tt + 2.1 * fj;
        D += amp * cos( ph );
        eta += amp * sin( ph );
        G += amp * kloc * cos( ph );
    }
    vec2  q = p + dir0 * D * 1.3;
    vec3  c = imgLod( q * 0.8 + 0.5 + vec2( 0.0, 0.1 * eta ), 0.7 );
    float lam = clamp( 0.8 + 1.4 * G, 0.2, 1.6 );
    finish( c * lam );
}
