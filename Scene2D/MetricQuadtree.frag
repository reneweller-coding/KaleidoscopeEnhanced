#version 330 core
/*****************************************************************************\
 *                              MetricQuadtree.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  METRIC QUADTREE: a division by the metre: the whole bar is cut into halves, the halves into beats, the beats
 *  into eighths and sixteenths, as a tree of rectangles, and the depth to which the picture is cut follows the
 *  density of the onsets (smoothed in a small field of the scene's own): sparse music gives a few large cells,
 *  dense music a fine mosaic.
 *
 *  Every cell shows the photo a little displaced, so the cuts are visible, and the cells pulse in the rhythm of
 *  their depth (once a bar for the biggest, up to eight times for the smaller); new cuts fade in, they never pop.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioOnset      -> the density of the onsets, smoothed (the depth of the division)
 *    audioBarPhase   -> the pulse of the cells by their depth
 *
 *  Knobs: shiftP (how far the cells are displaced), hueP.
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
uniform float audioOnset;       ///< Onset envelope (any instrument), 0..1.
uniform float audioBeatPhase;   ///< Position within the current beat, 0..1.
uniform float audioBarPhase;    ///< Position within the current bar, 0..1.
uniform float audioPhrasePos;   ///< Position within the current 8-bar phrase, 0..1.
uniform float audioSectionId; ///< Slot of the current song section in the analyzer's fingerprint store (-1: none yet).
uniform float audioSectionPrev; ///< Slot of the previous song section.
uniform float audioSectionAge;  ///< Seconds since the current song section began.

uniform float shiftP; ///< Shift knob: how far the cells are displaced, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 1 1 30 32
uniform sampler2D texState;     ///< The scene's own field from the last step (EffectShader::stepState).
uniform int       statePass;    ///< 1 while the scene computes its next state, 0 while it draws the frame.
uniform float     stateFrame;   ///< Steps of the scene's own field since the activation (0: seed it).
uniform vec2      stateRes;     ///< Size of the scene's own field in texels.
uniform float     stateFrac; ///< Share of the next step of the scene's own field already due, 0..1 (motion between two
                             ///< steps).
uniform sampler2D texStatePrev; ///< The field one step before texState: mix( prev, newest, stateFrac ) shows it without
                                ///< steps.

/**  Pseudo-random number 0..1 from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash21( vec2 p )
{
    vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.x + p3.y ) * p3.z );
}
/**  Pseudo-random 2D vector (each 0..1) from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   Two pseudo-random numbers 0..1.
 **/
vec2 hash22( vec2 p )
{
    vec3 p3 = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.xx + p3.yz ) * p3.zy );
}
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

/**  The state pass: the onset density, smoothed over a couple of seconds.
 *
 * @return
 *   x the smoothed onset energy, 0, 0, 1.
 **/
vec4 stateStep()
{
    float old = stateFrame < 0.5 ? 0.0 : texelFetch( texState, ivec2( 0, 0 ), 0 ).x;
    return vec4( old + ( clamp( audioOnset, 0.0, 1.0 ) - old ) * 0.02, 0.0, 0.0, 1.0 );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    if ( statePass == 1 )
    {
        fragColor = stateStep();
        return;
    }
    vec2  p = screenP();
    float asp = resolution.x / resolution.y;
    float dens = clamp( texelFetch( texState, ivec2( 0, 0 ), 0 ).x * 4.0, 0.0, 1.0 );
    float n = 0.3 + 0.7 * dens + 0.15 * sin( 0.05 * sceneTime );
    vec2  c01 = vec2( p.x / asp + 0.5, 0.5 - p.y );
    vec2  lo = vec2( 0.0 ), hi = vec2( 1.0 );
    vec2  off = vec2( 0.0 );
    float line = 0.0, pulse = 1.0;
    float sh = 0.03 + 0.09 * clamp( shiftP, 0.0, 1.0 );
    float bar = rhyBar();
    for ( int d = 0; d < 5; ++d )
    {
        float fd = float( d );
        vec2  mid = 0.5 * ( lo + hi );
        float h = hash21( lo * 7.0 + hi * 3.0 + fd );
        float a = smoothstep( 0.0, 0.25, n * 1.2 + 0.3 - 0.18 * fd - 0.7 * h );
        bool  ax = mod( fd, 2.0 ) < 0.5;
        float cc = ax ? c01.x : c01.y;
        float mm = ax ? mid.x : mid.y;
        float dm = abs( cc - mm ) * ( ax ? asp : 1.0 );
        line = max( line, a * smoothstep( 0.004, 0.0, dm ) );
        bool up = cc >= mm;
        if ( ax )
        {
            if ( up )
                lo.x = mm;
            else
                hi.x = mm;
        }
        else
        {
            if ( up )
                lo.y = mm;
            else
                hi.y = mm;
        }
        vec2 hh = hash22( lo * 11.0 + hi * 5.0 + fd ) - 0.5;
        off += a * hh * sh / ( 1.0 + 0.5 * fd );
        if ( d < 4 )
            pulse *= 1.0 + 0.1 * a * cos( 6.2831853 * exp2( fd ) * bar + 6.0 * h );
    }
    vec3 c = imgLod( p * 0.8 + 0.5 + off, 0.6 );
    finish( c * pulse * ( 1.0 - 0.75 * line ) * 1.1 );
}
