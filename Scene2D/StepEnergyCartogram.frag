#version 330 core
/*****************************************************************************\
 *                              StepEnergyCartogram.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  STEP ENERGY CARTOGRAM: the picture as a map of the groove: four tracks (bass drum, snare, hi-hat, the rest) of
 *  sixteen steps each, and the width of every cell is the energy the music had on that step, averaged over the last
 *  bars (in a small field of the scene's own); loud steps are wide cells showing the photo close, quiet steps
 *  narrow ones showing it from afar, and a light runs through the steps with the bar.
 *
 *  Every cell is a piece of the photo.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioKick/Snare/Hat/Mid -> the energy of the step, averaged over the bars (the width of the cell, its zoom)
 *    audioBarPhase   -> the light that runs through the sixteen steps
 *
 *  Knobs: contrastP (how much wider the loud steps are), hueP.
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
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSnare;       ///< Snare envelope, 0..1.
uniform float audioHat;         ///< Hi-hat / cymbal onset envelope, 0..1.
uniform float audioMid;         ///< Mid band level, 0..1.
uniform float audioBeatPhase;   ///< Position within the current beat, 0..1.
uniform float audioBarPhase;    ///< Position within the current bar, 0..1.
uniform float audioPhrasePos;   ///< Position within the current 8-bar phrase, 0..1.
uniform float audioSectionId; ///< Slot of the current song section in the analyzer's fingerprint store (-1: none yet).
uniform float audioSectionPrev; ///< Slot of the previous song section.
uniform float audioSectionAge;  ///< Seconds since the current song section began.

uniform float contrastP; ///< Contrast knob: how much wider the loud steps are, 0..1.
uniform float hueP;      ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 16 4 30 32
uniform sampler2D texState;     ///< The scene's own field from the last step (EffectShader::stepState).
uniform int       statePass;    ///< 1 while the scene computes its next state, 0 while it draws the frame.
uniform float     stateFrame;   ///< Steps of the scene's own field since the activation (0: seed it).
uniform vec2      stateRes;     ///< Size of the scene's own field in texels.
uniform float     stateFrac; ///< Share of the next step of the scene's own field already due, 0..1 (motion between two
                             ///< steps).
uniform sampler2D texStatePrev; ///< The field one step before texState: mix( prev, newest, stateFrac ) shows it without
                                ///< steps.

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
/**  A smooth bump on a cycle: 1 at a position, 0 farther away than a width, the cycle closing round (no jump at its
 * end).
 *
 * @param x   The position on the cycle. (in)
 * @param at  The bump's centre. (in)
 * @param n   The cycle's length. (in)
 * @param w   The bump's half width. (in)
 *
 * @return
 *   The bump, 0..1.
 **/
float rhyBump( float x, float at, float n, float w )
{
    float d = abs( mod( x - at + 0.5 * n, n ) - 0.5 * n );
    return smoothstep( w, 0.0, d );
}

/**  This texel's cell in the state pass.
 *
 * @return
 *   The cell's integer coordinate.
 **/
ivec2 stCell()
{
    return ivec2( gl_FragCoord.xy );
}
/**  The state pass: the energy of every step on every track, a running average over the bars.
 *
 * @return
 *   x the average energy of this step on this track, 0, 0, 1.
 **/
vec4 stateStep()
{
    ivec2 c = stCell();
    float old = stateFrame < 0.5 ? 0.0 : texelFetch( texState, c, 0 ).x;
    float cur = floor( rhyBar() * 16.0 );
    float e = c.y == 0 ? audioKick : ( c.y == 1 ? audioSnare : ( c.y == 2 ? audioHat : audioMid ) );
    float w = float( c.x ) == cur ? 0.06 : 0.0;
    return vec4( old + ( clamp( e, 0.0, 1.0 ) - old ) * w, 0.0, 0.0, 1.0 );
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
    float row = clamp( floor( ( 0.5 - p.y ) * 4.0 ), 0.0, 3.0 );
    float x01 = p.x / asp + 0.5;
    float mx = 0.05;
    for ( int k = 0; k < 16; ++k )
        mx = max( mx, texelFetch( texState, ivec2( k, int( row ) ), 0 ).x );
    float k2 = 0.6 + 1.6 * clamp( contrastP, 0.0, 1.0 );
    float sum = 0.0;
    for ( int k = 0; k < 16; ++k )
        sum += 0.3 + k2 * texelFetch( texState, ivec2( k, int( row ) ), 0 ).x / mx;
    float acc = 0.0, a0 = 0.0, wk = 1.0, en = 0.0, kk = 0.0;
    float xs = x01 * sum;
    for ( int k = 0; k < 16; ++k )
    {
        float e = texelFetch( texState, ivec2( k, int( row ) ), 0 ).x / mx;
        float w = 0.3 + k2 * e;
        if ( xs >= acc )
        {
            a0 = acc;
            wk = w;
            en = e;
            kk = float( k );
        }
        acc += w;
    }
    float f = ( xs - a0 ) / wk;
    vec2  cc = vec2( ( ( a0 + 0.5 * wk ) / sum - 0.5 ) * asp, 0.5 - ( row + 0.5 ) / 4.0 );
    float z = 1.7 - 1.1 * en;
    vec3  c = imgLod( ( cc + ( p - cc ) * z ) * 0.8 + 0.5, 0.5 + 1.2 * ( z - 0.6 ) );
    float fy = fract( ( 0.5 - p.y ) * 4.0 );
    float joint = smoothstep( 0.0, 0.03, min( f, 1.0 - f ) * wk * 0.5 ) * smoothstep( 0.0, 0.03, min( fy, 1.0 - fy ) );
    float lit = 0.62 + 0.45 * en + 0.7 * rhyBump( kk + 0.5, rhyBar() * 16.0, 16.0, 1.3 );
    finish( c * lit * joint * 1.08 );
}
