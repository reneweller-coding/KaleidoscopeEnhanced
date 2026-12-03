#version 330 core
/*****************************************************************************\
 *                              SectorTimeShearKaleido.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SECTOR TIME SHEAR KALEIDO: a kaleidoscope in which every sector shows the photo at another time: sector k lags k
 *  steps behind its neighbour (and the lag runs back down again round the other half, so the ring closes), so that
 *  the photo's slow movement travels round the rosette as a wave and the symmetry holds in space and not in time.
 *
 *  The sectors are mirrored as in any kaleidoscope; the photo drifts and turns slowly in each.  The lag follows the
 *  tempo of the music (the bar's phase), the number of sectors the key (crossing over from one count to the next).
 *
 *  Audio Reactivity (structure, not only light):
 *    audioBarPhase   -> the lag between sectors is a fraction of the bar; the movement runs with the bar
 *    audioHarmAdvance -> the number of sectors (crossing over)
 *    audioPhase      -> the photo drifts in the sectors (integrated)
 *
 *  Knobs: lagP (how large the lag is), hueP.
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
uniform float audioBeatPhase;   ///< Position within the current beat, 0..1.
uniform float audioBarPhase;    ///< Position within the current bar, 0..1.
uniform float audioPhrasePos;   ///< Position within the current 8-bar phrase, 0..1.
uniform float audioSectionId; ///< Slot of the current song section in the analyzer's fingerprint store (-1: none yet).
uniform float audioSectionPrev; ///< Slot of the previous song section.
uniform float audioSectionAge;  ///< Seconds since the current song section began.

uniform float lagP; ///< Lag knob: how large the lag is, 0..1.
uniform float hueP; ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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


/**  The position inside the bar (four beats), 0..1, continuous (it stands where the tempo is not known).
 *
 * @return
 *   The phase; it wraps once a bar.
 **/
float rhyBar()
{
    return audioBarPhase;
}
/**  The kaleidoscope with a given number of sectors, each at its own time.
 *
 * @param p    The pixel. (in)
 * @param n    The number of sectors (even). (in)
 * @param lag  The time lag between neighbouring sectors. (in)
 *
 * @return
 *   The colour.
 **/
vec3 timeShearKaleido( vec2 p, float n, float lag )
{
    float r = length( p ), a = atan( p.y, p.x );
    float w = 6.2831853 / n;
    float k = floor( a / w );
    float fa = a - k * w;
    float fold = abs( fa - 0.5 * w );
    float lagk = lag * n * ( 0.5 - 0.5 * cos( 6.2831853 * k / n ) );
    float tt = 0.5 * sceneTime + 0.4 * audioPhase - lagk;
    vec2  q = r * vec2( cos( fold ), sin( fold ) ) * 1.4;
    vec2  pan = 0.18 * vec2( sin( 0.31 * tt ), cos( 0.23 * tt ) );
    return imgLod( rot2( 0.12 * tt ) * q * 0.8 + 0.5 + pan, 0.7 );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float n = 2.0 * ( 3.0 + 4.0 * ( 0.5 + 0.5 * sin( 0.45 * audioHarmAdvance ) ) );
    float n0 = 2.0 * floor( 0.5 * n );
    float lag = ( 0.02 + 0.06 * clamp( lagP, 0.0, 1.0 ) ) * ( 1.0 + 0.4 * sin( 6.2831853 * rhyBar() ) );
    vec3  col = mix( timeShearKaleido( p, n0, lag ), timeShearKaleido( p, n0 + 2.0, lag ),
                     smoothstep( 0.0, 1.0, fract( 0.5 * n ) ) );
    finish( col * 1.05 );
}
