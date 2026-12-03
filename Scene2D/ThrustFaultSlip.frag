#version 330 core
/*****************************************************************************\
 *                              ThrustFaultSlip.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  THRUST FAULT SLIP: layers of the photo that slide along thrust faults against each other without a jump, with
 *  drag folds on the margins where the layers bend into the fault; the sliding runs in time with the bar: every
 *  fault slips and returns once a bar, one after the other, so the picture is a blocks-and-layers puzzle that keeps
 *  shifting.
 *
 *  The slip follows the swell, the drag the phase.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioBarPhase   -> the slip runs once a bar (continuous), each fault a little later than the last
 *    audioSwell      -> the amount of the slip
 *
 *  Knobs: faultP (the number of faults), hueP.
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
uniform float audioBeatPhase;   ///< Position within the current beat, 0..1.
uniform float audioBarPhase;    ///< Position within the current bar, 0..1.
uniform float audioPhrasePos;   ///< Position within the current 8-bar phrase, 0..1.
uniform float audioSectionId; ///< Slot of the current song section in the analyzer's fingerprint store (-1: none yet).
uniform float audioSectionPrev; ///< Slot of the previous song section.
uniform float audioSectionAge;  ///< Seconds since the current song section began.

uniform float faultP; ///< Fault knob: the number of faults, 0..1.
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
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float bar = rhyBar();
    float amp = 0.05 + 0.1 * clamp( audioSwell, 0.0, 1.0 );
    vec2  uv = p;
    int   nf = 3 + int( 2.0 * clamp( faultP, 0.0, 1.0 ) + 0.5 );
    for ( int i = 0; i < 5; ++i )
    {
        if ( i >= nf )
            break;
        float fi = float( i );
        float ang = 0.5 + 0.3 * sin( 1.7 * fi + 0.3 );
        vec2  n = vec2( -sin( ang ), cos( ang ) );
        vec2  dir = vec2( cos( ang ), sin( ang ) );
        float dd = dot( p, n ) - ( fi - 2.0 ) * 0.3 - 0.05 * sin( 0.03 * sceneTime + fi );
        float slip = amp * ( 0.5 + 0.5 * sin( 6.2831853 * ( bar - 0.18 * fi ) ) );
        float step0 = smoothstep( -0.05, 0.05, dd );
        float drag = 0.04 * exp( -dd * dd / 0.012 ) * sign( dd + 1e-4 )
                     * ( 0.5 + 0.5 * sin( 6.2831853 * ( bar - 0.18 * fi ) + 1.0 ) );
        uv += dir * ( slip * step0 + drag * 0.5 );
    }
    vec2  tuv = vec2( 0.5 + 0.25 * sin( floor( ( 0.5 - uv.y ) * 24.0 ) * 1.3 ), uv.y * 0.8 + 0.5 );
    vec3  c = mix( imgLod( uv * 0.8 + 0.5, 1.0 ), imgLod( tuv, 4.0 ), 0.3 );
    float lay = fract( ( 0.5 - uv.y ) * 24.0 );
    finish( c * ( 0.7 + 0.3 * smoothstep( 0.0, 0.1, lay ) * smoothstep( 1.0, 0.9, lay ) ) * 1.15 );
}
