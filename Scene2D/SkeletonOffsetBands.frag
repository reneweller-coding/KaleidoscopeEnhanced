#version 330 core
/*****************************************************************************\
 *                              SkeletonOffsetBands.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SKELETON OFFSET BANDS: the photo's shapes (segments cut by its brightness) offset inward again and again: bands
 *  that repeat like waves from every shape, the way a skeleton of the picture grows rings; the photo in each band,
 *  its brightness stepped across the band like the shade of a terrace.
 *
 *  The rings migrate outward and the band spacing follows the spectrum.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSpread     -> the spacing of the bands
 *    audioAdvance    -> the bands migrate (integrated)
 *    audioSwell      -> how much the bands shade the photo
 *
 *  Knobs: bandsP (the base number of bands), reachP (the scale of the shapes), hueP.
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
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float bandsP; ///< Bands knob: the base number of bands, 0..1.
uniform float reachP; ///< Reach knob: the scale of the shapes, 0..1.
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
    vec2  uv = p * 0.8 + 0.5;
    float t = sceneTime * 0.15 + 1.0 * audioAdvance;
    float lod = 3.0 + 2.5 * clamp( reachP, 0.0, 1.0 );
    float L = luma( imgLod( uv, lod ) );
    float lg = luma( imgLod( uv, lod + 1.5 ) );
    float field = L * 0.6 + 0.4 * ( L - lg ) * 3.0 + 0.5;
    float K = ( 6.0 + 8.0 * clamp( bandsP, 0.0, 1.0 ) ) * ( 0.8 + 0.4 * clamp( audioSpread, 0.0, 1.0 ) );
    float s = field * K - 0.3 * t;
    float fr = fract( s );
    float shade = 0.65 + 0.5 * smoothstep( 0.0, 0.9, fr ) * ( 0.6 + 0.8 * clamp( audioSwell, 0.0, 1.0 ) );
    vec3  col = imgLod( uv + vec2( 0.02 * sin( 6.2831853 * s * 0.2 ), 0.0 ), 0.5 ) * shade;
    finish( col * 1.05 );
}
