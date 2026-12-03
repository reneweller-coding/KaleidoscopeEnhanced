#version 330 core
/*****************************************************************************\
 *                              SurfaceAcousticWaveIdtFans.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SURFACE ACOUSTIC WAVE IDT FANS: surface waves: interdigital transducers send waves that run as narrow beams with
 *  diffraction side lobes over a crystal and are broken at reflector gratings; the picture shows fans of beams in
 *  which the photo vibrates as the substrate.
 *
 *  Three transducers at the left edge send beams (a main lobe and side lobes), the photo is displaced by the wave,
 *  and reflector stripes stand on the right.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the wavelength glides with the key (integrated)
 *    audioSpread      -> the number of fingers: the beams' narrowness (smoothed)
 *
 *  Knobs: sizeP (the amplitude of the vibration), hueP.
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float asp = resolution.x / resolution.y;
    float lam = 0.05 + 0.02 * sin( 0.04 * audioHarmAdvance + 0.02 * sceneTime );
    float k = 6.2831853 / lam;
    float fing = 6.0 + 10.0 * clamp( audioSpread, 0.0, 1.0 );
    float amp = 0.004 + 0.012 * clamp( sizeP, 0.0, 1.0 );
    vec2  disp = vec2( 0.0 );
    float inten = 0.0;
    for ( int j = 0; j < 3; ++j )
    {
        float fj = float( j );
        vec2  src = vec2( -0.5 * asp * 0.98, ( fj - 1.0 ) * 0.28 );
        float ang = 0.18 * ( fj - 1.0 ) + 0.1 * sin( 0.03 * sceneTime + fj );
        vec2  ax = vec2( cos( ang ), sin( ang ) );
        vec2  d = p - src;
        float along = dot( d, ax );
        float across = dot( d, vec2( -ax.y, ax.x ) );
        if ( along < 0.0 )
            continue;
        float th = across / ( along + 0.05 );
        float u = th * fing * 0.9;
        float sinc = abs( u ) < 1e-3 ? 1.0 : sin( u ) / u;
        float beam = sinc * sinc;
        float w = beam * exp( -along * 0.5 );
        float phs = k * along - 3.0 * sceneTime;
        disp += w * cos( phs ) * vec2( -ax.y, ax.x ) * amp * 8.0 + w * sin( phs ) * ax * amp * 3.0;
        inten += w * ( 0.5 + 0.5 * cos( phs ) );
    }
    vec2  uv = ( p + disp ) * 0.85 + 0.5;
    vec3  c = imgLod( uv, 0.6 );
    float refl = step( 0.88 * 0.5 * asp, p.x ) * ( 0.5 + 0.5 * sin( p.x * 120.0 ) );
    vec3  col = c * ( 0.7 + 0.5 * inten ) + vec3( 0.9, 0.8, 0.5 ) * refl * 0.2;
    float idt = step( p.x, -0.5 * asp * 0.95 ) * ( 0.5 + 0.5 * sin( p.y * 90.0 ) );
    col = mix( col, vec3( 0.9, 0.8, 0.5 ), idt * 0.3 * step( abs( fract( p.y * 3.4 ) - 0.5 ), 0.3 ) );
    finish( col * 1.1 );
}
