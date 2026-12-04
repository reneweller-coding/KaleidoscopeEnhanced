#version 330 core
/*****************************************************************************\
 *                              AccentProfileRing.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ACCENT PROFILE RING: the accent profile of the bar as a ring: every eighth is a segment whose size is the
 *  measured strength of the accents on it -- the one the strongest, the backbeats middling, the rest quiet,
 *  averaged over the last bars in a small field of the scene's own -- and each segment shows the photo at its
 *  strength: a loud step is a long wedge showing the photo close, a quiet one a short wedge showing it from afar.
 *
 *  A light runs round the ring with the bar.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioOnset      -> the strength of the accent on each eighth (averaged over the bars)
 *    audioBarPhase   -> the light that runs round the ring
 *
 *  Knobs: reachP (how long the longest wedge is), hueP.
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

uniform float reachP; ///< Reach knob: how long the longest wedge is, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 8 1 30 32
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
/**  The state pass: the strength of the accent on each eighth of the bar, a running average over the bars.
 *
 * @return
 *   x the average strength of this eighth, 0, 0, 1.
 **/
vec4 stateStep()
{
    ivec2 c = stCell();
    float old = stateFrame < 0.5 ? 0.0 : texelFetch( texState, c, 0 ).x;
    float cur = floor( rhyBar() * 8.0 );
    float w = float( c.x ) == cur ? 0.05 : 0.0;
    return vec4( old + ( clamp( audioOnset, 0.0, 1.0 ) - old ) * w, 0.0, 0.0, 1.0 );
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
    float r = length( p );
    float f = fract( atan( p.x, p.y ) / 6.2831853 );
    float seg = floor( f * 8.0 );
    float fs = fract( f * 8.0 );
    float mx = 0.05;
    for ( int k = 0; k < 8; ++k )
        mx = max( mx, texelFetch( texState, ivec2( k, 0 ), 0 ).x );
    float en = texelFetch( texState, ivec2( int( seg ), 0 ), 0 ).x / mx;
    float R = 0.12 + ( 0.2 + 0.25 * clamp( reachP, 0.0, 1.0 ) ) * ( 0.25 + 0.75 * en )
              + 0.04 * sin( 0.2 * sceneTime + seg );
    float inside = smoothstep( R, R - 0.012, r ) * smoothstep( 0.0, 0.03, min( fs, 1.0 - fs ) );
    float z = 1.5 - 0.9 * en;
    vec3  c = imgLod( p * z * 0.8 + 0.5, 0.5 + 1.0 * ( z - 0.6 ) );
    float lit = 0.55 + 0.35 * en + 0.9 * rhyBump( seg + 0.5, rhyBar() * 8.0, 8.0, 1.0 );
    vec3  ghost = imgLod( p * 0.8 + 0.5, 3.5 ) * 0.2;
    finish( mix( ghost, c * lit * 1.1, inside ) );
}
