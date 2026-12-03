#version 330 core
/*****************************************************************************\
 *                              HuygensWavefrontBuild.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  HUYGENS WAVEFRONT BUILD: Huygens' construction: every point of a wave is the source of a spherical wave whose
 *  envelope is the new front; the picture shows rows of elementary waves as rings of the photo and the envelope
 *  that forms and breaks at obstacles.
 *
 *  A row of point sources in the gaps of a screen sends rings; the sum of the waves (the intensity) is shown with
 *  the photo, and the single rings are drawn thin.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSpread  -> the number of sources (the gaps) glides (smoothed)
 *    audioAdvance -> the phase of the waves runs (integrated)
 *
 *  Knobs: sizeP (the wavelength), hueP.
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
    float asp = resolution.x / resolution.y;
    float lam = 0.05 + 0.05 * clamp( sizeP, 0.0, 1.0 );
    float k = 6.2831853 / lam;
    float n = 6.0 + 10.0 * clamp( audioSpread, 0.0, 1.0 );
    float ph = 6.2831853 * ( 0.03 * audioAdvance + 0.05 * sceneTime );
    float re = 0.0;
    float im = 0.0;
    float rings = 0.0;
    for ( int i = 0; i < 16; ++i )
    {
        float fi = float( i );
        float on = clamp( n - fi, 0.0, 1.0 );
        if ( on <= 0.0 )
            continue;
        vec2  src = vec2( -0.5 * asp * 0.7, ( ( fi + 0.5 ) / n - 0.5 ) * 0.8 );
        vec2  d = p - src;
        float r = length( d );
        float w = on / sqrt( r * 6.0 + 0.4 );
        re += w * cos( k * r - ph );
        im += w * sin( k * r - ph );
        float R = fract( ( 0.03 * audioAdvance + 0.05 * sceneTime ) * 0.7 + fi * 0.37 ) * 1.4;
        rings += on * exp( -pow( ( r - R * 0.5 ) / 0.005, 2.0 ) ) * exp( -R * 1.2 );
    }
    float I = ( re * re + im * im ) / ( n * 0.35 + 0.5 );
    vec3  c = imgLod( p * 0.85 + 0.5, 0.8 );
    c = mix( vec3( luma( c ) ), c, 1.3 );
    vec3  col = c * ( 0.12 + 1.2 * clamp( I * 0.6, 0.0, 1.4 ) ) + vec3( 1.0, 0.95, 0.85 ) * rings * 0.6;
    float scr = 1.0 - smoothstep( 0.0, 0.004, abs( p.x + 0.5 * asp * 0.7 ) );
    col = mix( col, vec3( 0.05 ), scr * 0.0 );
    finish( col );
}
