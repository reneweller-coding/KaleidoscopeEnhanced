#version 330 core
/*****************************************************************************\
 *                              DoubleDiffusiveStaircase.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  DOUBLE-DIFFUSIVE STAIRCASE: warm salty water over cold fresh water -- because heat diffuses faster than salt,
 *  the column breaks into a staircase of well-mixed layers separated by thin interfaces, and through each interface
 *  hang salt fingers, thin and swaying.
 *
 *  The staircase is mirrored up and down so it fills the frame; each layer holds its own band of the photo, gently
 *  stirred inside; new steps form and old ones merge over the phrase.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the heat flux: the fingers grow longer and sway faster
 *    audioPhrasePos  -> over a phrase one more step forms (the staircase glides to more, finer layers)
 *    audioAdvance    -> the fingers' sway (integrated)
 *    audioKick       -> the interfaces flash (light)
 *
 *  Knobs: stepsP (the base number of steps), fingerP (finger spacing), stirP (the stirring inside a layer), hueP.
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
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioPhrasePos; ///< Position within the current 8-bar phrase, 0..1.

uniform float stepsP;  ///< Steps knob: the base number of steps, 0..1.
uniform float fingerP; ///< Finger knob: finger spacing, 0..1.
uniform float stirP;   ///< Stir knob: the stirring inside a layer, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 1 1 60 32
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


/**  The state pass: a clock whose speed follows the swell, summed step by step (so its speed changes, never its
 * reading).
 *
 * @return
 *   The clock, 0, 0, 1.
 **/
vec4 stateStep()
{
    float prev = stateFrame < 0.5 ? 0.0 : texelFetch( texState, ivec2( 0, 0 ), 0 ).r;
    return vec4( prev + ( 0.5 + clamp( audioSwell, 0.0, 1.0 ) ) / 60.0, 0.0, 0.0, 1.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    if ( statePass == 1 )
    {
        fragColor = stateStep();
        return;
    }
    float swell_clock = texelFetch( texState, ivec2( 0, 0 ), 0 ).r; // seconds, run faster as the music swells
    vec2  p = screenP();
    // (the phrase clock alone: it always runs, and the fallback to fract( sceneTime / 16 ) took over for the frame
    // the clock wrapped through 0 -- one frame of another staircase on the catalogue bench, 03.12.2026)
    float prog = audioPhrasePos;
    // one more step at the phrase's height and back by its end: smoothstep(0.3, 0.9, prog) fell back a whole step in
    // one frame when the next phrase began (the jump screening of 02.12.2026)
    float steps = 4.0 + 4.0 * clamp( stepsP, 0.0, 1.0 ) + ( 0.5 - 0.5 * cos( 6.2831853 * prog ) );
    // the staircase, mirrored at the centre: a slow wave bends the layers so they never stand quite still
    float y = abs( p.y ) * 2.0 + 0.03 * sin( 2.0 * p.x + 0.1 * sceneTime );
    float ys = y * steps;
    float li = floor( ys ), ly = fract( ys );
    // interfaces: thin bands at each step, with fingers hanging through them
    float k = 6.2831853 * ( 8.0 + 12.0 * clamp( fingerP, 0.0, 1.0 ) );
    float sway = 0.02 * audioAdvance + 0.2 * swell_clock;
    float len = 0.12 + 0.2 * clamp( audioSwell, 0.0, 1.0 );
    float d_i = min( ly, 1.0 - ly ); // distance to the nearest interface (in layers)
    float fx = p.x * k + 0.6 * sin( p.x * 3.0 + li * 1.7 + 0.3 * sway ) + 0.4 * sin( sway + li ) * ( ly - 0.5 );
    float finger = smoothstep( 0.35, 0.9, 0.5 + 0.5 * cos( fx ) ) * smoothstep( len, 0.0, d_i );
    float iface = exp( -d_i * d_i * 900.0 );
    // inside a layer: its own band of the photo, stirred by a slow roll
    float st = ( 0.006 + 0.02 * clamp( stirP, 0.0, 1.0 ) );
    vec2  roll = st * vec2( sin( ly * 6.2831853 + 0.3 * sceneTime + li ), cos( p.x * 4.0 + 0.2 * sceneTime + li ) );
    vec2  uv = vec2( p.x * 0.7 + 0.5, ( li + 0.5 ) / steps * 0.9 + ( ly - 0.5 ) * 0.08 ) + roll;
    vec3  band = imgLod( uv, 0.6 );
    vec3  below = imgLod( uv + vec2( 0.0, 0.9 / steps ), 0.6 ); // the layer the fingers reach into
    vec3  tone = imgPalette( li / steps + 0.03 * audioPhase );
    // the fingers: lit strands of the layer below hanging into this one, with dark gaps between them
    float shade = 0.85 + 0.15 * sin( li * 2.1 );
    vec3  col = band * shade * ( 1.0 - 0.45 * smoothstep( len * 0.9, 0.0, d_i ) * ( 1.0 - finger ) );
    col = mix( col, below * 1.35 + tone * 0.15, finger * 0.85 );
    col += mix( tone, vec3( 1.0 ), 0.5 ) * iface * ( 0.35 + 0.6 * clamp( audioKick, 0.0, 1.0 ) );
    finish( col );
}
