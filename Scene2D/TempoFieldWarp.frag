#version 330 core
/*****************************************************************************\
 *                              TempoFieldWarp.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEMPO FIELD WARP: the picture as a timeline that the beat bends -- time runs across the frame from right to
 *  left, every beat a seam that travels with it, and at each seam the photo is squeezed in just before and
 *  stretched just after, like a tape pulled taut at each count.
 *
 *  The frame is stacked in bands that keep different counts -- beats, half beats, bars -- so the seams of the bands
 *  slide past each other in a polyrhythm of folds.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioBeatPhase  -> the seams travel one spacing per beat (the beats counted on the state pass: continuous)
 *    audioSwell      -> how deeply each seam bends the picture
 *    audioKick       -> the seams flash (light)
 *
 *  Knobs: spacingP (the seams' spacing), bandsP (how many bands), photoP (photo share), hueP.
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
uniform float audioChromaHue; ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                              ///< 0..1 level.
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioBeatPhase; ///< Position within the current beat, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).

uniform float spacingP; ///< Spacing knob: the seams' spacing, 0..1.
uniform float bandsP;   ///< Bands knob: how many bands, 0..1.
uniform float photoP;   ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 1 1 120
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
/**  The house palette: a colour of the photo on an arc that turns with the music's hue.
 *
 * @param t  Position on the palette arc, 0..1 for one turn. (in)
 *
 * @return
 *   The palette colour (RGB).
 **/
vec3 imgPalette( float t )
{
    float ang = audioChromaHue + audioAdvance * 0.04 + t * 6.2831853;
    float rad = 0.16 + 0.08 * sin( audioAdvance * 0.013 );
    // the photo at a coarse mip (~64 texels): the point drifts with the key, and at full detail every fine line it
    // crossed flashed the palette for a few frames (the jump screening of 02.12.2026)
    vec3  pc = imgLod( clamp( vec2( 0.5 ) + rad * vec2( cos( ang ), sin( ang ) ), 0.0, 1.0 ), 4.0 );
    float pg = dot( pc, vec3( 0.333 ) );
    return mix( vec3( pg ), pc, 0.55 + 0.45 * audioValence );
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


/**  The state pass: counts the beats (wraps of the beat phase).
 *
 * @return
 *   The beats (r), the last beat phase (g), 0, 1.
 **/
vec4 stateStep()
{
    if ( stateFrame < 0.5 )
        return vec4( 0.0, audioBeatPhase, 0.0, 1.0 );
    vec4 c = texelFetch( texState, ivec2( 0, 0 ), 0 );
    return vec4( c.r + ( audioBeatPhase < c.g - 0.5 ? 1.0 : 0.0 ), audioBeatPhase, 0.0, 1.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    if ( statePass == 1 )
    {
        fragColor = stateStep();
        return;
    }
    vec2 p = screenP();
    // The count and the phase it was taken with, both from the state: while the host holds the picture at a stop
    // of the music the state steps a twentieth as often, and with the live phase the picture stood a beat
    // back from the phase's wrap to the next step (03.12.2026).
    vec4  bs = texelFetch( texState, ivec2( 0, 0 ), 0 );
    float beats = bs.r + clamp( bs.g, 0.0, 1.0 );
    float nb = floor( 2.0 + 3.0 * clamp( bandsP, 0.0, 1.0 ) );
    float band = floor( ( p.y + 0.5 ) * nb );
    float yb = fract( ( p.y + 0.5 ) * nb );
    float mult = band == 0.0 ? 0.5
                             : ( mod( band, 3.0 ) == 1.0 ? 1.0 : ( mod( band, 3.0 ) == 2.0 ? 0.125 : 0.25 ) ); // two
                                                                                                               // beats,
                                                                                                               // one,
                                                                                                               // two
                                                                                                               // bars,
                                                                                                               // one
    float w = ( 0.18 + 0.2 * clamp( spacingP, 0.0, 1.0 ) ) / ( 2.0 * mult );
    float depth = ( 0.45 + 0.6 * clamp( audioSwell, 0.0, 1.0 ) ) * w;
    // the seams: at x_n = (n - beats * mult) * w, travelling left
    float x = p.x + beats * mult * w;
    float n0 = floor( x / w + 0.5 );
    float disp = 0.0, glow = 0.0;
    for ( int k = -1; k <= 1; ++k )
    {
        float xs = ( n0 + float( k ) ) * w;
        float d = x - xs;
        float sig = 0.22 * w;
        disp += depth * d / sig * exp( -d * d / ( sig * sig ) ) * 0.6;
        glow += exp( -d * d / ( sig * sig * 0.05 ) );
    }
    float soft = smoothstep( 0.0, 0.08, yb ) * smoothstep( 1.0, 0.92, yb ); // the bands' seams in y blend
    vec2  uv = vec2( p.x - disp * soft, p.y ) * 0.55 + 0.5 + vec2( 0.01 * sceneTime, 0.0 );
    vec3  col = imgLod( uv, 0.3 );
    vec3  tone = imgPalette( 0.2 + 0.15 * band + 0.03 * audioPhase );
    col = mix( col * tone * 1.6, col, 0.6 + 0.4 * clamp( photoP, 0.0, 1.0 ) );
    col += mix( tone, vec3( 1.0 ), 0.5 ) * glow * soft * 0.12 * ( 0.4 + clamp( audioKick, 0.0, 1.0 ) );
    col *= 0.85 + 0.15 * soft;
    finish( col * 1.05 );
}
